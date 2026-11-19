import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import HelpCenter from "./HelpCenter";
import { WELCOME_DISMISSED_KEY } from "./WelcomeDialog";
import { closeHelp } from "@/lib/helpState";
import { t } from "@/i18n";

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  act(() => closeHelp());
  vi.restoreAllMocks();
});

describe("first-run welcome", () => {
  it("shows once, with the three explanation lines, and 'Empezar' remembers it", () => {
    const { unmount } = render(<HelpCenter enableWelcome />);
    const dialog = screen.getByRole("dialog", { name: t("help.welcome.title") });
    expect(dialog).toHaveAccessibleDescription(new RegExp(t("help.welcome.line1")));
    expect(screen.getByRole("button", { name: t("help.welcome.start") })).toHaveFocus();
    const checkbox = screen.getByRole("checkbox", { name: t("help.welcome.dontShowAgain") });
    expect(checkbox).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: t("help.welcome.start") }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(WELCOME_DISMISSED_KEY)).toBe("1");
    unmount();

    render(<HelpCenter enableWelcome />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not remember when the checkbox is cleared", () => {
    render(<HelpCenter enableWelcome />);
    fireEvent.click(screen.getByRole("checkbox", { name: t("help.welcome.dontShowAgain") }));
    fireEvent.click(screen.getByRole("button", { name: t("help.welcome.start") }));
    expect(window.localStorage.getItem(WELCOME_DISMISSED_KEY)).toBeNull();
  });

  it("is never shown when enableWelcome is false", () => {
    render(<HelpCenter enableWelcome={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("'Ver primeros pasos' closes the welcome and opens the help on the first tab", () => {
    render(<HelpCenter enableWelcome />);
    fireEvent.click(screen.getByRole("button", { name: t("help.welcome.seeGuide") }));
    expect(screen.queryByRole("dialog", { name: t("help.welcome.title") })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: t("help.dialog.title") })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: t("help.dialog.tabs.primeros-pasos") })).toHaveAttribute("aria-selected", "true");
    expect(window.localStorage.getItem(WELCOME_DISMISSED_KEY)).toBe("1");
  });

  it("closes with Escape", () => {
    render(<HelpCenter enableWelcome />);
    fireEvent.keyDown(screen.getByRole("button", { name: t("help.welcome.start") }), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("tolerates unavailable storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<HelpCenter enableWelcome />);
    expect(screen.getByRole("dialog", { name: t("help.welcome.title") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("help.welcome.start") }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
