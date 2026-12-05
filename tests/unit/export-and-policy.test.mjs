import assert from "node:assert/strict";
import {test} from "bun:test";
import {readdirSync, readFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {generateTxt} from "../../src/lib/exportTxt.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

function walkSourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

test("generateTxt includes or omits [MM:SS] prefixes according to showTimestamps", () => {
  const segments = [
    {start: 0, duration: 2, text: "First line."},
    {start: 65, duration: 3, text: "Second line."},
  ];
  assert.equal(generateTxt(segments, true), "[00:00] First line.\n[01:05] Second line.");
  assert.equal(generateTxt(segments, false), "First line.\nSecond line.");
});

test("shipped src/ avoids console.log and localStorage", () => {
  for (const file of walkSourceFiles(resolve(root, "src"))) {
    const content = readFileSync(file, "utf8");
    const rel = file.slice(root.length);
    assert.doesNotMatch(content, /\bconsole\.log\s*\(/, `${rel} must not call console.log`);
    assert.doesNotMatch(content, /\blocalStorage\b/, `${rel} must use chrome.storage/IndexedDB, not localStorage`);
  }
});

test("package scripts and workflows never invoke node, npm, or npx", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  for (const [name, script] of Object.entries(pkg.scripts ?? {})) {
    assert.doesNotMatch(script, /\b(node|npm|npx)\b/, `package.json script "${name}" must run on Bun`);
  }
  const workflowDir = resolve(root, ".github/workflows");
  for (const entry of readdirSync(workflowDir)) {
    if (!entry.endsWith(".yml") || entry === "credential-health.yml") continue;
    const content = readFileSync(join(workflowDir, entry), "utf8");
    assert.doesNotMatch(content, /actions\/setup-node/, `${entry} must not install Node`);
  }
});
