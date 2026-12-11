# Releasing and store operations

Operational runbook for store listings, credentials, releases, and credential
health checks for Video Transcript. See [README.md](../README.md) for overview,
architecture, and local development.

## Stores

<!-- store-config:start -->
| Store | Listing | Dashboard | API docs | Credentials (GitHub Actions secrets) | Notes |
| --- | --- | --- | --- | --- | --- |
| Chrome Web Store | [ahddbfbjafmbceehebpeanpnlbaimepk](https://chromewebstore.google.com/detail/ahddbfbjafmbceehebpeanpnlbaimepk) | [dashboard](https://chrome.google.com/webstore/devconsole) | [docs](https://developer.chrome.com/docs/webstore/using-api) | `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_PUBLISHER_ID` | Listing text, screenshots and privacy answers are edited in the dashboard; answers are kept in store/privacy-fields.md |
| Microsoft Edge Add-ons | [069ca91d-a7cd-4bac-8224-1ee38a2d2a06](https://microsoftedge.microsoft.com/addons/detail/video-transcript/jkcfajddmmeapfabpoekfiemnbdaofeo) | [dashboard](https://partner.microsoft.com/en-us/dashboard/microsoftedge/069ca91d-a7cd-4bac-8224-1ee38a2d2a06/packages/dashboard) | [docs](https://learn.microsoft.com/microsoft-edge/extensions/update/api/using-addons-api) | `EDGE_API_KEY`, `EDGE_CLIENT_ID` | API key expires 2027-02-03. Chromium build with manifest.edge.json: no tabCapture or offscreen, the built-in model has no audio input there. Renew the key at https://partner.microsoft.com/en-us/dashboard/microsoftedge/publishapi and update it in both extension repos |
<!-- store-config:end -->

The table is rendered from [`store.config.json`](../store.config.json) by the
shared [store-publish](https://github.com/ANcpLua/store-publish) tool, which
save-media owns; this repository only consumes it and files issues there.
Change the config, then run `bunx --bun store-publish readme --write`; CI fails when
the two drift. A new extension copies that file and changes the ids.

Note (2026-12-05): Firefox / AMO support was dropped after `3.3.0` (blocked on
an interactive AMO distribution agreement renewal). Do not rotate or delete the
shared `AMO_JWT_ISSUER` / `AMO_JWT_SECRET` credentials on the Mozilla account;
[save-media](https://github.com/ANcpLua/save-media) still uses that pair.

Credentials are GitHub Actions secrets in this repository. GitHub never
returns their values; test those stored copies in an Actions run. The readable
local copies listed below can also be used with the CLI. The Chrome OAuth
client and Edge Publish API key are shared with
[save-media](https://github.com/ANcpLua/save-media).

Two rules that have already cost a day each:

- Never generate a new AMO key. Mozilla issues one key pair per account. A new
  pair invalidates the old one immediately and breaks publishing in both
  repositories. An HTTP 401 almost always means the stored value is mangled,
  not that the key is gone.
- Never move a secret through the clipboard. A value read back with `pbpaste`
  is not always what was copied. Check the length before writing: the Edge API
  key is 40 characters, the Edge client id and product id are 36.

Where the readable copies live on the owner's machine (presence only, never
print values):

| Credential | Location |
| --- | --- |
| AMO key pair | macOS Keychain item `AMO API (addons.mozilla.org)`; the issuer is the account field |
| Chrome OAuth client id and secret | `~/.config/vitals/cws-client.json` |
| Chrome refresh token | `~/.config/vitals/cws-refresh-token.txt` |
| Edge client id and API key | `~/.config/vitals/store-secrets.env`, mode 600 |
| Register of all secret locations | `~/.config/vitals/keys.json` |
| Script that writes the values into both repositories | `~/.config/vitals/set-store-secrets.sh` |

Before using `set-store-secrets.sh`, populate all eight values from their
documented sources; the environment file alone does not supply the AMO pair.
For an Edge-only renewal, update only the two Edge secrets in each repository.

The Chrome OAuth client is "Desktop client 2" in Google Cloud project `server`
(`uplifted-nuance-408417`); its consent screen is in production.

## Store status without publishing

```sh
gh workflow run store-status.yml -R ANcpLua/yt-transcript --ref main -f store=chrome
gh workflow run store-status.yml -R ANcpLua/yt-transcript --ref main -f store=edge
gh run list -R ANcpLua/yt-transcript --workflow=store-status.yml --limit 1
gh run view <run id> -R ANcpLua/yt-transcript --log
```

- `chrome` prints the published revision and, while a review is open, the
  submitted revision with its state.
- `edge` has no read endpoint. The step probes the credentials with an
  operation id that cannot exist (HTTP 401 means rejected, anything else means
  accepted), prints the lengths of the three values, and prints the days left
  until the API key expires. It fails once the key has expired.

## Release

Versions live in `manifest.json`, `manifest.edge.json`, and `package.json`, and
must match. `store-publish version` refuses a mismatch and, on a tag, a tag that
differs from them.
One dispatch with `stores=all` attempts Edge and Chrome as sequential steps
in one job. This is not a parallel job matrix. Store acceptance and review
remain independent, so a successful submission is not proof that it is live.

```sh
# 1. bump all three version fields and add a CHANGELOG entry
bun install                       # refresh bun.lock after the version bump
bun run verify                    # lint, unit tests, build, store-publish checks
bun run test:e2e                  # headless Playwright suite against unpacked build
release_version=$(bunx --bun store-publish version)
# 2. stage the reviewed release changes, commit, push main, and wait for ci.yml
git add -p
git commit -m "Release $release_version"
git push origin main
# 3. after CI succeeds for this commit, create a new tag and push it
git tag "v$release_version"
git push origin "v$release_version"
```

The tag run checks and builds the Chrome and Edge zips and creates a GitHub release. It
does not submit to stores. Wait for that run to succeed. Before uploading,
run the status checks above and inspect Edge's dashboard for certification
state; its API probe checks credentials only. Resolve pending listing or
privacy fields and wait for existing reviews that block uploads. Confirm
`main` still contains the tested release code and version, then dispatch once:

```sh
gh workflow run release.yml -R ANcpLua/yt-transcript --ref main -f stores=all -f chrome=release
gh run list -R ANcpLua/yt-transcript --workflow=release.yml --limit 5
# Replace RUN_ID with the ID of the dispatch just started.
gh run watch RUN_ID -R ANcpLua/yt-transcript --exit-status
```

`stores` takes `all`, `chrome`, or `edge`. `chrome` takes `release`
(upload and submit for review) or `update` (upload only), for example when
the listing images change with the version: upload, swap the images in the
dashboard, then click Submit for review there. The Edge workflow step always
uses `release`; it has no upload-only input.

```sh
gh workflow run release.yml -R ANcpLua/yt-transcript --ref main -f stores=chrome -f chrome=update
```

What the dispatch does: lint, unit tests, listing lint, store table check,
build, zip, then for each selected store `store-publish <store> release`
(or `chrome update`). Edge ships the Chromium build with `manifest.edge.json`
(no tab audio, Edge has no built-in model with audio input).

### Retrying a partial release

Let the run finish: later store steps still run when an earlier store fails.
Inspect each store's log and dashboard before retrying; do not rerun all stores
or reuse an existing version blindly.

- If the upload was rejected before a package was accepted, resolve the cause
  and dispatch only that store.
- If Chrome or Edge already accepted the upload but submission failed, finish
  the listing/privacy fields and submit the existing draft in its dashboard,
  or run `bunx --bun store-publish chrome publish` / `bunx --bun store-publish edge publish`
  from this repository with that store's credentials. These commands skip upload.
- If a submission is in review, wait for its decision. Cancel it only when
  intentionally replacing that submission, not as an automatic retry.

On the owner's machine, `~/.config/vitals/edge-publish status` checks the local
Edge credentials and `~/.config/vitals/edge-publish publish` submits the existing
draft. Run the helper from the intended repository root; it reads that repo's
product ID from `store.config.json`.

Completion means recording the version and result for each store separately:
upload failed, uploaded draft, submitted/in review, or live. A green workflow
confirms its API operations, not eventual review approval. Expired credentials,
store outages, review locks, and dashboard requirements can still interrupt a run.

### Publishing maintenance

Routine maintenance and the necessary follow-through are part of the user's
standing authorization. Carry out the next clear step, verify its result,
and report what changed. Do not stop to ask whether to check status, fix a
known workflow failure, fill a field from verified repository facts, sync a
renewed credential, or finish an already requested submission.

- At task start, compare recorded expiry dates with today's date and check
  known unresolved publishing issues. Before any store submission, refresh
  live status and credential checks using the runbook. Edge's credential
  probe does not reveal certification state; inspect its dashboard.
- Treat a key expiring within 30 days as maintenance due. Renew it through
  the supported flow when access allows, update the local copy and affected
  secrets in both extension repositories, update both configs and generated
  tables, and verify both repositories' authentication. Diagnose rejected
  credentials before rotating them; preserve the shared AMO pair as described
  above. Keep secret values out of logs and commits.
- Complete required dashboard fields from the current code, privacy policy,
  and saved listing answers. Resolve factual mismatches in the code and docs;
  ask only for an essential fact that those sources cannot establish.
- For a failed upload or submission, follow the partial-release rules above
  and continue the other stores. For an open review, retain the submission
  and report its current state and next check; review approval is external.
  Investigate a rejection and implement the justified fix before resubmitting
  within the authorized release. Publish completion still requires evidence
  for each store separately.
- Remind the user when a deadline is approaching or a blocker needs their
  action. Include the store, due date or review state, work already completed,
  and the exact remaining action. Repeat only for a meaningful change or an
  approaching deadline. If login, MFA, access, or an unknown required fact
  prevents progress, explain that specific blocker and continue independent work.

Session instructions do not run between tasks. When reminders or review
checks are scheduled, use an actual automation, identify the next check,
and notify on actionable changes rather than unchanged pending reviews.
Keep unresolved follow-up explicit; never promise unattended monitoring
unless a scheduled check exists.

### Listing changes

Store images live in `store/images` and are generated:
`bunx --bun playwright test --config scripts/store-images/playwright.config.ts`
renders the five 1280x800 side-panel screenshots from a local fixture, and
`bun scripts/store-images/promo.mjs` renders the tile and marquee. Chrome and
Edge take them in their dashboards.
Dashboard slots: store icon `icon-128x128.png`, screenshots 1 to 5, small
promo tile `tile-440x280.png`, marquee `marquee-1400x560.png`; Edge Partner
Center additionally takes `logo-300x300.png`.

Store facts that shape this:

- Chrome and Edge can block new uploads during review or certification.
  Wait before submitting another package. Tagging is separate and only creates
  the GitHub release. Chrome supports intentional
  [review cancellation](https://developer.chrome.com/docs/webstore/publish),
  but a retry should preserve the existing submission unless replacing it.
- Chrome rejected 3.0.0 once as keyword spam ("Yellow Argon") for a run of
  file-format acronyms in the description. `store-publish lint` rejects such
  comma chains and the words bypass, unlock, circumvent. Keep any one keyword
  under five uses.
- A trademark complaint over a platform name in the extension name was closed
  by renaming to Video Transcript. No platform names in user-facing text; the
  adapter, permissions, fixtures, and technical docs may name one when
  necessary.
- Check the Chrome Web Store privacy form before submission. The intended
  answers are kept in [`store/privacy-fields.md`](../store/privacy-fields.md).

## Expiry dates

| What | Expires | Renew at |
| --- | --- | --- |
| Edge Publish API key | See the generated store table above | https://partner.microsoft.com/en-us/dashboard/microsoftedge/publishapi, then update the local copy and the two Edge secrets in both repositories, update `stores.edge.expires` in both configs, regenerate their store tables (`store-publish readme --write`), and run `store-publish edge status` |
| Chrome refresh token | none, but Google revokes it after six months without use or on a consent-screen change | https://developers.google.com/oauthplayground with the same client, then `CWS_REFRESH_TOKEN` in both repositories |
| AMO key pair | none | do not regenerate, see above |

## Credential health monitoring

`.github/workflows/credential-health.yml` checks Chrome and Edge
credentials every six hours and through **Run workflow**. These are read-only
checks: nothing is uploaded or published. Vitals reads the secret metadata and
per-store authentication results without downloading secret values. A replaced
secret needs a newer successful check; results older than 24 hours are stale.
The Edge check reads a previous real publishing operation, so a 404 or server
error is never reported as successful authentication.
