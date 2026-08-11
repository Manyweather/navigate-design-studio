// The legacy Sites build used to replace this token with a hosted HTML shell.
// The v2 repository serves its frontend from GitHub Pages, so the Worker keeps
// only the API and compatibility redirects.
const NAVIGATE_HTML = "";

const CATEGORIES = new Set([
  "authenticity", "role_accuracy", "dignity_consent", "feasibility", "language_tone", "safety",
  "clarity", "story_flow", "theme_engagement", "accuracy", "guidance_voice", "layout_navigation",
  "technical", "other"
]);
const PRIORITIES = new Set(["keep", "suggestion", "must_fix"]);
const EXPERIENCES = new Set(["navigate-full", "before-day-one", "before-day-one-full", "week-one"]);
const JOURNEY_EVENTS = new Set([
  "stage_view", "experience_start", "experience_phase", "experience_interaction",
  "resource_open", "experience_complete", "reflection_answered", "reflection_skipped",
  "journey_complete"
]);
const PROMPT_STAGES = new Set([
  "transition", "comparison", "educational-value", "usability", "authenticity", "innovation"
]);
const PROMPT_IDS = new Set([
  "transition-understanding", "transition-uncertainty", "comparison-stronger", "comparison-first-change",
  "value-prepare", "value-expand", "usability-friction", "authenticity-missing",
  "authenticity-realism", "innovation-next"
]);
const READINESS = new Set(["ready", "ready_with_revisions", "not_ready"]);
const workshopAccessCode = (env) => env.NAVIGATE_WORKSHOP_ACCESS_CODE || env.GENESIS_ACCESS_CODE || "";
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, oai-sites-authorization",
  "access-control-allow-methods": "POST, OPTIONS",
  "cache-control": "no-store",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });
}
function now() { return new Date().toISOString(); }
function safeString(value, max = 3000) {
  return String(value ?? "").replace(/\u0000/g, "").trim().slice(0, max);
}
function validId(value) { return /^[a-zA-Z0-9_-]{8,100}$/.test(String(value || "")); }
function reviewerCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `Reviewer ${Array.from(bytes, b => chars[b % chars.length]).join("")}`;
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
async function equalSecret(a, b) {
  const [da, db] = await Promise.all([digest(a), digest(b)]);
  let mismatch = da.length ^ db.length;
  for (let i = 0; i < Math.min(da.length, db.length); i++) mismatch |= da.charCodeAt(i) ^ db.charCodeAt(i);
  return mismatch === 0;
}
async function body(request) {
  const text = await request.text();
  if (text.length > 120000) throw new Error("Request is too large.");
  return JSON.parse(text || "{}");
}
async function sessionFor(env, token) {
  if (!token || token.length > 240) return null;
  const tokenHash = await digest(token);
  const session = await env.DB.prepare("SELECT * FROM review_sessions WHERE token_hash = ? AND expires_at > ?").bind(tokenHash, now()).first();
  if (session) await env.DB.prepare("UPDATE review_sessions SET last_seen_at = ? WHERE id = ?").bind(now(), session.id).run();
  return session;
}
async function ownedRun(env, sessionId, runId) {
  return env.DB.prepare("SELECT * FROM experience_runs WHERE id = ? AND session_id = ?").bind(runId, sessionId).first();
}
function contextValue(input, experience, version) {
  const context = input && typeof input === "object" ? input : {};
  const choices = Array.isArray(context.choices) ? context.choices.slice(-40).map(x => safeString(x, 300)) : [];
  return {
    experience,
    version: safeString(version, 80),
    phase: safeString(context.phase, 160),
    householdId: safeString(context.householdId, 160),
    householdLabel: safeString(context.householdLabel, 240),
    route: safeString(context.route, 160),
    choices,
    retries: Math.max(0, Math.min(999, Number(context.retries) || 0)),
    targetId: safeString(context.targetId, 240),
    targetLabel: safeString(context.targetLabel, 500),
  };
}
async function queueSheet(env, recordType, recordId, payload) {
  const timestamp = now();
  await env.DB.prepare(`
    INSERT INTO sheet_outbox (id, record_type, record_id, payload, status, attempts, next_attempt_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?)
    ON CONFLICT(record_type, record_id) DO UPDATE SET payload = excluded.payload, status = 'pending',
      next_attempt_at = excluded.next_attempt_at, updated_at = excluded.updated_at
  `).bind(crypto.randomUUID(), recordType, recordId, JSON.stringify(payload), timestamp, timestamp, timestamp).run();
}
async function flushOutbox(env) {
  if (!env.GENESIS_SHEETS_WEBHOOK_URL || !env.GENESIS_SHEETS_SHARED_SECRET) return;
  const batch = await env.DB.prepare("SELECT * FROM sheet_outbox WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY created_at LIMIT 25").bind(now()).all();
  for (const row of batch.results || []) {
    try {
      const response = await fetch(env.GENESIS_SHEETS_WEBHOOK_URL, {
        method: "POST",
        redirect: "follow",
        headers: { "content-type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ secret: env.GENESIS_SHEETS_SHARED_SECRET, outboxId: row.id, recordType: row.record_type, recordId: row.record_id, data: JSON.parse(row.payload) }),
      });
      if (!response.ok) throw new Error(`Sheet delivery ${response.status}`);
      const delivery = await response.json().catch(() => null);
      if (!delivery?.ok) throw new Error("Sheet delivery was not acknowledged");
      await env.DB.prepare("UPDATE sheet_outbox SET status = 'delivered', updated_at = ? WHERE id = ?").bind(now(), row.id).run();
    } catch {
      const attempts = Number(row.attempts || 0) + 1;
      const delay = Math.min(3600, 15 * 2 ** Math.min(attempts, 8));
      const next = new Date(Date.now() + delay * 1000).toISOString();
      await env.DB.prepare("UPDATE sheet_outbox SET attempts = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?")
        .bind(attempts, next, now(), row.id).run();
    }
  }
}
async function handleAccess(env, input) {
  if (!env.GENESIS_ACCESS_CODE) return json({ ok: false, error: "The access code has not been configured." }, 503);
  if (!await equalSecret(safeString(input.accessCode, 200), env.GENESIS_ACCESS_CODE)) return json({ ok: false, error: "That access code was not accepted." }, 403);
  const clientId = validId(input.clientId) ? input.clientId : crypto.randomUUID();
  const existing = await env.DB.prepare("SELECT * FROM review_sessions WHERE client_id = ? AND expires_at > ?").bind(clientId, now()).first();
  if (existing && input.resumeToken && await equalSecret(await digest(input.resumeToken), existing.token_hash)) {
    return json({ ok: true, clientId, token: input.resumeToken, reviewerCode: existing.reviewer_code });
  }
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const id = crypto.randomUUID();
  const code = reviewerCode();
  const created = now();
  const expires = new Date(Date.now() + 30 * 86400000).toISOString();
  await env.DB.prepare("INSERT OR REPLACE INTO review_sessions (id, client_id, token_hash, reviewer_code, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, clientId, await digest(token), code, created, expires, created).run();
  await queueSheet(env, "session", id, { id, clientId, reviewerCode: code, status: "active", createdAt: created, lastSeenAt: created });
  return json({ ok: true, clientId, token, reviewerCode: code });
}
async function handleStartRun(env, session, input) {
  const experience = safeString(input.experience, 80);
  const version = safeString(input.version, 80);
  const runId = safeString(input.runId, 100);
  if (!EXPERIENCES.has(experience) || !version || !validId(runId)) return json({ ok: false, error: "Invalid experience run." }, 400);
  const existing = await env.DB.prepare("SELECT * FROM experience_runs WHERE id = ?").bind(runId).first();
  if (existing && existing.session_id !== session.id) return json({ ok: false, error: "This experience run belongs to another reviewer." }, 403);
  if (!existing) {
    const startedAt = now();
    await env.DB.prepare("INSERT INTO experience_runs (id, session_id, experience, version, status, started_at) VALUES (?, ?, ?, ?, 'in_progress', ?)")
      .bind(runId, session.id, experience, version, startedAt).run();
    await queueSheet(env, "run", runId, { id: runId, reviewerCode: session.reviewer_code, experience, version, status: "in_progress", startedAt });
  }
  return json({ ok: true, runId });
}
async function handleEvent(env, session, input) {
  const run = await ownedRun(env, session.id, safeString(input.runId, 100));
  if (!run || run.status === "finalized") return json({ ok: false, error: "This run is not editable." }, 403);
  const event = input.event && typeof input.event === "object" ? input.event : {};
  const type = safeString(event.type, 100);
  if (!type) return json({ ok: false, error: "Event type is required." }, 400);
  const eventId = validId(event.id) ? event.id : crypto.randomUUID();
  const context = contextValue(input.context, run.experience, run.version);
  const createdAt = safeString(event.at, 60) || now();
  await env.DB.prepare("INSERT OR IGNORE INTO interaction_events (id, run_id, session_id, experience, event_type, context, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(eventId, run.id, session.id, run.experience, type, JSON.stringify(context), JSON.stringify(event), createdAt).run();
  await env.DB.prepare("UPDATE experience_runs SET last_context = ? WHERE id = ?").bind(JSON.stringify(context), run.id).run();
  if (type === "experience_complete") await env.DB.prepare("UPDATE experience_runs SET status = 'completed' WHERE id = ? AND status = 'in_progress'").bind(run.id).run();
  await queueSheet(env, "event", eventId, { id: eventId, runId: run.id, reviewerCode: session.reviewer_code, experience: run.experience, eventType: type, context, payload: event, createdAt });
  return json({ ok: true, eventId });
}
async function handleUpsertAnnotation(env, session, input) {
  const note = input.annotation && typeof input.annotation === "object" ? input.annotation : {};
  const run = await ownedRun(env, session.id, safeString(note.runId, 100));
  if (!run || run.status === "finalized") return json({ ok: false, error: "This review is already finalized." }, 403);
  const id = safeString(note.annotationId, 100);
  const category = safeString(note.category, 40);
  const priority = safeString(note.priority, 40);
  const text = safeString(note.text, 3000);
  if (!validId(id) || !CATEGORIES.has(category) || !PRIORITIES.has(priority) || !text) return json({ ok: false, error: "The annotation is incomplete or invalid." }, 400);
  const context = contextValue(note.context, run.experience, run.version);
  const previous = await env.DB.prepare("SELECT * FROM annotations WHERE id = ?").bind(id).first();
  if (previous && previous.session_id !== session.id) return json({ ok: false, error: "This annotation belongs to another reviewer." }, 403);
  const createdAt = previous?.created_at || safeString(note.createdAt, 60) || now();
  const updatedAt = now();
  await env.DB.prepare(`
    INSERT INTO annotations (id, run_id, session_id, reviewer_code, experience, version, category, priority, text, context, draft_state, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    ON CONFLICT(id) DO UPDATE SET category = excluded.category, priority = excluded.priority, text = excluded.text,
      context = excluded.context, updated_at = excluded.updated_at, deleted_at = NULL
  `).bind(id, run.id, session.id, session.reviewer_code, run.experience, run.version, category, priority, text, JSON.stringify(context), createdAt, updatedAt).run();
  await queueSheet(env, "annotation", id, { id, runId: run.id, reviewerCode: session.reviewer_code, experience: run.experience, version: run.version, category, priority, text, context, draftState: "draft", createdAt, updatedAt, deletedAt: "" });
  return json({ ok: true, annotationId: id });
}
async function handleDeleteAnnotation(env, session, input) {
  const id = safeString(input.annotationId, 100);
  const note = await env.DB.prepare("SELECT a.*, r.status AS run_status FROM annotations a JOIN experience_runs r ON r.id = a.run_id WHERE a.id = ? AND a.session_id = ?").bind(id, session.id).first();
  if (!note || note.run_status === "finalized") return json({ ok: false, error: "This annotation cannot be deleted." }, 403);
  const deletedAt = now();
  await env.DB.prepare("UPDATE annotations SET deleted_at = ?, updated_at = ? WHERE id = ?").bind(deletedAt, deletedAt, id).run();
  await queueSheet(env, "annotation", id, { id, runId: note.run_id, reviewerCode: session.reviewer_code, experience: note.experience, deletedAt, draftState: "deleted" });
  return json({ ok: true });
}
function rating(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0;
}
async function handleFinalize(env, session, input) {
  const run = await ownedRun(env, session.id, safeString(input.runId, 100));
  if (!run || run.experience !== input.experience) return json({ ok: false, error: "Experience run was not found." }, 404);
  if (run.status === "finalized") return json({ ok: true, alreadyFinalized: true });
  if (run.status !== "completed" && run.experience !== "before-day-one-full") {
    return json({ ok: false, error: "Complete the household visit before finalizing." }, 409);
  }
  const r = input.review && typeof input.review === "object" ? input.review : {};
  const values = [rating(r.authenticity), rating(r.roleAccuracy), rating(r.dignityConsent), rating(r.feasibility)];
  const readiness = safeString(r.readiness, 40);
  if (values.some(v => !v) || !READINESS.has(readiness)) return json({ ok: false, error: "All ratings and a readiness choice are required." }, 400);
  const timestamp = now();
  const exitId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO exit_reviews (id, run_id, session_id, reviewer_code, experience, authenticity, role_accuracy, dignity_consent, feasibility, readiness, keep_text, change_text, add_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(exitId, run.id, session.id, session.reviewer_code, run.experience, ...values, readiness, safeString(r.keepText), safeString(r.changeText), safeString(r.addText), timestamp, timestamp),
    env.DB.prepare("UPDATE annotations SET draft_state = 'finalized', updated_at = ? WHERE run_id = ? AND deleted_at IS NULL").bind(timestamp, run.id),
    env.DB.prepare("UPDATE experience_runs SET status = 'finalized', completed_at = ? WHERE id = ?").bind(timestamp, run.id),
  ]);
  await queueSheet(env, "exit_review", exitId, { id: exitId, runId: run.id, reviewerCode: session.reviewer_code, experience: run.experience, authenticity: values[0], roleAccuracy: values[1], dignityConsent: values[2], feasibility: values[3], readiness, keepText: safeString(r.keepText), changeText: safeString(r.changeText), addText: safeString(r.addText), createdAt: timestamp });
  await queueSheet(env, "run", run.id, { id: run.id, reviewerCode: session.reviewer_code, experience: run.experience, version: run.version, status: "finalized", startedAt: run.started_at, completedAt: timestamp });
  const notes = await env.DB.prepare("SELECT * FROM annotations WHERE run_id = ? AND deleted_at IS NULL").bind(run.id).all();
  for (const note of notes.results || []) {
    await queueSheet(env, "annotation", note.id, { id: note.id, runId: run.id, reviewerCode: session.reviewer_code, experience: note.experience, version: note.version, category: note.category, priority: note.priority, text: note.text, context: JSON.parse(note.context), draftState: "finalized", createdAt: note.created_at, updatedAt: timestamp, deletedAt: "" });
  }
  return json({ ok: true });
}
async function handleReveal(env, session, input) {
  const experience = safeString(input.experience, 80);
  if (!EXPERIENCES.has(experience)) return json({ ok: false, error: "Invalid experience." }, 400);
  const own = await env.DB.prepare("SELECT id FROM experience_runs WHERE session_id = ? AND experience = ? AND status = 'finalized' LIMIT 1").bind(session.id, experience).first();
  if (!own) return json({ ok: false, error: "Finalize this experience before viewing combined feedback." }, 403);
  const rows = await env.DB.prepare(`
    SELECT a.reviewer_code, a.category, a.priority, a.text, a.context, a.updated_at
    FROM annotations a JOIN experience_runs r ON r.id = a.run_id
    WHERE a.experience = ? AND a.draft_state = 'finalized' AND a.deleted_at IS NULL AND r.status = 'finalized'
    ORDER BY json_extract(a.context, '$.phase'), a.updated_at
  `).bind(experience).all();
  return json({ ok: true, annotations: (rows.results || []).map(row => ({ reviewerCode: row.reviewer_code, category: row.category, priority: row.priority, text: row.text, ...JSON.parse(row.context || "{}"), updatedAt: row.updated_at })) });
}
async function handleApi(request, env, ctx) {
  let input;
  try { input = await body(request); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const action = safeString(input.action, 60);
  if (action === "access") {
    const response = await handleAccess(env, input);
    ctx.waitUntil(flushOutbox(env));
    return response;
  }
  const session = await sessionFor(env, input.token);
  if (!session) return json({ ok: false, error: "Your reviewer session is invalid or expired. Enter the access code again." }, 401);
  let response;
  if (action === "start_run") response = await handleStartRun(env, session, input);
  else if (action === "event") response = await handleEvent(env, session, input);
  else if (action === "upsert_annotation") response = await handleUpsertAnnotation(env, session, input);
  else if (action === "delete_annotation") response = await handleDeleteAnnotation(env, session, input);
  else if (action === "finalize") response = await handleFinalize(env, session, input);
  else if (action === "reveal") response = await handleReveal(env, session, input);
  else response = json({ ok: false, error: "Unknown action." }, 404);
  ctx.waitUntil(flushOutbox(env));
  return response;
}

function participantCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return `NDS-${Array.from(bytes, byte => chars[byte % chars.length]).join("")}`;
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(value => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

function isJourneyOriginAllowed(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return allowedOrigins(env).includes(origin.replace(/\/$/, ""));
}

function journeyCors(request, env) {
  const origin = request.headers.get("origin");
  const headers = {
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    "cache-control": "no-store",
    "vary": "Origin",
  };
  if (origin && isJourneyOriginAllowed(request, env)) headers["access-control-allow-origin"] = origin;
  return headers;
}

function journeyJson(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...journeyCors(request, env), "content-type": "application/json; charset=utf-8" },
  });
}

async function handleJourneyAccess(request, env, input) {
  const resumeToken = safeString(input.resumeToken, 240);
  const clientId = safeString(input.clientId, 100);
  if (resumeToken && validId(clientId)) {
    const existing = await sessionFor(env, resumeToken);
    if (existing && existing.client_id === clientId && existing.consent_notice_version) {
      return journeyJson(request, env, {
        ok: true,
        clientId,
        token: resumeToken,
        participantId: existing.reviewer_code,
        resumed: true,
      });
    }
    return journeyJson(request, env, { ok: false, error: "This saved participant session has expired." }, 401);
  }
  if (input.consentGiven !== true) {
    return journeyJson(request, env, { ok: false, error: "Explicit consent is required for contributor mode." }, 400);
  }
  const configuredAccessCode = workshopAccessCode(env);
  if (!configuredAccessCode) {
    return journeyJson(request, env, { ok: false, error: "The workshop access code has not been configured." }, 503);
  }
  if (!await equalSecret(safeString(input.accessCode, 200), configuredAccessCode)) {
    return journeyJson(request, env, { ok: false, error: "That access code was not accepted." }, 403);
  }
  const noticeVersion = safeString(input.noticeVersion, 80);
  if (!noticeVersion || !validId(clientId)) {
    return journeyJson(request, env, { ok: false, error: "The consent notice or client identifier is invalid." }, 400);
  }
  const id = crypto.randomUUID();
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const participantId = participantCode();
  const createdAt = now();
  const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
  await env.DB.prepare(`
    INSERT INTO review_sessions
      (id, client_id, token_hash, reviewer_code, created_at, expires_at, last_seen_at, consent_notice_version, consented_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(id, clientId, await digest(token), participantId, createdAt, expiresAt, createdAt, noticeVersion, createdAt).run();
  await queueSheet(env, "journey_session", id, {
    id, participantId, status: "active", noticeVersion, consentedAt: createdAt, createdAt,
  });
  return journeyJson(request, env, { ok: true, clientId, token, participantId });
}

async function handleJourneyStartRun(request, env, session, input) {
  const runId = safeString(input.runId, 100);
  const experience = safeString(input.experience, 80);
  const version = safeString(input.version, 80);
  if (!validId(runId) || !new Set(["before-day-one", "week-one"]).has(experience) || !version) {
    return journeyJson(request, env, { ok: false, error: "Invalid experience run." }, 400);
  }
  const existing = await env.DB.prepare("SELECT * FROM experience_runs WHERE id = ?").bind(runId).first();
  if (existing && existing.session_id !== session.id) {
    return journeyJson(request, env, { ok: false, error: "This run belongs to another participant." }, 403);
  }
  const startedAt = safeString(input.startedAt, 60) || now();
  if (!existing) {
    await env.DB.prepare("INSERT INTO experience_runs (id, session_id, experience, version, status, started_at) VALUES (?, ?, ?, ?, 'in_progress', ?)")
      .bind(runId, session.id, experience, version, startedAt).run();
    await queueSheet(env, "journey_run", runId, { id: runId, sessionId: session.id, participantId: session.reviewer_code, experience, version, status: "in_progress", startedAt });
  }
  return journeyJson(request, env, { ok: true, runId });
}

async function handleJourneyEvent(request, env, session, input) {
  const event = input.event && typeof input.event === "object" ? input.event : {};
  const eventType = safeString(event.type, 80);
  if (!JOURNEY_EVENTS.has(eventType)) {
    return journeyJson(request, env, { ok: false, error: "That event type is not allowed." }, 400);
  }
  const eventId = validId(event.id) ? event.id : crypto.randomUUID();
  const runId = validId(input.runId) ? input.runId : null;
  if (runId && !await ownedRun(env, session.id, runId)) {
    return journeyJson(request, env, { ok: false, error: "This run belongs to another participant." }, 403);
  }
  const payload = JSON.stringify(event);
  const context = JSON.stringify(input.context && typeof input.context === "object" ? input.context : {});
  if (payload.length > 5000 || context.length > 5000) {
    return journeyJson(request, env, { ok: false, error: "The event payload is too large." }, 413);
  }
  const createdAt = safeString(event.at, 60) || now();
  await env.DB.prepare("INSERT OR IGNORE INTO journey_events (id, session_id, run_id, event_type, context, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(eventId, session.id, runId, eventType, context, payload, createdAt).run();
  await queueSheet(env, "journey_event", eventId, { id: eventId, sessionId: session.id, participantId: session.reviewer_code, runId, eventType, context: JSON.parse(context), payload: event, createdAt });
  return journeyJson(request, env, { ok: true, eventId });
}

async function handleJourneyCompleteRun(request, env, session, input) {
  const run = await ownedRun(env, session.id, safeString(input.runId, 100));
  if (!run) return journeyJson(request, env, { ok: false, error: "Experience run not found." }, 404);
  const completedAt = safeString(input.completedAt, 60) || now();
  const completionSource = safeString(input.completionSource, 20);
  if (!new Set(["adapter", "manual"]).has(completionSource)) {
    return journeyJson(request, env, { ok: false, error: "Invalid completion source." }, 400);
  }
  await env.DB.prepare("UPDATE experience_runs SET status = 'completed', completed_at = ? WHERE id = ?")
    .bind(completedAt, run.id).run();
  await queueSheet(env, "journey_run", run.id, { id: run.id, sessionId: session.id, participantId: session.reviewer_code, experience: run.experience, version: run.version, status: "completed", startedAt: run.started_at, completedAt, completionSource });
  return journeyJson(request, env, { ok: true });
}

async function handleJourneyReflection(request, env, session, input) {
  const response = input.response && typeof input.response === "object" ? input.response : {};
  const promptId = safeString(response.promptId, 100);
  const stage = safeString(response.stage, 40);
  const status = safeString(response.status, 20);
  const value = safeString(response.value, 1200);
  if (!PROMPT_IDS.has(promptId) || !PROMPT_STAGES.has(stage) || !new Set(["answered", "skipped"]).has(status)) {
    return journeyJson(request, env, { ok: false, error: "Invalid reflection response." }, 400);
  }
  if (status === "answered" && !value) {
    return journeyJson(request, env, { ok: false, error: "An answered reflection cannot be empty." }, 400);
  }
  const updatedAt = safeString(response.updatedAt, 60) || now();
  const id = `${session.id}_${promptId}`;
  await env.DB.prepare(`
    INSERT INTO journey_responses (id, session_id, prompt_id, stage, response_status, response_text, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id, prompt_id) DO UPDATE SET
      stage = excluded.stage, response_status = excluded.response_status,
      response_text = excluded.response_text, updated_at = excluded.updated_at
  `).bind(id, session.id, promptId, stage, status, status === "skipped" ? "" : value, updatedAt, updatedAt).run();
  await queueSheet(env, "journey_response", id, { id, sessionId: session.id, participantId: session.reviewer_code, promptId, stage, status, value: status === "skipped" ? "" : value, updatedAt });
  return journeyJson(request, env, { ok: true, id });
}

async function handleJourneyComplete(request, env, session, input) {
  const completedAt = safeString(input.completedAt, 60) || now();
  const buildVersion = safeString(input.buildVersion, 80);
  await env.DB.prepare(`
    INSERT INTO journey_completions (session_id, build_version, completed_at)
    VALUES (?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET build_version = excluded.build_version, completed_at = excluded.completed_at
  `).bind(session.id, buildVersion, completedAt).run();
  await queueSheet(env, "journey_completion", session.id, { sessionId: session.id, participantId: session.reviewer_code, buildVersion, completedAt });
  return journeyJson(request, env, { ok: true });
}

async function handleJourneyDelete(request, env, session) {
  const runRows = await env.DB.prepare("SELECT id FROM experience_runs WHERE session_id = ?").bind(session.id).all();
  const runIds = (runRows.results || []).map(row => row.id);
  const statements = [
    env.DB.prepare("DELETE FROM journey_responses WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM journey_events WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM journey_completions WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM annotations WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM interaction_events WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM exit_reviews WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM experience_runs WHERE session_id = ?").bind(session.id),
    env.DB.prepare("DELETE FROM sheet_outbox WHERE json_extract(payload, '$.sessionId') = ? OR json_extract(payload, '$.id') = ?").bind(session.id, session.id),
    env.DB.prepare("DELETE FROM review_sessions WHERE id = ?").bind(session.id),
  ];
  await env.DB.batch(statements);
  await queueSheet(env, "journey_session_delete", session.id, { sessionId: session.id, participantId: session.reviewer_code, runIds, deletedAt: now() });
  return journeyJson(request, env, { ok: true });
}

async function handleJourneyApi(request, env, ctx) {
  if (!isJourneyOriginAllowed(request, env)) {
    return journeyJson(request, env, { ok: false, error: "This origin is not allowed." }, 403);
  }
  let input;
  try { input = await body(request); }
  catch { return journeyJson(request, env, { ok: false, error: "Invalid request." }, 400); }
  const action = safeString(input.action, 60);
  if (action === "validate_access") {
    const configuredAccessCode = workshopAccessCode(env);
    if (!configuredAccessCode) return journeyJson(request, env, { ok: false, error: "The workshop access code has not been configured." }, 503);
    const accepted = await equalSecret(safeString(input.accessCode, 200), configuredAccessCode);
    return journeyJson(request, env, accepted ? { ok: true } : { ok: false, error: "That access code was not accepted." }, accepted ? 200 : 403);
  }
  if (action === "access") {
    const response = await handleJourneyAccess(request, env, input);
    ctx.waitUntil(flushOutbox(env));
    return response;
  }
  const session = await sessionFor(env, input.token);
  if (!session || !session.consent_notice_version) {
    return journeyJson(request, env, { ok: false, error: "Your participant session is invalid or expired." }, 401);
  }
  let response;
  if (action === "start_run") response = await handleJourneyStartRun(request, env, session, input);
  else if (action === "event") response = await handleJourneyEvent(request, env, session, input);
  else if (action === "complete_run") response = await handleJourneyCompleteRun(request, env, session, input);
  else if (action === "save_reflection") response = await handleJourneyReflection(request, env, session, input);
  else if (action === "complete_journey") response = await handleJourneyComplete(request, env, session, input);
  else if (action === "delete_session") response = await handleJourneyDelete(request, env, session);
  else response = journeyJson(request, env, { ok: false, error: "Unknown action." }, 404);
  ctx.waitUntil(flushOutbox(env));
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS" && url.pathname === "/api/navigate") {
      if (!isJourneyOriginAllowed(request, env)) return new Response(null, { status: 403, headers: journeyCors(request, env) });
      return new Response(null, { status: 204, headers: journeyCors(request, env) });
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method === "POST" && url.pathname === "/api/navigate") {
      try { return await handleJourneyApi(request, env, ctx); }
      catch (error) { return journeyJson(request, env, { ok: false, error: "The participant service could not complete that request." }, 500); }
    }
    if (request.method === "POST" && (url.pathname === "/api/genesis" || url.pathname === "/api/before-day-one")) {
      try { return await handleApi(request, env, ctx); }
      catch (error) { return json({ ok: false, error: "The feedback service could not complete that request." }, 500); }
    }
    if (NAVIGATE_HTML && (request.method === "GET" || request.method === "HEAD") && (url.pathname === "/" || url.pathname === "/index.html")) {
      return new Response(request.method === "HEAD" ? null : NAVIGATE_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" } });
    }
    if (request.method === "GET" && url.pathname === "/api/genesis/health") return json({ ok: true, service: "Genesis Playtesting" });
    if (request.method === "GET" && url.pathname === "/api/before-day-one/health") return json({ ok: true, service: "Before Day One Playtesting" });
    if (request.method === "GET" && url.pathname === "/api/navigate/health") return journeyJson(request, env, { ok: true, service: "Navigate Design Studio", version: "2.0.0" });
    if (request.method === "GET" && url.pathname === "/before-day-one-playtest") {
      return Response.redirect(`${url.origin}/Before%20Day%20One%20Playtesting.html`, 302);
    }
    if (request.method === "GET" && url.pathname === "/before-day-one-game") {
      return Response.redirect(`${url.origin}/before-day-one-game.html`, 302);
    }
    if ((request.method === "GET" || request.method === "HEAD") && env.ASSETS?.fetch) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not Found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
};
