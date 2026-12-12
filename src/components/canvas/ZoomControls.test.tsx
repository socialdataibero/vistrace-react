import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { formatPercent } from "@/i18n/format";
import ZoomControls from "./ZoomControls";

function setup(overrides: Partial<React.ComponentProps<typeof ZoomControls>> = {}) {
  const props = {
    zoom: 1,
    activeTool: "select" as const,
    onToolChange: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomTo: vi.fn(),
    onFitToScreen: vi.fn(),
    ...overrides,
  };
  const utils = render(<ZoomControls {...props} />);
  return { props, ...utils };
}

const menuButtonName = (zoom: number) => t("canvas.zoom.menuButton", { percent: formatPercent(zoom) });

describe("ZoomControls", () => {
  it("is a named group whose controls all have Spanish names", () => {
    setup();
    const group = screen.getByRole("group", { name: t("canvas.zoom.group") });
    for (const button of within(group).getAllByRole("button")) {
      expect(button).toHaveAccessibleName();
    }
    for (const name of [t("canvas.zoom.select"), t("canvas.zoom.hand"), t("canvas.zoom.zoomIn"), t("canvas.zoom.zoomOut"), t("canvas.zoom.fit")]) {
      expect(within(group).getByRole("button", { name })).toBeInTheDocument();
    }
    expect(within(group).getByRole("button", { name: menuButtonName(1) })).toHaveAttribute("aria-haspopup", "menu");
    expect(group.querySelector("[title]")).toBeNull();
  });

  it("toggles the tools through onToolChange and shows the hand pressed while Space is held", async () => {
    const user = userEvent.setup();
    const { props, rerender } = setup();
    const hand = screen.getByRole("button", { name: t("canvas.zoom.hand") });
    const select = screen.getByRole("button", { name: t("canvas.zoom.select") });
    expect(hand).toHaveAttribute("aria-pressed", "false");
    expect(select).toHaveAttribute("aria-pressed", "true");
    await user.click(hand);
    expect(props.onToolChange).toHaveBeenCalledWith("hand");

    rerender(<ZoomControls {...props} spacePressed />);
    expect(hand).toHaveAttribute("aria-pressed", "true");
    rerender(<ZoomControls {...props} activeTool="hand" />);
    expect(hand).toHaveAttribute("aria-pressed", "true");
    expect(select).toHaveAttribute("aria-pressed", "false");
  });

  it("hides the tool buttons when there is no tool handler (presentation)", () => {
    setup({ onToolChange: undefined });
    expect(screen.queryByRole("button", { name: t("canvas.zoom.hand") })).toBeNull();
  });

  it("calls the zoom handlers from the buttons", async () => {
    const user = userEvent.setup();
    const { props } = setup();
    await user.click(screen.getByRole("button", { name: t("canvas.zoom.zoomIn") }));
    await user.click(screen.getByRole("button", { name: t("canvas.zoom.zoomOut") }));
    await user.click(screen.getByRole("button", { name: t("canvas.zoom.fit") }));
    expect(props.onZoomIn).toHaveBeenCalledTimes(1);
    expect(props.onZoomOut).toHaveBeenCalledTimes(1);
    expect(props.onFitToScreen).toHaveBeenCalledTimes(1);
  });

  it("opens the zoom menu and runs its items", async () => {
    const user = userEvent.setup();
    const { props } = setup();
    const trigger = screen.getByRole("button", { name: menuButtonName(1) });
    await user.click(trigger);
    const menu = screen.getByRole("menu", { name: t("canvas.zoom.menuLabel") });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).not.toContain(t("common.actions.cancel"));
    expect(items[0]).toHaveFocus();

    await user.click(within(menu).getByRole("menuitem", { name: t("canvas.zoom.fit") }));
    expect(props.onFitToScreen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: t("canvas.zoom.zoomTo", { percent: formatPercent(2) }) }));
    expect(props.onZoomTo).toHaveBeenCalledWith(2);

    await user.click(trigger);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(props.onZoomOut).toHaveBeenCalledTimes(1);

    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("disables fitting when the page is empty", () => {
    setup({ canFit: false });
    expect(screen.getByRole("button", { name: t("canvas.zoom.fit") })).toBeDisabled();
  });

  it("announces the zoom level once it settles, not on every change", () => {
    vi.useFakeTimers();
    try {
      const { props, rerender } = setup();
      const status = screen.getByRole("status");
      expect(status).toBeEmptyDOMElement();
      rerender(<ZoomControls {...props} zoom={1.1} />);
      rerender(<ZoomControls {...props} zoom={1.2} />);
      act(() => vi.advanceTimersByTime(200));
      expect(status).toBeEmptyDOMElement();
      act(() => vi.advanceTimersByTime(1000));
      expect(status).toHaveTextContent(t("canvas.zoom.announce", { percent: formatPercent(1.2) }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("portals the zoom menu to <body> with fixed positioning, above floating panels", async () => {
    const user = userEvent.setup();
    setup();
    const group = screen.getByRole("group", { name: t("canvas.zoom.group") });
    await user.click(screen.getByRole("button", { name: menuButtonName(1) }));
    const menu = screen.getByRole("menu", { name: t("canvas.zoom.menuLabel") });
    expect(group).not.toContainElement(menu);
    expect(menu.parentElement).toBe(document.body);
    expect(menu.className).toMatch(/\bfixed\b/);
  });

  it("uses the compact variant below 1100px (same breakpoint as --vt-zoom-w: 10rem)", () => {
    setup();
    const fit = screen.getByRole("button", { name: t("canvas.zoom.fit") });
    expect(fit.className).toContain("max-[1100px]:hidden");
    expect(screen.getByRole("button", { name: t("canvas.zoom.zoomIn") }).className).toContain("max-[1100px]:h-6");
  });

  it("formats the shortcut hints for the platform", async () => {
    const user = userEvent.setup();
    const platform = vi.spyOn(navigator, "platform", "get");
    try {
      platform.mockReturnValue("MacIntel");
      const first = setup();
      await user.click(screen.getByRole("button", { name: menuButtonName(1) }));
      expect(screen.getByRole("menuitem", { name: new RegExp(t("canvas.zoom.fit")) })).toHaveTextContent("⇧1");
      first.unmount();

      platform.mockReturnValue("Win32");
      setup();
      await user.click(screen.getByRole("button", { name: menuButtonName(1) }));
      expect(screen.getByRole("menuitem", { name: new RegExp(t("canvas.zoom.fit")) })).toHaveTextContent(`${t("canvas.keys.shift")}+1`);
      expect(screen.getByRole("menuitem", { name: new RegExp(t("canvas.zoom.zoomTo", { percent: formatPercent(1) })) })).toHaveTextContent(`${t("canvas.keys.shift")}+0`);
    } finally {
      platform.mockRestore();
    }
  });

  it("turns compact at the same width as the stylesheet, in every class that depends on it", () => {
    const css = readFileSync(path.resolve(__dirname, "../../styles/canvas-chrome.css"), "utf8");
    const source = readFileSync(path.resolve(__dirname, "ZoomControls.tsx"), "utf8");
    // Both are an exclusive "width < N", so they agree at fractional widths (zoomed browser) as well.
    const cssLimit = Number(/@media \(width < (\d+)px\) \{\s*\.vt-app \{\s*--vt-zoom-w/.exec(css)?.[1]);
    const limits = [...source.matchAll(/max-\[(\d+(?:\.\d+)?)px\]:/g)].map((m) => Number(m[1]));
    expect(cssLimit).toBe(1100);
    expect(limits.length).toBeGreaterThanOrEqual(6);
    for (const limit of limits) expect(limit).toBe(cssLimit);
  });
});
