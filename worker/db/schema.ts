import { index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const reviewSessions = sqliteTable("review_sessions", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  tokenHash: text("token_hash").notNull().unique(),
  participantId: text("reviewer_code").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  consentNoticeVersion: text("consent_notice_version"),
  consentedAt: text("consented_at"),
});

export const journeyEvents = sqliteTable("journey_events", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  runId: text("run_id"),
  eventType: text("event_type").notNull(),
  context: text("context").notNull(),
  payload: text("payload").notNull(),
  createdAt: text("created_at").notNull(),
}, table => ({
  bySessionAndCreated: index("idx_journey_events_session_created").on(table.sessionId, table.createdAt),
}));

export const journeyResponses = sqliteTable("journey_responses", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  promptId: text("prompt_id").notNull(),
  stage: text("stage").notNull(),
  responseStatus: text("response_status").notNull(),
  responseText: text("response_text").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => ({
  onePerPrompt: uniqueIndex("idx_journey_responses_session_prompt").on(table.sessionId, table.promptId),
  byStage: index("idx_journey_responses_stage").on(table.stage),
}));

export const journeyCompletions = sqliteTable("journey_completions", {
  sessionId: text("session_id").primaryKey(),
  buildVersion: text("build_version").notNull(),
  completedAt: text("completed_at").notNull(),
});
