# Google Sheets reporting mirror

Cloudflare D1 remains the source of truth. This optional integration copies consented, pseudonymous records into a private Google Sheet so the workshop team can review responses without direct database access.

## Create the receiver

1. Create or open the private workshop feedback Google Sheet.
2. Open **Extensions → Apps Script**.
3. Replace `Code.gs` with this directory's `Code.gs` and copy `appsscript.json` into the project manifest.
4. In **Project Settings → Script Properties**, add:
   - `NAVIGATE_SHEET_ID`: the spreadsheet ID between `/d/` and `/edit` in the Sheet URL.
   - `NAVIGATE_SHEETS_SHARED_SECRET`: a long, random value used only by the Worker and this script.
5. Deploy as a web app:
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the deployed `/exec` URL. The endpoint is public only as a transport; requests without the shared secret are rejected.

## Connect Cloudflare

Set these Worker secrets, then redeploy the Worker:

```shell
wrangler secret put GENESIS_SHEETS_WEBHOOK_URL --config worker/wrangler.toml
wrangler secret put GENESIS_SHEETS_SHARED_SECRET --config worker/wrangler.toml
pnpm worker:deploy
```

`GENESIS_SHEETS_WEBHOOK_URL` is the Apps Script `/exec` URL. `GENESIS_SHEETS_SHARED_SECRET` must exactly match `NAVIGATE_SHEETS_SHARED_SECRET` in Apps Script. The legacy environment-variable names are retained for backward compatibility.

## Delivery behavior

- The Worker writes to D1 first and retries failed Sheet deliveries from its outbox.
- The receiver deduplicates deliveries by outbox ID and upserts records by record ID.
- `Delete my contribution` removes that session's rows from the reporting tabs and leaves a deletion receipt in `Delivery Log`.
- Keep the Sheet private. Do not add names, email addresses, PHI, grades, or course submissions.
- Apply the approved retention policy manually; this integration does not automatically purge records.
