#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const dist = resolve(root, "dist");
const chromeDist = resolve(root, "packages/extension/dist-chrome");
const edgeDist = resolve(root, "packages/extension/dist-edge");
const firefoxDist = resolve(root, "packages/extension/dist-firefox");

function runVite(args) {
  console.log(`> bunx --bun vite ${args.join(" ")}`);
  const result = spawnSync("bunx", ["--bun", "vite", ...args], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function aliasPlugin(aliases) {
  return {
    name: "extension-target-aliases",
    setup(build) {
      for (const [specifier, targetPath] of Object.entries(aliases)) {
        const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        build.onResolve({ filter: new RegExp(`^${escaped}$`) }, () => ({
          path: resolve(root, targetPath),
        }));
      }
    },
  };
}

/**
 * Bundle one MV3 script entry with Bun.build. Classic scripts (content scripts
 * and AudioWorklet processors) must emit a single file with no top-level ESM
 * statements.
 */
async function bundleScript({ entry, outfile, format, define, aliases }) {
  const outPath = resolve(root, outfile);
  mkdirSync(dirname(outPath), { recursive: true });
  console.log(`> bun build ${entry} -> ${outfile} (${format})`);
  const result = await Bun.build({
    entrypoints: [resolve(root, entry)],
    outdir: dirname(outPath),
    naming: basename(outPath),
    target: "browser",
    format,
    ...(define ? { define } : {}),
    ...(aliases ? { plugins: [aliasPlugin(aliases)] } : {}),
  });
  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    process.exit(1);
  }
  if (format === "iife") {
    if (result.outputs.length !== 1) {
      throw new Error(`${outfile} split into ${result.outputs.length} files; a classic script must be a single file`);
    }
    const code = readFileSync(outPath, "utf8");
    if (/^\s*(import|export)\b/m.test(code)) {
      throw new Error(`${outfile} is not a classic script: it contains a top-level import or export statement`);
    }
  }
}

const CHROMIUM_ALIASES = {
  "@extension-panel": "src/background/panel/chromium.ts",
  "@extension-transcription": "src/background/transcribe/tab-capture.ts",
};

const FIREFOX_ALIASES = {
  "@extension-panel": "src/background/panel/firefox.ts",
  "@extension-transcription": "src/background/transcribe/tab-capture.firefox.ts",
};

// Clean
for (const dir of [dist, chromeDist, edgeDist, firefoxDist]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true });
}
mkdirSync(dist, { recursive: true });

// 1. Side panel (Vite React + Tailwind build)
runVite(["build"]);

// 2-5. MV3 background worker, injected scripts, offscreen document, and worklet
await Promise.all([
  bundleScript({
    entry: "src/background/service-worker.ts",
    outfile: "dist/background/service-worker.js",
    format: "esm",
    define: { __FIREFOX__: "false" },
    aliases: CHROMIUM_ALIASES,
  }),
  bundleScript({
    entry: "src/content/adapters/youtube.ts",
    outfile: "dist/content/adapters/youtube.js",
    format: "iife",
  }),
  bundleScript({
    entry: "src/content/timed-text-main.ts",
    outfile: "dist/content/timed-text-main.js",
    format: "iife",
  }),
  bundleScript({
    entry: "src/content/timed-text-bridge.ts",
    outfile: "dist/content/timed-text-bridge.js",
    format: "iife",
  }),
  bundleScript({
    entry: "src/background/transcribe/offscreen.ts",
    outfile: "dist/offscreen/offscreen.js",
    format: "esm",
  }),
  bundleScript({
    entry: "src/background/transcribe/worklet-processor.ts",
    outfile: "dist/offscreen/worklet-processor.js",
    format: "iife",
  }),
]);

cpSync(
  resolve(root, "src/background/transcribe/offscreen.html"),
  resolve(dist, "offscreen/offscreen.html"),
);

// 6. Copy static assets
cpSync(resolve(root, "manifest.json"), resolve(dist, "manifest.json"));
cpSync(resolve(root, "public/icons"), resolve(dist, "icons"), { recursive: true });

if (existsSync(resolve(root, "public/fonts"))) {
  cpSync(resolve(root, "public/fonts"), resolve(dist, "fonts"), { recursive: true });
}

mkdirSync(dirname(chromeDist), { recursive: true });
cpSync(dist, chromeDist, { recursive: true });

// Edge does not expose the built-in model with audio input, so its package
// omits the tab-audio permissions and the offscreen document entirely. The
// code detects the missing APIs and never offers transcription there.
cpSync(dist, edgeDist, { recursive: true });
cpSync(resolve(root, "manifest.edge.json"), resolve(edgeDist, "manifest.json"));
rmSync(resolve(edgeDist, "offscreen"), { recursive: true, force: true });

// Firefox uses an event-page background script and sidebar_action. Its build
// intentionally omits Chromium-only tab audio/offscreen transcription files.
cpSync(dist, firefoxDist, { recursive: true });
cpSync(resolve(root, "manifest.firefox.json"), resolve(firefoxDist, "manifest.json"));
rmSync(resolve(firefoxDist, "offscreen"), { recursive: true, force: true });
runVite(["build", "--mode", "firefox"]);
await bundleScript({
  entry: "src/background/service-worker.ts",
  outfile: "packages/extension/dist-firefox/background/service-worker.js",
  format: "esm",
  define: { __FIREFOX__: "true" },
  aliases: FIREFOX_ALIASES,
});

console.log("\nExtension built to dist/, packages/extension/dist-chrome/, dist-edge/, and dist-firefox/");
