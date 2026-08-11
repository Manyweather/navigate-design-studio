# Deployment Guide

No deployment is performed by the repository setup itself. Complete these steps only after the workshop owner approves the configuration.

## Cloudflare service

1. Create or select the D1 database used by the existing Navigate playtesting service.
2. Apply `worker/migrations/0000_legacy_base.sql` only for a new database, then apply `0001_journey_v2.sql`.
3. Put the real D1 database ID and exact GitHub Pages origin in `worker/wrangler.toml`.
4. Configure `NAVIGATE_WORKSHOP_ACCESS_CODE`, `GENESIS_ACCESS_CODE`, `GENESIS_SHEETS_WEBHOOK_URL`, and `GENESIS_SHEETS_SHARED_SECRET` as Worker secrets. The Navigate API falls back to the legacy Genesis code only to ease migration; set the Navigate-specific code for live workshops. The Sheets variables are optional when no reporting mirror is required.
5. Run the Worker checks and deploy with `pnpm worker:deploy`.
6. Confirm `/api/navigate/health`, access validation, contributor creation, deletion, and CORS from the exact Pages origin.

The Worker keeps `/api/genesis` and `/api/before-day-one` for existing clients.

## Google Sheets reporting mirror

Use `integrations/google-sheets/Code.gs` to create a private reporting mirror. Follow `integrations/google-sheets/README.md` to configure its Script Properties, deploy the receiver, and set the two Cloudflare secrets. D1 remains the primary record and the Worker outbox retries Sheet delivery without blocking the participant journey.

## GitHub Pages

1. Create a public repository named `navigate-design-studio` and push this project to its `main` branch.
2. Set the repository variable `NAVIGATE_API_URL` to the absolute `/api/navigate` Worker URL.
3. In repository Pages settings, select **GitHub Actions** as the publishing source.
4. Run the included workflow and review its generated URL.
5. Exercise contributor and view-only paths on the deployed origin before sharing the access code.

The workflow follows GitHub’s current custom Pages artifact flow with configure, upload, and deploy steps. It does not deploy the Cloudflare Worker.
