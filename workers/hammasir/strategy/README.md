# Hammasir Strategy Explorer

The employee portal opens the strategy map at `/hammasir#strategy/map`. The two other destinations are `#strategy/overview` and `#strategy/unit`. Links can select an objective, edge, unit or curated path by stable ID. A signed-out visitor sees the existing personnel login at the same address. Signing in preserves the requested selection.

## Access and boundaries

The Next.js site uses static export on GitHub Pages. It ships the portal shell and rendering code. The Hammasir Worker authenticates the existing bearer session and checks a capability for the installed snapshot on every strategy read. Detail requests also carry the graph's content revision. A different revision returns HTTP 409 and requires a refresh. All strategy responses use private, no-store caching. Source references contain document names and printed citations.

Admins can browse the installed snapshot in **/hammasir/admin → راهنمای استراتژی** with both employee switches off. To open employee access, turn on **راهنمای استراتژی پرسنل** in the dashboard. The guide can open while the campaign stays paused.

In **/hammasir/admin → اطلاعات پایه → پرسنل**, open the employee's details, select **مجوز مرور پیش‌نویس استراتژی** and save. This allows the employee to review the whole draft, including proposed unit associations, when the employee guide switch is on. Clearing the checkbox revokes subsequent reads immediately. The portal updates its navigation on refresh or when the tab regains focus. Manager status alone gives no access to a draft. For an explicitly approved and published snapshot, use the existing **مدیر یا سرپرست** role. That role also governs existing team functions. Draft access has its own checkbox so granting it does not confer team privileges.

Hammasir team IDs identify operational teams/sites. Its department field selects learning tracks. The source supplies no verified bridge to the proposed organization, so the unit view asks the user to select a unit. Unit selection never edits the employee profile.

## Local setup

Use the repository's Node.js and npm setup. Run the website commands at the project root and the Worker commands under `workers/hammasir`.

1. Install dependencies with `npm ci` in both directories. Supply the private snapshot checkout at `workers/hammasir/strategy/private`. This workspace already contains it. Its Git history is independent of the website checkout. On another machine, restore the directory from private storage, including `strategy-data/`, `regression/` and the data contract. Keep a private backup of this checkout.
2. Follow the Hammasir README for local `.dev.vars`, using development-only values for `ADMIN_TOKEN` and `PIN_PEPPER` of at least 16 characters. Run `npm run db:migrate:local` and, on a fresh demo database, `npm run db:seed:local`.
3. Start the Worker with `npm run dev -- --ip 127.0.0.1 --port 8787 --var ALLOWED_ORIGIN:http://127.0.0.1:3000`.
4. At the website root run `NEXT_PUBLIC_HAMMASIR_API_URL=http://127.0.0.1:8787 npm run dev -- --hostname 127.0.0.1`. Open `http://127.0.0.1:3000/hammasir/admin` and enable employee guide access in the dashboard. Create a local employee or edit a test employee and grant draft review. Sign in at `http://127.0.0.1:3000/hammasir#strategy/map`.

## Data and release

`private/strategy-data/*.json` is the authoritative input. The private checkout includes the supplied data contract and the original source-table archive. `contract.ts` defines runtime decoders. `validate.ts` checks the whole snapshot. `src/strategy/views.ts` produces the graph, overview, and per-ID objective, edge and unit responses. Stable IDs are preserved through each step. The private generated Worker asset is disposable. Ordinary updates need only the JSON files.

1. Edit a single version in the private checkout, preserving nulls, IDs, scope, citations and separate assignment and hypothesis statuses. Bump `metadata.dataset_version`. For a private AI-assisted update, use this prompt with the approved source material:

   > Update the private strategy snapshot from these reviewed report changes. Preserve existing IDs, source citations, time lags, and unknown values. Keep current and proposed structures distinct. Describe source conflicts separately. Change only evidenced records and their references. Keep the snapshot draft unless the release authorization explicitly changes its status. Show a record-level diff and validation diagnostics.

2. Run `npm run strategy:validate` and review `git -C strategy/private diff`. Warnings identify missing evidence, measurements, ownership and graph coverage. Record-level diagnostics identify blocking structural errors. Run `npm run strategy:test` when changing the snapshot, traversal, validation or projections. Update the version-specific assertions when introducing a new strategy release.
3. An approved release requires an explicit organizational decision, an approval date, a publication date and review of every record included in its authorized view. The build rejects remaining draft or unconfirmed record approval statuses in an approved snapshot. Hypothesis testing status is independent. Keep excluded proposals in private draft history.
4. Commit the reviewed JSON to the **private** history. Ordinary Wrangler builds validate before replacing the generated snapshot atomically. Invalid input blocks deployment and preserves the running release. In local development the last valid generated payload remains usable. A fresh local Worker without a valid snapshot serves a localized strategy error and keeps the rest of the portal available.
5. For an authorized deployment, restore the private checkout on the trusted Worker build machine, apply pending D1 migrations using the existing `npm run db:migrate` workflow **before** deploying the Worker, and run `npm run deploy` in the Worker directory. Then release the static frontend through the existing Pages workflow. The public Pages job does not require the private checkout. Roll back content by building a previously reviewed private revision or rolling back the Worker deployment.

## Verification

- Website root — `npm run lint`, `npx tsc --noEmit --incremental false` and `npm run build`.
- Worker — `npm run typecheck`, `npm run check:curriculum`, `npm run strategy:validate`, `npm run strategy:test` and, after building the site, `npm run strategy:check-export`.
- API integration — use a fresh, disposable local D1 database. Apply migrations, load the seed and start Wrangler with the local fixtures described at the head of `scripts/e2e.mjs`, including `CAMPAIGN_START:2026-06-01`. Run `npm run strategy:e2e`. This exercises the existing portal suite plus draft grants, revocation, unauthenticated reads, snapshot mismatch, missing IDs and unsupported writes. The suite creates and edits test accounts.
- Browser — use the same local-only Worker at port 8787 with `ALLOWED_ORIGIN:http://127.0.0.1:3108`. Start Next with the local Worker URL at port 3108. Run `npm run strategy:browser` with Chrome installed. `CHROME_BIN` selects another Chromium executable. `STRATEGY_SCREENSHOT_DIR` optionally selects an existing private directory for desktop and mobile images. The browser test manages its own disposable employee.

The original Word report was not part of the handoff. Source references and strategy text come from the supplied snapshot. Review changes against the original documents in the private authoring environment.

## SQL export and consolidated report rollout

The private snapshot is the strategy source for the Worker. Run the following in `workers/hammasir`:

```bash
npm run strategy:validate
npm run strategy:test
npm run strategy:export-sql
npm run strategy:prepare
npx wrangler deploy --dry-run
```

The exporter writes a timestamp-free, versioned SQL seed to `strategy/private/sql/`. Import it into a private SQLite 3 database for reporting or handoff. Re-importing replaces that version inside a single transaction and preserves other versions. The SQL provides views for objectives, relationships, metrics, initiatives, decision rules and scorecard dependencies. Every view exposes `dataset_version`, `id` and the JSON record in `payload`. The seed can be imported with SQLite or Python's standard-library `sqlite3`. Example for an existing private dataset:

```bash
sqlite3 strategy/private/strategy.sqlite < strategy/private/sql/0.2.0-draft.sql
sqlite3 strategy/private/strategy.sqlite \
  "SELECT id, json_extract(payload, '$.title') FROM strategy_kpis WHERE dataset_version = '0.2.0-draft' ORDER BY id;"
```

Publish the portal using the Worker deployment workflow above and the normal website build for the updated overview and metric views. On staging, preview the revision in the admin guide with employee access closed. Verify source citations, changed objective codes, program phases, revision-scoped detail reads and reviewer permissions. When ready, use the existing employee guide switch and the intended reviewer list. Strategy content does not require a D1 schema migration. Apply any separately pending portal migrations before deploying the Worker.

The consolidated report replaces the previous strategy map. Some report codes changed meaning and others were retired. Review existing objective links and KPI mappings against the new release before reusing them. The report's estimated starting values are displayed as reported context. Verified baselines and actual results stay empty until measured. The SQL separates scorecard dependencies and decision rules from the objective graph.
