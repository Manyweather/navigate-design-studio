import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const experience = (name: string) =>
  readFile(join(process.cwd(), "public", "experiences", name), "utf8");

describe("adapted experience snapshots", () => {
  it("removes the retired external survey handoff", async () => {
    const html = await experience("before-day-one.html");

    expect(html).toContain('const FORMS_URL = "";');
    expect(html).toContain('gateTitle: "Welcome, Student Design Partner"');
    expect(html).not.toContain('gateTitle: "Welcome, playtester"');
    expect(html).not.toContain('briefingTitle: "How to playtest');
    expect(html).not.toContain("docs.google.com/forms");
  });

  it("disables legacy AI and Sheets network integrations", async () => {
    const html = await experience("week-one.html");

    expect(html).toContain("const AI_ENDPOINT='';");
    expect(html).toContain("function googleSheetsEndpoint(){ return ''; }");
    expect(html).toContain("Choose a starting look");
    expect(html).toContain("Adjust hair or headwear");
    expect(html).toContain('"label":"Hijab + business casual"');
    expect(html).not.toContain("Choose your person");
    expect(html).not.toContain("api.anthropic.com");
  });

  it.each(["before-day-one.html", "week-one.html"])(
    "adds same-origin messaging and ephemeral view-only storage to %s",
    async (name) => {
      const html = await experience(name);

      expect(html).toContain('id="navigate-design-studio-privacy-bootstrap"');
      expect(html).toContain('mode !== "view-only"');
      expect(html).toContain("parent.postMessage");
      expect(html).toContain("const targetOrigin = location.origin;");
      expect(html).not.toContain('parent.postMessage({ source: "navigate-experience", experienceId, type, payload }, "*")');
    },
  );
});
