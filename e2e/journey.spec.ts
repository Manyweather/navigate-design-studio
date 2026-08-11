import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("welcome and view-only workspace are responsive and accessible", async ({ page }) => {
  await page.goto("");
  await expect(page.getByRole("heading", { name: /help shape how future learners/i })).toBeVisible();
  await page.getByRole("button", { name: /preview the workspace without data/i }).click();
  await expect(page.getByRole("heading", { name: /focused walkthrough/i })).toBeVisible();
  await expect(page.locator("body")).not.toHaveCSS("overflow-x", "scroll");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact || ""))).toEqual([]);
});

test("keyboard focus reaches the guided journey and both launch controls", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: /preview the workspace without data/i }).click();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toBeVisible();
  await expect(page.getByRole("button", { name: /open before day one/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /open week one/i })).toBeVisible();
});

test("view-only experience storage is ephemeral and embedded requests are blocked", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: /preview the workspace without data/i }).click();
  await page.getByRole("button", { name: /open week one/i }).click();
  await expect(page.locator('iframe[title="Navigate: Week One"]')).toBeVisible();

  const iframe = await page.locator('iframe[title="Navigate: Week One"]').elementHandle();
  const frame = await iframe?.contentFrame();
  expect(frame).not.toBeNull();
  if (!frame) throw new Error("Week One iframe was not available.");
  await frame.evaluate(() => localStorage.setItem("navigate:privacy-probe", "temporary"));
  await expect.poll(() => page.evaluate(() => localStorage.getItem("navigate:privacy-probe"))).toBeNull();
  await expect.poll(() => frame.evaluate(() => localStorage.getItem("navigate:privacy-probe"))).toBe("temporary");

  const requestResult = await frame.evaluate(async () => {
    try {
      await fetch("https://example.com/should-not-run");
      return "sent";
    } catch (error) {
      return error instanceof TypeError ? error.message : "blocked";
    }
  });
  expect(requestResult).toMatch(/disabled inside embedded Navigate experiences/i);
});
