import { describe, expect, it } from "vitest";
import { clearJourneyState, createJourneyState, loadJourneyState, persistJourneyState } from "../state";
import { config, isPlaceholderApi } from "../config";

describe("journey state", () => {
  it("persists contributor state and restores it", () => {
    const state = createJourneyState("contributor");
    state.token = "resume-token";
    state.participantId = "NDS-TEST";
    persistJourneyState(state);
    expect(loadJourneyState()?.participantId).toBe("NDS-TEST");
  });

  it("never persists view-only state", () => {
    persistJourneyState(createJourneyState("view-only"));
    expect(localStorage.getItem(config.storageKey)).toBeNull();
  });

  it("clears only the Navigate namespaced state", () => {
    localStorage.setItem("unrelated", "keep");
    localStorage.setItem(config.storageKey, "discard");
    clearJourneyState();
    expect(localStorage.getItem(config.storageKey)).toBeNull();
    expect(localStorage.getItem("unrelated")).toBe("keep");
  });

  it("detects missing and unmistakable placeholder API URLs", () => {
    expect(isPlaceholderApi("")).toBe(true);
    expect(isPlaceholderApi("https://your-worker.example.workers.dev/api/navigate")).toBe(true);
    expect(isPlaceholderApi("https://navigate-api.workers.dev/api/navigate")).toBe(false);
  });
});
