import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AIPanel from "./AIPanel";
import { apiFetch } from "@/lib/session";
import { t } from "@/i18n";

vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  apiFetch: vi.fn(),
}));

beforeEach(() => vi.mocked(apiFetch).mockReset());
afterEach(() => vi.restoreAllMocks());

function send(text: string) {
  fireEvent.change(screen.getByLabelText(t("ai.panel.inputLabel")), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: t("ai.panel.send") }));
}

describe("AIPanel", () => {
  it("is a named region with a heading, a named close button and a polite message log", () => {
    render(<AIPanel onApplyPlan={vi.fn()} />);
    const region = screen.getByRole("region", { name: t("ai.panel.title") });
    expect(region).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: t("ai.panel.title") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("ai.panel.close") })).toBeInTheDocument();
    expect(screen.getByRole("log", { name: t("ai.panel.messagesLabel") })).toHaveAttribute("aria-live", "polite");
  });

  it("explains that the assistant is unavailable instead of showing the raw server error", async () => {
    vi.mocked(apiFetch).mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 500, message: "ANTHROPIC_API_KEY environment variable is not set", error: "Internal Server Error" }), { status: 500 }),
    );
    render(<AIPanel onApplyPlan={vi.fn()} />);
    send("Hola");
    await waitFor(() => expect(screen.getByText(t("ai.panel.unavailable"))).toBeInTheDocument());
    expect(screen.queryByText(/Internal Server Error/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Error:/)).not.toBeInTheDocument();
  });
});
