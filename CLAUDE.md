# Repository instructions

- At the start of repository work, check the recorded credential expiry dates
  and known release blockers. Follow [Publishing maintenance](docs/RELEASING.md#publishing-maintenance)
  when anything is due, a store needs attention, or publishing is requested.
  Carry out routine next steps within the user's authorization without asking
  "should I?"; surface actionable reminders and ask only for information or
  access that cannot be obtained independently.
- Before changing code, read the [development rules](README.md#development).
- Bun is the only JavaScript runtime here (as of 2026-12-05). Run scripts and
  CLIs with `bun`, `bun --bun`, or `bunx --bun`, never `node`, `npm`, or `npx`.
  CI places a failing `node` shim first on `PATH` so any call to Node fails the job.
- Playwright E2E tests launch Chromium headless via `channel: "chromium"` so
  runs open no visible windows and take no focus (set `YT_HEADED=1` to watch).
  Keep fast day-to-day verification on `bun run verify` (zero browser).
- For releases, store retries, listing edits, or credential renewal, read
  [Release](docs/RELEASING.md#release), [Stores](docs/RELEASING.md#stores), and
  [Expiry dates](docs/RELEASING.md#expiry-dates). Follow their preflight checks and
  report each store's outcome separately.
- Store IDs and version paths belong in `store.config.json`; workflow inputs
  belong in `.github/workflows/`. Keep `docs/RELEASING.md` aligned when either changes.
