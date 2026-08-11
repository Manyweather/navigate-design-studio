/**
 * Navigate Design Studio feedback mirror.
 *
 * Deploy this script as a Google Apps Script web app that executes as the
 * spreadsheet owner. Keep the web-app URL and shared secret in Cloudflare.
 */
const NAVIGATE_TABS = {
  Responses: ["Response ID", "Participant ID", "Prompt ID", "Stage", "Response Status", "Response", "Updated At", "Session ID"],
  "Experience Runs": ["Run ID", "Participant ID", "Experience", "Version", "Status", "Started At", "Completed At", "Completion Source", "Session ID"],
  "Journey Summary": ["Session ID", "Participant ID", "Build Version", "Completed At"],
  Events: ["Event ID", "Participant ID", "Event Type", "Run ID", "Context JSON", "Payload JSON", "Created At", "Session ID"],
  Sessions: ["Session ID", "Participant ID", "Status", "Notice Version", "Consented At", "Created At"],
  "Delivery Log": ["Outbox ID", "Record Type", "Record ID", "Action", "Status", "Delivered At", "Session ID", "Details"],
  "Legacy Records": ["Record ID", "Record Type", "Reviewer Code", "Experience", "Status", "Created At", "Payload JSON"],
};

const NAVIGATE_RECORD_TYPES = new Set([
  "journey_session",
  "journey_run",
  "journey_event",
  "journey_response",
  "journey_completion",
  "journey_session_delete",
  "session",
  "run",
  "event",
  "annotation",
  "exit_review",
]);

function doGet() {
  return navigateOutput({ ok: true, service: "Navigate Design Studio Sheet mirror", version: "1.0.0" });
}

function doPost(e) {
  try {
    const input = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const props = PropertiesService.getScriptProperties();
    const expectedSecret = props.getProperty("NAVIGATE_SHEETS_SHARED_SECRET") || "";
    const sheetId = props.getProperty("NAVIGATE_SHEET_ID") || "";

    if (!expectedSecret || !sheetId) throw new Error("The Sheet receiver has not been configured.");
    if (!navigateSecretsMatch(String(input.secret || ""), expectedSecret)) return navigateOutput({ ok: false, error: "Unauthorized" });
    if (!input.outboxId || !input.recordType || !input.recordId || !input.data) return navigateOutput({ ok: false, error: "Incomplete delivery" });
    if (!NAVIGATE_RECORD_TYPES.has(String(input.recordType))) return navigateOutput({ ok: false, error: "Unknown record type" });

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const book = SpreadsheetApp.openById(sheetId);
      if (navigateHasDelivery(book, input.outboxId)) return navigateOutput({ ok: true, duplicate: true, outboxId: input.outboxId });

      const result = navigateDeliver(book, String(input.recordType), String(input.recordId), input.data);
      navigateAppendDelivery(book, [
        input.outboxId,
        input.recordType,
        input.recordId,
        result.action,
        "delivered",
        new Date().toISOString(),
        result.sessionId,
        result.details,
      ]);
      return navigateOutput({ ok: true, outboxId: input.outboxId });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(error);
    return navigateOutput({ ok: false, error: String((error && error.message) || error) });
  }
}

function navigateDeliver(book, recordType, recordId, data) {
  if (recordType === "journey_session_delete") {
    const sessionId = String(data.sessionId || recordId);
    const deleted = navigateDeleteSessionRows(book, sessionId);
    return { action: "delete", sessionId: sessionId, details: JSON.stringify({ deletedRows: deleted, deletedAt: data.deletedAt || "" }) };
  }

  const routes = {
    journey_session: ["Sessions", [data.id, data.participantId, data.status, data.noticeVersion, data.consentedAt, data.createdAt]],
    journey_run: ["Experience Runs", [data.id, data.participantId, data.experience, data.version, data.status, data.startedAt, data.completedAt, data.completionSource, data.sessionId]],
    journey_event: ["Events", [data.id, data.participantId, data.eventType, data.runId, navigateJson(data.context), navigateJson(data.payload), data.createdAt, data.sessionId]],
    journey_response: ["Responses", [data.id, data.participantId, data.promptId, data.stage, data.status, data.value, data.updatedAt, data.sessionId]],
    journey_completion: ["Journey Summary", [data.sessionId, data.participantId, data.buildVersion, data.completedAt]],
  };

  if (routes[recordType]) {
    navigateUpsert(book, routes[recordType][0], recordId, routes[recordType][1]);
    return { action: "upsert", sessionId: String(data.sessionId || data.id || ""), details: "" };
  }

  const legacyRow = [recordId, recordType, data.reviewerCode, data.experience, data.status || data.draftState, data.createdAt || data.updatedAt, navigateJson(data)];
  navigateUpsert(book, "Legacy Records", recordId, legacyRow);
  return { action: "upsert", sessionId: String(data.sessionId || data.id || ""), details: "Legacy endpoint record" };
}

function navigateDeleteSessionRows(book, sessionId) {
  const targets = [
    ["Responses", 8],
    ["Experience Runs", 9],
    ["Journey Summary", 1],
    ["Events", 8],
    ["Sessions", 1],
  ];
  const result = {};
  targets.forEach(function (target) {
    const sheet = navigateEnsureSheet(book, target[0]);
    const rowCount = sheet.getLastRow() - 1;
    if (rowCount <= 0) {
      result[target[0]] = 0;
      return;
    }
    const values = sheet.getRange(2, target[1], rowCount, 1).getDisplayValues();
    let deleted = 0;
    for (let index = values.length - 1; index >= 0; index -= 1) {
      if (String(values[index][0]) === sessionId) {
        sheet.deleteRow(index + 2);
        deleted += 1;
      }
    }
    result[target[0]] = deleted;
  });
  return result;
}

function navigateUpsert(book, sheetName, recordId, values) {
  const sheet = navigateEnsureSheet(book, sheetName);
  const rowCount = sheet.getLastRow() - 1;
  const ids = rowCount > 0 ? sheet.getRange(2, 1, rowCount, 1).getDisplayValues().flat() : [];
  const index = ids.indexOf(String(recordId));
  const row = index >= 0 ? index + 2 : sheet.getLastRow() + 1;
  sheet.getRange(row, 1, 1, values.length).setValues([values.map(navigateCleanCell)]);
}

function navigateAppendDelivery(book, values) {
  const sheet = navigateEnsureSheet(book, "Delivery Log");
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, values.length).setValues([values.map(navigateCleanCell)]);
}

function navigateHasDelivery(book, outboxId) {
  const sheet = navigateEnsureSheet(book, "Delivery Log");
  const rowCount = sheet.getLastRow() - 1;
  if (rowCount <= 0) return false;
  return sheet.getRange(2, 1, rowCount, 1).getDisplayValues().some(function (row) {
    return String(row[0]) === String(outboxId);
  });
}

function navigateEnsureSheet(book, name) {
  let sheet = book.getSheetByName(name);
  if (!sheet) sheet = book.insertSheet(name);
  const headers = NAVIGATE_TABS[name];
  if (!headers) throw new Error("Unknown sheet: " + name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground("#F3F4F6").setFontWeight("bold").setFontColor("#202124");
    sheet.setFrozenRows(1);
    sheet.setHiddenGridlines(true);
  }
  return sheet;
}

function navigateCleanCell(value) {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function navigateJson(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function navigateSecretsMatch(actual, expected) {
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) mismatch |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  return mismatch === 0;
}

function navigateOutput(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
