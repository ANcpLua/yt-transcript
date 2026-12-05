import {existsSync, readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {test} from "bun:test";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../..", import.meta.url));
const manifest = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8"));
const edgeManifest = JSON.parse(readFileSync(resolve(root, "manifest.edge.json"), "utf8"));
const packageJson = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const storeConfig = JSON.parse(readFileSync(resolve(root, "store.config.json"), "utf8"));
const bunLock = readFileSync(resolve(root, "bun.lock"), "utf8");

test("manifest is Chrome MV3 and declares the extension UI entry points", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background?.service_worker, "background/service-worker.js");
  assert.equal(manifest.background?.type, "module");
  assert.equal(manifest.action?.default_popup, undefined);
  assert.equal(manifest.action?.default_title, "Video Transcript");
  assert.equal(manifest.side_panel?.default_path, "sidepanel/index.html");
  assert.equal(manifest.permissions.includes("activeTab"), true);
  assert.equal(manifest.permissions.includes("scripting"), true);
  assert.deepEqual(manifest.host_permissions ?? [], []);
  assert.deepEqual(manifest.optional_host_permissions, ["http://*/*", "https://*/*"]);
  assert.equal(manifest.content_scripts, undefined);
});

test("release versions stay in lockstep", () => {
  assert.equal(manifest.version, packageJson.version);
  assert.equal(edgeManifest.version, packageJson.version);
});

test("Edge manifest is the Chrome manifest without tab audio", () => {
  const {permissions: chromePermissions, description: chromeDescription, ...chromeRest} = manifest;
  const {permissions: edgePermissions, description: edgeDescription, ...edgeRest} = edgeManifest;
  assert.deepEqual(edgeRest, chromeRest);
  assert.deepEqual(edgePermissions, chromePermissions.filter((p) => p !== "tabCapture" && p !== "offscreen"));
  assert.notEqual(edgeDescription, chromeDescription);
  assert.doesNotMatch(edgeDescription, /transcrib/i);
});

test("bun is the only runtime and package manager", () => {
  assert.equal(existsSync(resolve(root, "package-lock.json")), false);
  assert.equal(existsSync(resolve(root, "pnpm-lock.yaml")), false);
  assert.equal(existsSync(resolve(root, ".nvmrc")), false);
  assert.equal(existsSync(resolve(root, "vitest.config.ts")), false);
  assert.equal(packageJson.engines?.node, undefined);
  assert.match(packageJson.packageManager ?? "", /^bun@/);
  assert.equal(packageJson.devDependencies?.vitest, undefined);
  assert.equal(packageJson.devDependencies?.esbuild, undefined);
  assert.match(bunLock, /"lockfileVersion"/);
  assert.match(bunLock, /"@ancplua\/store-publish": "github:ANcpLua\/store-publish#v\d+\.\d+\.\d+"/);
});

test("Firefox/AMO target stays removed (Chromium-only)", () => {
  assert.equal(existsSync(resolve(root, "manifest.firefox.json")), false);
  assert.equal(existsSync(resolve(root, "AMO_BUILD.md")), false);
  assert.equal(storeConfig.stores?.firefox, undefined);
  assert.equal(manifest.browser_specific_settings, undefined);
  assert.equal(manifest.applications, undefined);
  assert.equal(manifest.sidebar_action, undefined);
  assert.equal(packageJson.devDependencies?.[["web", "ext"].join("-")], undefined);
});

test("manifest has no AI provider host permissions", () => {
  const serialized = JSON.stringify({
    optional_host_permissions: manifest.optional_host_permissions,
    content_security_policy: manifest.content_security_policy,
  });
  const blockedHosts = [
    ["api", "open" + "ai", "com"].join("."),
    ["api", "anth" + "ropic", "com"].join("."),
    "generative" + "language.googleapis.com",
    "localhost",
  ];
  for (const host of blockedHosts) {
    assert.equal(serialized.includes(host), false);
  }
});

test("extension fetches permitted timed-text origins without platform-specific CSP entries", () => {
  const policy = manifest.content_security_policy?.extension_pages ?? "";
  assert.match(policy, /connect-src 'self' http: https:/);
  assert.doesNotMatch(policy, /youtube|googlevideo/i);
});
