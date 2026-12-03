## Daily Alibi: The Jury

A Daily Alibi mystery game built on Reddit's developer platform (Devvit), with a local Command Center for case operations and Screenshot Studio.

- [Devvit](https://developers.reddit.com/): Deploy immersive games on Reddit
- [Vite](https://vite.dev/): Client and Command Center builds
- [React](https://react.dev/): UI
- [Hono](https://hono.dev/): Local Playtest / Screenshot APIs
- [Tailwind](https://tailwindcss.com/): Styles
- [TypeScript](https://www.typescriptlang.org/): Type safety
- [Playwright](https://playwright.dev/): Local screenshot capture (Chromium)

## Getting Started

Use Node.js 24+ (see `package.json` engines).

1. Install dependencies with `npm install`.
2. Log in with `npm run login` when deploying to Reddit.
3. Use `npm run dev` for Reddit playtest, or `npm run admin:dev` for the local Command Center.

## Commands

- `npm run dev`: Starts Devvit playtest against the configured subreddit.
- `npm run build`: Builds the production Reddit client and server (`dist/client`, `dist/server`).
- `npm run deploy` / `npm run launch`: Upload / publish via Devvit (not used for Screenshot Studio).
- `npm run admin:dev`: Starts the local Command Center at `http://127.0.0.1:5174`.
- `npm run admin:check` / `npm run admin:test`: Typecheck, lint, build, and Vitest for Command Center.
- `npm run screenshots`: Run the screenshot CLI.
- `npm run screenshots:typecheck` / `npm run screenshots:test`: Screenshot tooling checks.

## Command Center and Case Factory

The local Command Center (`npm run admin:dev`) supports case operations, Playtest Lab, Screenshot Studio, AI Case Factory, and Quality Control.

The authoritative AI Case Factory contract — authoring envelope, narrative quality rules, difficulty profiles, validation strategy, and draft-to-production workflow — lives in [docs/case-factory/AI_CASE_AUTHORING_CONTRACT.md](docs/case-factory/AI_CASE_AUTHORING_CONTRACT.md).

### AI Case Factory (brief and prompt)

1. Run `npm run admin:dev` and open `http://127.0.0.1:5174`.
2. Open **AI Case Factory** in the sidebar.
3. Review the proposed case identity (highest registered number + 1). It is **not reserved** until a later workflow stage.
4. Choose category and difficulty. Optionally set setting, theme, time period, and creative direction, or click **Surprise Me**.
5. Click **Generate Authoring Prompt**, then **Copy Prompt** or **Download Prompt**.
6. Paste the prompt into a fresh external AI conversation (ChatGPT, Cursor, etc.).

### JSON import and local drafts

1. After receiving AI JSON, paste it into **Mystery JSON** or select a local `.json` file.
2. Click **Validate Mystery**. The importer checks resource limits, structure, production integrity, registry conflicts, and the factory 300-point policy.
3. On failure, use **Copy AI Correction Prompt**, correct externally, and re-import.
4. On success, optionally **Save Validated Draft**. Drafts are stored under `artifacts/case-factory/drafts/` (gitignored), begin unapproved, and can be reopened from **Saved Drafts**.
5. Human approval, export, and production registration remain deferred. External AI generation remains manual.

Imported identity must match the proposed case identity. Local draft checks are machine-local and do not reserve production numbers.

### Quality Control (reviews and revisions)

1. Open **Quality Control** and refresh the saved draft list.
2. Select a draft. Generate the **Blind Prompt** (public case only) in a fresh AI conversation, then paste the structured review JSON.
3. Generate the **Adversarial Prompt** (includes the private solution) in a separate conversation, then paste findings.
4. Independent verdict comparison and blocking/advisory findings are displayed. Reviews never establish approval.
5. Generate a **Revision Prompt**, paste corrected complete JSON, **Validate Replacement**, then confirm **Save New Revision**.
6. Content-changing revisions increment the trusted revision, keep the draft UUID and case identity, outdated prior reviews, and keep approval unapproved. Identical content is a no-op.
7. In **Stage C**, acknowledge required findings, then **Approve Draft**, **Request Revision**, or **Reject Draft**.
8. When approved, **Download Production JSON** (`public` + `solution` only) or generate a **Cursor Registration Prompt**. Export does not register, deploy, upload, or publish.

## Command Center Screenshot Studio

Screenshot Studio is **local development only**. It is not a Reddit production entrypoint.

### Start and open

1. Run `npm run admin:dev`.
2. Open `http://127.0.0.1:5174`.
3. Navigate to **Screenshots** in the Command Center sidebar (use the header menu toggle on smaller viewports).

### Generate from the dashboard

1. Choose a registered case, viewport, scenario (or group), and capture mode.
2. Confirm the expected maximum image count.
3. Click **Generate Screenshots**.
4. Watch job status (indeterminate while running). Only one dashboard capture job can run at a time.
5. When the job finishes, the gallery and **Latest Capture** report refresh automatically.

### Screenshot CLI

```bash
npm run screenshots -- --case case-004 --viewport mobile --screen all --mode both
```

Useful flags:

| Flag | Values |
|------|--------|
| `--case` | Registered `case-NNN` IDs |
| `--viewport` | `mobile`, `small-mobile`, `tablet`, `desktop`, or `all` |
| `--screen` | `all`, `investigation`, `verdict`, `results`, or a single scenario id |
| `--mode` | `full-page`, `viewport`, or `both` |
| `--headed` | Optional boolean for headed Chromium (CLI only; dashboard jobs are always headless) |

`viewport=all` means the **standard** set: mobile, tablet, and desktop. It does **not** include `small-mobile`.

Twelve scenarios are supported: introduction; investigation (evidence, evidence-expanded, suspects, suspect-expanded, notebook-empty, notebook-populated); verdict (verdict-empty, verdict-completed); results (results-perfect, results-partial, results-incorrect).

### Artifacts and manifests

- Screenshots are written under `artifacts/screenshots/<caseId>/<viewport>/`.
- Each capture invocation writes a **latest-run** `manifest.json` for that case describing only that run.
- The gallery inventory discovers all valid PNGs on disk and is separate from the latest-run manifest.
- Generated screenshots and manifests are gitignored and are not production assets.

### Local-only boundaries and limitations

- Capture jobs run only through the Vite `serve` Playtest middleware (not `admin:preview` / Reddit production).
- Job execution uses a fixed Node executable, fixed CLI path, and validated argv (`shell: false`). Clients cannot supply executables, env vars, or arbitrary args.
- Dashboard jobs are single-flight and in-memory; they reset when the admin server restarts.
- Independently launched terminal CLI captures are not coordinated with the dashboard job lock and can interfere with the same case’s latest-run manifest.
- Progress UI is indeterminate; the CLI does not emit reliable mid-run percentages.
- Manifest↔file association uses size/dimensions/mtime heuristics without content hashing.

## Production packaging note

`devvit.json` ships only `dist/client` and `dist/server`. Command Center (`admin/`), screenshot scripts (`scripts/screenshots/`), and TypeScript emit under `dist/types/screenshots/` are local tooling and are not Reddit entrypoints.
