import { describe, expect, it } from "vitest";
import { parseExperienceMessage } from "../experienceMessages";

describe("experience message validation", () => {
  const iframeWindow = window;
  const validData = { source: "navigate-experience", experienceId: "before-day-one", type: "phase", payload: { phase: "Arrival" } };

  it("accepts an expected same-origin iframe message", () => {
    const event = new MessageEvent("message", { data: validData, origin: "https://studio.test", source: iframeWindow });
    expect(parseExperienceMessage(event, iframeWindow, "https://studio.test")?.type).toBe("phase");
  });

  it("rejects incorrect origins and sources", () => {
    const badOrigin = new MessageEvent("message", { data: validData, origin: "https://attacker.test", source: iframeWindow });
    const badSource = new MessageEvent("message", { data: validData, origin: "https://studio.test", source: null });
    expect(parseExperienceMessage(badOrigin, iframeWindow, "https://studio.test")).toBeNull();
    expect(parseExperienceMessage(badSource, iframeWindow, "https://studio.test")).toBeNull();
  });

  it("rejects unknown event types and oversized payloads", () => {
    const unknown = new MessageEvent("message", { data: { ...validData, type: "secret" }, origin: "https://studio.test", source: iframeWindow });
    const huge = new MessageEvent("message", { data: { ...validData, payload: { value: "x".repeat(5000) } }, origin: "https://studio.test", source: iframeWindow });
    expect(parseExperienceMessage(unknown, iframeWindow, "https://studio.test")).toBeNull();
    expect(parseExperienceMessage(huge, iframeWindow, "https://studio.test")).toBeNull();
  });
});
