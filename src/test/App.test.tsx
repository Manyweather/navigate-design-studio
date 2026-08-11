import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { config } from "../config";

function response(data: Record<string, unknown>, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } }));
}

describe("participant journey", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      const input = JSON.parse(String(init?.body || "{}"));
      if (input.action === "validate_access") return response({ ok: true });
      if (input.action === "access") return response({ ok: true, clientId: input.clientId, participantId: "NDS-ABCDE", token: "token-123" });
      return response({ ok: true });
    }));
  });

  it("requires explicit opt-in before contributor mode", async () => {
    const user = userEvent.setup();
    render(<App />);
    const begin = screen.getByRole("button", { name: /begin as a student design partner/i });
    expect(begin).toBeDisabled();
    await user.type(screen.getByLabelText(/workshop access code/i), "workshop");
    expect(begin).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    expect(begin).toBeEnabled();
    await user.click(begin);
    expect(await screen.findByRole("heading", { name: /focused walkthrough/i })).toBeVisible();
    expect(screen.getByRole("button", { name: /start guided walkthrough/i })).toBeVisible();
    expect(JSON.parse(localStorage.getItem(config.storageKey) || "{}").participantId).toBe("NDS-ABCDE");
  });

  it("enters view-only mode without persisted state or write actions", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    await user.type(screen.getByLabelText(/workshop access code/i), "workshop");
    await user.click(screen.getByRole("button", { name: /continue in view-only mode/i }));
    expect(await screen.findByText(/view-only mode is active/i)).toBeVisible();
    expect(screen.getByAltText("Navigate: Before Day One")).toBeVisible();
    expect(container.querySelector(".week-one-title")).toHaveTextContent(/NavigateWeek One/i);
    expect(localStorage.getItem(config.storageKey)).toBeNull();
    const actions = (fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => JSON.parse(String(call[1]?.body || "{}")).action);
    expect(actions).toEqual(["validate_access"]);
  });

  it("keeps both experiences independently launchable", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText(/workshop access code/i), "workshop");
    await user.click(screen.getByRole("button", { name: /continue in view-only mode/i }));
    await user.click(await screen.findByRole("button", { name: /open week one/i }));
    expect(await screen.findByTitle("Navigate: Week One")).toHaveAttribute("src", expect.stringContaining("experiences/week-one.html"));
  });

  it("shows optional prompts and allows the journey to finish without answers", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText(/workshop access code/i), "workshop");
    await user.click(screen.getByRole("button", { name: /continue in view-only mode/i }));
    await user.click(await screen.findByRole("button", { name: /preview design studio/i }));
    expect(screen.getByRole("heading", { name: /choose one priority for what navigate becomes next/i })).toBeVisible();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /finish design studio/i }));
    expect(await screen.findByRole("heading", { name: /thank you for exploring navigate/i })).toBeVisible();
  });

  it("resets only after confirmation", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText(/workshop access code/i), "workshop");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /begin as a student design partner/i }));
    await user.click(await screen.findByRole("button", { name: /open workspace settings/i }));
    await user.click(screen.getByRole("button", { name: /^reset this device$/i }));
    expect(screen.getByText(/reset this device now/i)).toBeVisible();
    expect(localStorage.getItem(config.storageKey)).not.toBeNull();
    await user.click(screen.getByRole("button", { name: /yes, reset/i }));
    await waitFor(() => expect(screen.getByRole("heading", { name: /help shape/i })).toBeVisible());
    expect(localStorage.getItem(config.storageKey)).toBeNull();
  });
});
