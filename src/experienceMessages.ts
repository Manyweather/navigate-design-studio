import type { ExperienceId, ExperienceMessage } from "./types";

const messageTypes = new Set(["ready", "phase", "interaction", "resource", "complete"]);
const experienceIds = new Set<ExperienceId>(["before-day-one", "week-one"]);

export function parseExperienceMessage(
  event: MessageEvent,
  iframeWindow: Window | null,
  expectedOrigin: string,
): ExperienceMessage | null {
  if (event.origin !== expectedOrigin || event.source !== iframeWindow) return null;
  if (!event.data || typeof event.data !== "object") return null;
  const data = event.data as Partial<ExperienceMessage>;
  if (data.source !== "navigate-experience") return null;
  if (!data.type || !messageTypes.has(data.type)) return null;
  if (!data.experienceId || !experienceIds.has(data.experienceId)) return null;
  if (data.payload && JSON.stringify(data.payload).length > 4000) return null;
  return data as ExperienceMessage;
}
