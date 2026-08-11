import { describe, expect, it, vi } from "vitest";
import worker from "../src/index.js";

const context = () => ({ waitUntil: vi.fn() });

function memoryDb(session = null) {
  const statements = [];
  const DB = {
    statements,
    prepare: vi.fn((sql) => {
      const statement = {
        sql,
        args: [],
        bind(...args) { this.args = args; statements.push(this); return this; },
        async first() {
          if (sql.includes("FROM review_sessions WHERE token_hash")) return session;
          if (sql.includes("FROM experience_runs WHERE id")) return null;
          return null;
        },
        async run() { return { success: true }; },
        async all() { return { results: [] }; },
      };
      return statement;
    }),
    batch: vi.fn(async () => []),
  };
  return DB;
}

describe("Navigate journey Worker", () => {
  it("validates an access code without writing to D1", async () => {
    const DB = { prepare: vi.fn(() => { throw new Error("validate_access must not touch D1"); }) };
    const request = new Request("https://api.test/api/navigate", {
      method: "POST",
      headers: { origin: "https://student.test", "content-type": "text/plain" },
      body: JSON.stringify({ action: "validate_access", accessCode: "correct" }),
    });
    const response = await worker.fetch(request, { DB, NAVIGATE_WORKSHOP_ACCESS_CODE: "correct", ALLOWED_ORIGINS: "https://student.test" }, context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(DB.prepare).not.toHaveBeenCalled();
  });

  it("rejects an unconfigured browser origin", async () => {
    const request = new Request("https://api.test/api/navigate", {
      method: "POST",
      headers: { origin: "https://attacker.test", "content-type": "text/plain" },
      body: JSON.stringify({ action: "validate_access", accessCode: "correct" }),
    });
    const response = await worker.fetch(request, { DB: {}, GENESIS_ACCESS_CODE: "correct", ALLOWED_ORIGINS: "https://student.test" }, context());
    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("requires explicit consent before creating a participant session", async () => {
    const DB = { prepare: vi.fn(() => { throw new Error("no write expected"); }) };
    const request = new Request("https://api.test/api/navigate", {
      method: "POST",
      headers: { origin: "https://student.test", "content-type": "text/plain" },
      body: JSON.stringify({ action: "access", accessCode: "correct", clientId: crypto.randomUUID(), noticeVersion: "2026-08-03", consentGiven: false }),
    });
    const response = await worker.fetch(request, { DB, GENESIS_ACCESS_CODE: "correct", ALLOWED_ORIGINS: "https://student.test" }, context());
    expect(response.status).toBe(400);
    expect(DB.prepare).not.toHaveBeenCalled();
  });

  it("upserts an allowlisted optional reflection for the owning session", async () => {
    const DB = memoryDb({ id: "session-123", reviewer_code: "NDS-ABCDE", consent_notice_version: "2026-08-03" });
    const request = new Request("https://api.test/api/navigate", {
      method: "POST",
      headers: { origin: "https://student.test", "content-type": "text/plain" },
      body: JSON.stringify({
        action: "save_reflection",
        token: "resume-token",
        response: { promptId: "innovation-next", stage: "innovation", status: "answered", value: "A clerkship transition module.", updatedAt: "2026-08-03T12:00:00.000Z" },
      }),
    });
    const response = await worker.fetch(request, { DB, ALLOWED_ORIGINS: "https://student.test" }, context());
    expect(response.status).toBe(200);
    expect(DB.statements.some((statement) => statement.sql.includes("INSERT INTO journey_responses"))).toBe(true);
    expect(DB.statements.some((statement) => statement.sql.includes("INSERT INTO sheet_outbox"))).toBe(true);
  });

  it("rejects reflection prompt identifiers outside the server allowlist", async () => {
    const DB = memoryDb({ id: "session-123", reviewer_code: "NDS-ABCDE", consent_notice_version: "2026-08-03" });
    const request = new Request("https://api.test/api/navigate", {
      method: "POST",
      headers: { origin: "https://student.test", "content-type": "text/plain" },
      body: JSON.stringify({ action: "save_reflection", token: "resume-token", response: { promptId: "invented", stage: "innovation", status: "answered", value: "No" } }),
    });
    const response = await worker.fetch(request, { DB, ALLOWED_ORIGINS: "https://student.test" }, context());
    expect(response.status).toBe(400);
    expect(DB.statements.some((statement) => statement.sql.includes("INSERT INTO journey_responses"))).toBe(false);
  });
});
