import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import SaveStatusIndicator, { ConnectionNotice } from "./SaveStatusIndicator";

describe("SaveStatusIndicator", () => {
  it("shows a mode, not a result, with the description on demand", () => {
    const { rerender } = render(<SaveStatusIndicator status="idle" />);
    const label = screen.getByText(t("shell.saveStatus.saved"));
    expect(label).toHaveAccessibleDescription(t("shell.saveStatus.description"));
    rerender(<SaveStatusIndicator status="pending" />);
    expect(screen.getByText(t("shell.saveStatus.pending"))).toBeInTheDocument();
  });

  it("is never a live region, so nothing it shows is announced twice", () => {
    const { container, rerender } = render(<SaveStatusIndicator status="idle" />);
    for (const status of ["pending", "offline", "idle"] as const) {
      rerender(<SaveStatusIndicator status={status} />);
      expect(screen.queryByRole("status")).toBeNull();
      expect(container.querySelector("[aria-live]")).toBeNull();
    }
    rerender(<SaveStatusIndicator status="offline" />);
    expect(screen.getByText(t("shell.saveStatus.offline"), { selector: "[data-save-status]" })).toBeInTheDocument();
  });
});

describe("ConnectionNotice", () => {
  it("stays empty through the routine pending/idle cycle", () => {
    const { rerender } = render(<ConnectionNotice status="idle" />);
    const live = screen.getByRole("status");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();
    rerender(<ConnectionNotice status="pending" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("shows a visible banner while offline and announces the return once", () => {
    const { rerender } = render(<ConnectionNotice status="offline" />);
    const live = screen.getByRole("status");
    expect(live).toHaveTextContent(t("shell.saveStatus.offline"));
    expect(live).toHaveAttribute("data-offline", "true");
    expect(live.querySelector(".sr-only")).toBeNull();
    rerender(<ConnectionNotice status="pending" reconnected />);
    expect(screen.getByRole("status")).toBe(live);
    expect(live).toHaveTextContent(t("shell.saveStatus.reconnected"));
    expect(live).not.toHaveAttribute("data-offline");
    expect(live.querySelector(".sr-only")).toHaveTextContent(t("shell.saveStatus.reconnected"));
    rerender(<ConnectionNotice status="idle" reconnected />);
    expect(live).toHaveTextContent(t("shell.saveStatus.reconnected"));
  });
});
