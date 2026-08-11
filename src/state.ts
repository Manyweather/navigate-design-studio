import { config } from "./config";
import type { ConsentMode, ExperienceId, JourneyState } from "./types";

const run = (experienceId: ExperienceId) => ({
  id: crypto.randomUUID(),
  experienceId,
  launched: false,
  completed: false,
});

export function createJourneyState(mode: ConsentMode): JourneyState {
  return {
    schemaVersion: 1,
    mode,
    currentStage: "workspace",
    runs: {
      "before-day-one": run("before-day-one"),
      "week-one": run("week-one"),
    },
    responses: {},
    pendingRequests: [],
  };
}

export function loadJourneyState(): JourneyState | null {
  try {
    const raw = localStorage.getItem(config.storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as JourneyState;
    if (parsed.schemaVersion !== 1 || parsed.mode !== "contributor" || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function persistJourneyState(state: JourneyState): void {
  if (state.mode !== "contributor") return;
  localStorage.setItem(config.storageKey, JSON.stringify(state));
}

export function clearJourneyState(): void {
  localStorage.removeItem(config.storageKey);
}
