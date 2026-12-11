# Video Transcript

Browser extension (Chrome and Edge) that turns the captions a media page
already carries into searchable, exportable text. It inspects a page only
after the user clicks the toolbar action on it. When a page has no readable
timed text, Chrome's built-in on-device model can transcribe the tab's audio or
a dropped file. No backend, accounts, API keys, analytics, or paid services.

Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/ahddbfbjafmbceehebpeanpnlbaimepk)
or [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/video-transcript/jkcfajddmmeapfabpoekfiemnbdaofeo).
Store publishing, credentials, and release procedures live in
[docs/RELEASING.md](docs/RELEASING.md).

## Development

Requirements: Bun 1.4 or newer (package manager, runtime, unit test runner, and
script bundler; Node is not required), Chromium with side-panel support. Audio
transcription additionally needs a desktop Chromium 138+ build with the
on-device model available on the machine; caption discovery does not.

```sh
bun install --frozen-lockfile
bun run lint         # tsc, strict (via bun --bun)
bun run test         # unit tests, bun test
bun run build        # dist/, packages/extension/dist-chrome/, and dist-edge/
bun run verify       # fast zero-browser gate: lint, test, build, store-publish checks
bunx --bun playwright install chromium   # once: the browser the E2E suite drives
bun run test:e2e     # headless Playwright suite (channel: "chromium"; YT_HEADED=1 to watch)
bun run zip          # build plus the Chrome and Edge store zips
```

Load `dist/` as an unpacked extension for manual checks.

Toolchain (as of 2026-12-05): Bun is the only JavaScript runtime. `bun.lock` is
the only lockfile, `bun test` runs the unit tests directly on `.ts` sources,
Vite (via `bun --bun`) bundles the React + Tailwind side panel, `Bun.build()`
bundles the background, content (IIFE with classic-script guard), offscreen,
and AudioWorklet entries, and Playwright runs headless (`channel: "chromium"`,
no visible windows or `xvfb-run`). CI (`ci.yml`) puts a failing `node` shim
first on `PATH` and runs `bun run verify` and `bun run test:e2e` on every push
and pull request.

### Constraints

- Zero cost: no backend, accounts, credits, paid APIs, or server.
- AI is Chrome built-in AI only. No API keys, no bundled ML runtime.
- No tracking, analytics, cookies, or telemetry. No dependency that phones
  home.
- React 19, Vite, Tailwind CSS 4, strict TypeScript. No `any`, `@ts-ignore`,
  or double-cast escapes.
- `chrome.storage` and IndexedDB, never `localStorage`.
- Designed for a 400 px side panel.
- No `console.log` in shipped code.
- Public text (README, listing, release notes, manifest description, UI
  strings): no em dashes, no emojis, no platform or browser names, claims
  verified first.
- Correctness and coherence over API stability. Delete superseded paths
  instead of adding compatibility layers; update every caller in the same
  change.
- Removed features stay removed: sentiment, topics, mind map, quotes, study
  guide, quiz, flashcards, bilingual view, speaker detection.

### Verifying a change

1. `bun run verify`, `bun run test:e2e`.
2. No new dependency without a reason, no new network host, no platform name
   in user-facing text.
3. For anything touching discovery or audio, load `dist/` unpacked and walk
   the manual checks below.

Manual checks in real Chrome:

1. Open a captioned media page, click the toolbar action. A Native pill appears
   without starting playback. Pause the media and repeat; the transcript still
   loads.
2. On a page with cross-origin media sources use **Inspect media sources**,
   grant the exact origin, and confirm cues load. The fetch runs in the
   service worker, so page CSP cannot block it.
3. On a captionless page the panel reports that no native text was found
   before it offers **Transcribe live audio**.
4. Live transcription: pausing shows a resume hint, resuming delivers
   segments, muting suspends capture, media end finalizes, and refusal or help
   prose never appears as transcript text.
5. Drop a speech file and check the on-device result.
6. Inspect the service worker and offscreen document for errors and confirm
   there are no tracking or model-provider requests.

## How extraction works

Native timed text is always attempted first. Audio transcription stays available
when the on-device audio model is ready, both when no captions are found and as
an explicit action after a native transcript loads or discovery fails.

- **L0, user-granted page discovery.** `chrome.action.onClicked` opens the
  side panel for that tab and grants `activeTab`. The service worker injects
  `src/content/timed-text-bridge.ts` (isolated world) and
  `src/content/timed-text-main.ts` (main world). No manifest content scripts,
  no permanent host permissions. A pasted URL opens visibly in a new tab with
  a SCAN badge; the user clicks the action there once. A background tab never
  inherits `activeTab`. The side panel is enabled per tab, so it follows the
  tab the user invoked it on.
- **L1, browser runtime tracks.** The bridge inspects every accessible
  `<video>` and `<audio>`: `TextTrackList`, runtime `TextTrack` objects,
  `VTTCue` lists, child `<track>` elements, all roles, and playback state.
  Disabled subtitle tracks are switched to hidden so Chrome loads cues without
  rendering them. Mutations and media events rescan.
- **L2, timed-text resources.** The main-world observer checks prior
  `PerformanceResourceTiming` entries, future `fetch` and XHR responses,
  `<track src>`, `blob:` and `data:` tracks. Candidate detection is
  centralized in `src/lib/timed-text/detect.ts`; the URL-marker and MIME
  allowlists are locked by unit tests. Text bodies are read with a 2 MiB
  ceiling; binary media is never decoded as text; unrelated JSON is discarded
  unless it holds timestamped cues. Cross-origin text is reported as metadata
  and fetched by the service worker after an exact-origin grant, outside page
  CSP.
- **L3, formats and manifests.** `src/lib/timed-text/parse.ts` normalizes
  WebVTT, SRT, TTML/DFXP/IMSC text, ASS/SSA, SAMI, SBV, LRC, and common
  timestamped JSON. `src/lib/timed-text/manifest.ts` expands HLS subtitle
  playlists and DASH text representations and records CEA signaling and
  binary text it cannot decode. Bitmap, broadcast, and MP4 timed text are
  detected, never claimed as decoded.
- **L4, optional page adapter.** If generic discovery finds nothing on a
  compatible watch page, `src/content/adapters/youtube.ts` is injected once as
  a bounded fallback. It is not statically registered and never leaks
  platform wording into the UI. Playlist, channel, CSV, and bare-ID bulk tools
  ask for optional source-site access from the user's click.
- **L5, live audio.** `src/background/transcribe/tab-capture.ts` consumes a
  user-granted `tabCapture` stream in the offscreen document, resamples to
  16 kHz mono, and prompts Chrome's on-device model in 8-second windows. The
  pipeline suspends on pause or mute, finalizes at media end, timestamps from
  media time, skips silence, discards refusal prose, and keeps tab audio
  audible. Availability is gated by `LanguageModel.availability(...)` with
  audio input declared; unsupported hardware fails loudly. Dropped files go
  through `OfflineAudioContext.decodeAudioData` into the same window function.

Messages between the service worker, offscreen document, and side panel are
validated with zod schemas in `src/lib/messages/schema.ts`; the message types
are inferred from them. Content scripts only import types, so the zod runtime
never ships into page frames.

Verified on real hardware (Apple silicon, Chrome 152, 2026-09-12): the
extension's own prompt transcribed a 6-second and a 20-second synthetic speech
sample verbatim except for words cut by a window boundary. A warm window of 8
seconds takes about 7 seconds; the first inference after a cold start takes
about 20 seconds. The model has no word timestamps, so segment timing stays
window-granular.

## Capabilities

| Capability | Status |
| --- | --- |
| Runtime `TextTrack` and `VTTCue` | Browser-tested while paused |
| Native `<track src>` WebVTT | Browser-tested while paused |
| SRT, TTML/DFXP, ASS/SSA, SAMI, SBV, LRC, timestamped JSON | Fixture-tested |
| HLS WebVTT and DASH text discovery | Fixture-tested |
| Cross-origin embedded player | Optional exact-origin permission flow |
| MP4/fMP4, CEA, bitmap, broadcast formats | Detect-only unless runtime cues exist |
| Optional authenticated page adapter | Deterministic browser fixture |
| Live and file on-device transcription | Verified on Apple silicon; Chrome only |

Features: single-page extraction, playlist, CSV, and channel bulk extraction,
history, saved transcripts with highlights, notes, and tags, summary, key
points, Q&A, transcript chat, filler removal, timestamp display and export
toggle, chapter extraction, export to text and subtitle formats, cancelable AI
requests, click-to-seek timestamps.

## Layout

```text
src/
  background/
    service-worker.ts          message router, action click, install hygiene
    install.ts                 drops permissions the manifest no longer declares
    panel/                     side panel (Chromium)
    discovery/coordinator.ts   L0 to L4 orchestration and SCAN badge
    transcribe/                tab capture, offscreen document, worklet
    providers/                 bulk and ID-only adapter
  content/                     injected discovery scripts, optional adapter
  lib/
    messages/schema.ts         zod wire schemas, inferred message types
    timed-text/                detect, parse, manifest
    transcription/audio.ts
  sidepanel/App.tsx
  components/
  types/                       type-only views of the schemas
scripts/
  build.mjs                    Vite + Bun.build for Chrome and Edge
  package-stores.mjs           the Chrome and Edge store zips
  verify.mjs                   fast zero-browser gate
docs/
  RELEASING.md                 store listings, credentials, release runbook
store/
  listing.md                   Chrome and Edge descriptions, reviewed source
  privacy-fields.md            Chrome privacy form answers
store.config.json              store ids, URLs, credential names
e2e/, tests/unit/              Playwright suite, unit tests
```

## Privacy

Required permissions: `sidePanel`, `activeTab`, `scripting`, `storage`,
`tabCapture`, `offscreen`. Optional HTTP(S) host access exists only so the
user can grant an embedded frame or bulk source at runtime. There is no
permanent host permission and no always-on content script. See
[PRIVACY.md](PRIVACY.md).

## Releasing

Store listings, credentials, release steps, and credential health checks are
documented in [docs/RELEASING.md](docs/RELEASING.md).

## License

[MIT](LICENSE)
