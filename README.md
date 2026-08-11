# Navigate Design Studio

Navigate Design Studio is a public, laptop- and tablet-first participant workspace for formative evaluation of two connected educational-transition experiences:

1. Navigate: Before Day One
2. Navigate: Week One

Students participate as **Student Design Partners**. The interface guides them through both experiences, optional transition reflections, comparative reflection, and an embedded Design Studio. It does not collect names, email addresses, course submissions, survey profiles, or protected health information.

## Architecture

- React, TypeScript, and Vite frontend published as static GitHub Pages files.
- Versioned, self-contained HTML experience snapshots under `vendor/experiences/`.
- Build-time adapters that create same-origin experience files under `public/experiences/` and report a small allowlist of events to the parent workspace.
- Cloudflare Worker and D1 schema under `worker/`, preserving the prior Genesis and Before Day One API routes while adding `/api/navigate`.
- Contributor mode uses a pseudonymous Participant ID and 30-day resume token. View-only mode creates no Participant ID, does not save progress, and does not send application activity.

## Local setup

Requirements: Node.js 24 and pnpm 11.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Replace `VITE_NAVIGATE_API_URL` with the deployed Worker endpoint. Until it is replaced, the application displays a configuration warning and offers a non-recording development preview.

The source experience snapshots are committed so the public repository remains reproducible. `pnpm sync:experiences` hashes them, injects the narrow messaging adapters, and regenerates the version manifest.

## Verification

```bash
pnpm test
pnpm check:worker
pnpm build
pnpm test:e2e
```

The browser checks cover 1440×900, 1024×768, 768×1024, and 375×812 viewports, keyboard reachability, and serious/critical automated accessibility violations.

## Configuration and deployment

- Frontend settings are documented in `.env.example` and are safe to expose in a browser build.
- Workshop codes, webhook URLs, and shared secrets belong only in Cloudflare Worker secrets.
- Set the GitHub repository variable `NAVIGATE_API_URL` before enabling the Pages workflow.
- Replace the D1 database ID and allowed origins in `worker/wrangler.toml`.
- Apply both SQL migrations in order before deploying the Worker.

See [DEPLOYMENT.md](DEPLOYMENT.md), [PRIVACY.md](PRIVACY.md), and [DATA_RETENTION.md](DATA_RETENTION.md) before a live session.

## Project record

- [Educational philosophy](EDUCATIONAL_PHILOSOPHY.md)
- [Roadmap](ROADMAP.md)
- [Release notes](CHANGELOG.md)
- [Playtest history](PLAYTEST_HISTORY.md)
- [Content and brand rights](CONTENT_NOTICE.md)

Code is available under the MIT license. Navigate content, media, characters, and institutional branding are not covered by that license.
