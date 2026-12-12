import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { TOOLBAR_NODE_GROUPS } from "@/lib/nodeConfig";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import Toolbar from "./Toolbar";

function mockFocusVisible(value: boolean) {
  const original = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? value : original.call(this, selector);
  });
}

function renderToolbar() {
  const onAddNode = vi.fn(() => "node-id");
  render(<Toolbar onAddNode={onAddNode} />);
  return { onAddNode, toolbar: screen.getByRole("toolbar", { name: t("toolbar.label") }) };
}

describe("Toolbar", () => {
  it("is a horizontal toolbar with named groups and no workspace group", () => {
    const { toolbar } = renderToolbar();
    expect(toolbar).toHaveAttribute("aria-orientation", "horizontal");
    const groups = within(toolbar).getAllByRole("group");
    const names = groups.map((group) => group.getAttribute("aria-labelledby")).map((id) => document.getElementById(id!)?.textContent);
    expect(names).toEqual([...TOOLBAR_NODE_GROUPS.map((group) => group.label), t("nodeTypes.groups.assist")]);
    expect(toolbar.textContent ?? "").not.toMatch(/workspace|assist/i);
    expect(screen.queryByRole("button", { name: /panel de datos|data source/i })).toBeNull();
  });

  it("names every button and uses no title attributes", () => {
    const { toolbar } = renderToolbar();
    const buttons = within(toolbar).getAllByRole("button");
    expect(buttons).toHaveLength(TOOLBAR_NODE_GROUPS.flatMap((group) => group.items).length + 2);
    for (const button of buttons) {
      expect(button).toHaveAccessibleName();
      expect(button).toHaveAttribute("type", "button");
    }
    expect(toolbar.querySelector("[title]")).toBeNull();
    expect(screen.getByRole("button", { name: t("nodeTypes.types.from.label") })).toHaveAttribute("aria-keyshortcuts", "F");
  });

  it("has a single tab stop and moves with the arrow keys, Home and End", async () => {
    const user = userEvent.setup();
    const { toolbar } = renderToolbar();
    const buttons = within(toolbar).getAllByRole("button");
    expect(buttons.filter((button) => button.tabIndex === 0)).toHaveLength(1);

    await user.tab();
    expect(buttons[0]).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(buttons[1]).toHaveFocus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(buttons[buttons.length - 1]).toHaveFocus();
    await user.keyboard("{Home}");
    expect(buttons[0]).toHaveFocus();
    await user.keyboard("{End}");
    expect(buttons[buttons.length - 1]).toHaveFocus();
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([buttons[buttons.length - 1]]);

    await user.tab();
    expect(toolbar).not.toContainElement(document.activeElement as HTMLElement);
  });

  it("adds a step when a step button is pressed", async () => {
    const user = userEvent.setup();
    const { onAddNode } = renderToolbar();
    await user.click(screen.getByRole("button", { name: t("nodeTypes.types.chart.label") }));
    expect(onAddNode).toHaveBeenCalledWith("chart", undefined, undefined);
  });

  it("offers «Crear gráfica desde código» right after «JavaScript (avanzado)» in «Avanzado»", async () => {
    const user = userEvent.setup();
    const { onAddNode, toolbar } = renderToolbar();
    const groupLabelled = (label: string) =>
      within(toolbar)
        .getAllByRole("group")
        .find((group) => document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent === label)!;
    const names = (group: HTMLElement) => within(group).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(names(groupLabelled(t("nodeTypes.groups.explore")))).toEqual([
      t("nodeTypes.types.table.label"),
      t("nodeTypes.types.chart.label"),
    ]);
    expect(names(groupLabelled(t("nodeTypes.groups.advanced")))).toEqual([
      t("nodeTypes.types.sql.label"),
      t("nodeTypes.types.javascript.label"),
      "Crear gráfica desde código",
    ]);
    const codeButton = screen.getByRole("button", { name: "Crear gráfica desde código" });
    expect(codeButton).toHaveAttribute("data-toolbar-key", "chart-code");
    expect(codeButton).not.toHaveAttribute("aria-keyshortcuts");
    await user.click(codeButton);
    expect(onAddNode).toHaveBeenCalledTimes(1);
    expect(onAddNode).toHaveBeenCalledWith("chart", undefined, CODE_CHART_CONFIG);
  });

  it("keeps a single tab stop that follows the arrows through the code chart button", async () => {
    const user = userEvent.setup();
    const { toolbar } = renderToolbar();
    const buttons = within(toolbar).getAllByRole("button");
    const javascript = screen.getByRole("button", { name: t("nodeTypes.types.javascript.label") });
    const code = screen.getByRole("button", { name: "Crear gráfica desde código" });
    expect(buttons.indexOf(code)).toBe(buttons.indexOf(javascript) + 1);
    act(() => javascript.focus());
    await user.keyboard("{ArrowRight}");
    expect(code).toHaveFocus();
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([code]);
    await user.keyboard("{ArrowRight}");
    expect(buttons[buttons.indexOf(code) + 1]).toHaveFocus();
  });

  it("reflects the style panel and AI assistant state with aria-pressed", async () => {
    const user = userEvent.setup();
    renderToolbar();
    const style = screen.getByRole("button", { name: t("toolbar.stylePanel") });
    const ai = screen.getByRole("button", { name: t("toolbar.aiAssistant") });
    expect(style).toHaveAttribute("aria-pressed", "false");
    expect(ai).toHaveAttribute("aria-pressed", "false");
    await user.click(style);
    expect(style).toHaveAttribute("aria-pressed", "true");
    await user.click(style);
    expect(style).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the tooltip with the shortcut on keyboard focus", () => {
    mockFocusVisible(true);
    renderToolbar();
    const button = screen.getByRole("button", { name: t("nodeTypes.types.from.label") });
    act(() => button.focus());
    const bubble = document.querySelector(".vt-tooltip");
    expect(bubble).toHaveTextContent(t("nodeTypes.types.from.label"));
    expect(bubble?.querySelector("kbd")).toHaveTextContent("F");
    fireEvent.blur(button);
  });

  it("marks every button with its toolbar key", () => {
    const { toolbar } = renderToolbar();
    const buttons = within(toolbar).getAllByRole("button");
    for (const button of buttons) expect(button).toHaveAttribute("data-toolbar-key");
    expect(toolbar.querySelector('[data-toolbar-key="ai-assistant"]')).toBe(
      screen.getByRole("button", { name: t("toolbar.aiAssistant") }),
    );
    expect(toolbar.querySelector('[data-toolbar-key="chart"]')).toBe(
      screen.getByRole("button", { name: t("nodeTypes.types.chart.label") }),
    );
  });

  it("without the ai prop toggles the assistant through the store", async () => {
    const user = userEvent.setup();
    renderToolbar();
    const ai = screen.getByRole("button", { name: t("toolbar.aiAssistant") });
    expect(ai).toHaveAttribute("aria-pressed", "false");
    await user.click(ai);
    expect(ai).toHaveAttribute("aria-pressed", "true");
    expect(ai).not.toHaveAttribute("aria-describedby");
    expect(ai.querySelector(".vt-ai-dot")).toBeNull();
    await user.click(ai);
    expect(ai).toHaveAttribute("aria-pressed", "false");
  });

  it("with the ai prop shows an unseen answer as a dot and a description, keeping the name", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(<Toolbar onAddNode={vi.fn(() => "node-id")} ai={{ pressed: false, status: "unread", onToggle }} />);
    const ai = screen.getByRole("button", { name: t("toolbar.aiAssistant") });
    expect(ai).toHaveAccessibleName(t("toolbar.aiAssistant"));
    expect(ai).toHaveAttribute("aria-pressed", "false");
    expect(ai).toHaveAccessibleDescription(t("toolbar.aiAssistantUnread"));
    const dot = ai.querySelector(".vt-ai-dot");
    expect(dot).not.toBeNull();
    expect(dot?.closest('[aria-hidden="true"]')).not.toBeNull();
    await user.click(ai);
    expect(onToggle).toHaveBeenCalledTimes(1);
    // pressed comes from the prop, not from the store
    expect(ai).toHaveAttribute("aria-pressed", "false");
  });

  it("describes a request in flight", () => {
    render(<Toolbar onAddNode={vi.fn(() => "node-id")} ai={{ pressed: false, status: "working", onToggle: vi.fn() }} />);
    const ai = screen.getByRole("button", { name: t("toolbar.aiAssistant") });
    expect(ai).toHaveAccessibleDescription(t("toolbar.aiAssistantWorking"));
    expect(ai.querySelector(".vt-ai-dot")).not.toBeNull();
  });

  it("describes a proposal that waits for permission", () => {
    render(<Toolbar onAddNode={vi.fn(() => "node-id")} ai={{ pressed: false, status: "waiting", onToggle: vi.fn() }} />);
    const ai = screen.getByRole("button", { name: t("toolbar.aiAssistant") });
    expect(ai).toHaveAccessibleDescription(t("toolbar.aiAssistantWaiting"));
    expect(ai.querySelector(".vt-ai-dot")).not.toBeNull();
  });

  it("keeps the dot visible in forced-colors mode (Windows High Contrast)", () => {
    // Forced colours repaint backgrounds with Canvas and drop box-shadow: the dot must opt out with system colours.
    const css = readFileSync(path.resolve(__dirname, "../../styles/canvas-chrome.css"), "utf8");
    const forced = css.match(/@media\s*\(forced-colors:\s*active\)\s*\{\s*\.vt-ai-dot\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(forced).toMatch(/forced-color-adjust:\s*none/);
    expect(forced).toMatch(/background:\s*CanvasText/);
    expect(forced).toMatch(/box-shadow:\s*0 0 0 2px Canvas\b/);
  });

  it("with an idle assistant shows no dot and no description, and reflects pressed", () => {
    render(<Toolbar onAddNode={vi.fn(() => "node-id")} ai={{ pressed: true, status: "idle", onToggle: vi.fn() }} />);
    const ai = screen.getByRole("button", { name: t("toolbar.aiAssistant") });
    expect(ai).toHaveAttribute("aria-pressed", "true");
    expect(ai).not.toHaveAttribute("aria-describedby");
    expect(ai.querySelector(".vt-ai-dot")).toBeNull();
  });

  it("lets the pointer through the transparent strips: only the visible panel is interactive", () => {
    const { toolbar } = renderToolbar();
    expect(toolbar.className).toContain("w-full");
    expect(toolbar.className).not.toMatch(/calc\(/);
    expect(toolbar.style.pointerEvents).toBe("none");
    const panel = toolbar.querySelector<HTMLElement>(".panel");
    expect(panel?.style.pointerEvents).toBe("auto");
  });

  describe("sideways scroll cue", () => {
    afterEach(() => vi.restoreAllMocks());

    function mockSizes(clientWidth: number, scrollWidth: number) {
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
      vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
    }

    it("marks the hidden side and moves the mark as the bar scrolls to the end", () => {
      mockSizes(400, 900);
      const { toolbar } = renderToolbar();
      expect(toolbar).toHaveAttribute("data-more-end");
      expect(toolbar).not.toHaveAttribute("data-more-start");
      toolbar.scrollLeft = 200;
      fireEvent.scroll(toolbar);
      expect(toolbar).toHaveAttribute("data-more-start");
      expect(toolbar).toHaveAttribute("data-more-end");
      toolbar.scrollLeft = 500;
      fireEvent.scroll(toolbar);
      expect(toolbar).toHaveAttribute("data-more-start");
      expect(toolbar).not.toHaveAttribute("data-more-end");
    });

    it("passes the hidden pixels of each side so the fade is never wider than what is hidden", () => {
      mockSizes(400, 900);
      const { toolbar } = renderToolbar();
      toolbar.scrollLeft = 460;
      fireEvent.scroll(toolbar);
      expect(toolbar.style.getPropertyValue("--toolbar-hidden-start")).toBe("460px");
      expect(toolbar.style.getPropertyValue("--toolbar-hidden-end")).toBe("40px");
      const css = readFileSync(path.resolve(__dirname, "../../styles/canvas-chrome.css"), "utf8");
      expect(css).toContain("--toolbar-fade-end: min(var(--toolbar-hidden-end, 0px), var(--toolbar-fade))");
      expect(css).toContain("--toolbar-fade-start: min(var(--toolbar-hidden-start, 0px), var(--toolbar-fade))");
      expect(css).toMatch(/\[data-more-end\] \{[^}]*calc\(100% - var\(--toolbar-fade-end\)\)/);
    });

    it("shows no fade when a side hides 24 px or less (a 1024 px window with the side panel open)", () => {
      mockSizes(800, 820);
      const { toolbar } = renderToolbar();
      expect(toolbar).not.toHaveAttribute("data-more-end");
      expect(toolbar.style.getPropertyValue("--toolbar-hidden-end")).toBe("0px");
      toolbar.scrollLeft = 20;
      fireEvent.scroll(toolbar);
      expect(toolbar).not.toHaveAttribute("data-more-start");
      expect(toolbar).not.toHaveAttribute("data-more-end");
    });

    it("fades a side from 25 hidden pixels on", () => {
      mockSizes(800, 825);
      const { toolbar } = renderToolbar();
      expect(toolbar).toHaveAttribute("data-more-end");
      expect(toolbar.style.getPropertyValue("--toolbar-hidden-end")).toBe("25px");
    });

    it("shows no mark when everything fits", () => {
      mockSizes(900, 900);
      const { toolbar } = renderToolbar();
      expect(toolbar).not.toHaveAttribute("data-more-start");
      expect(toolbar).not.toHaveAttribute("data-more-end");
    });

    describe("keeps the focused button out of the faded edge", () => {
      const original = HTMLElement.prototype.scrollIntoView;
      let calls: Array<{ element: HTMLElement; options: unknown }> = [];
      beforeEach(() => {
        calls = [];
        HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, options?: unknown) {
          calls.push({ element: this, options });
        } as HTMLElement["scrollIntoView"];
      });
      afterEach(() => {
        HTMLElement.prototype.scrollIntoView = original;
      });

      it("scrolls the button the arrows reach into view, nearest edge only", async () => {
        const user = userEvent.setup();
        const { toolbar } = renderToolbar();
        const buttons = within(toolbar).getAllByRole("button");
        act(() => buttons[0].focus());
        calls = [];
        await user.keyboard("{ArrowRight}");
        expect(buttons[1]).toHaveFocus();
        expect(calls).toContainEqual({ element: buttons[1], options: { inline: "nearest", block: "nearest" } });
        await user.keyboard("{End}");
        expect(calls.at(-1)).toEqual({ element: buttons.at(-1), options: { inline: "nearest", block: "nearest" } });
      });

      it("does the same when Tab brings the focus into the bar", () => {
        mockFocusVisible(true);
        const { toolbar } = renderToolbar();
        const first = within(toolbar).getAllByRole("button")[0];
        act(() => first.focus());
        expect(calls).toEqual([{ element: first, options: { inline: "nearest", block: "nearest" } }]);
      });

      it("does not move the bar when a click focuses a button", () => {
        mockFocusVisible(false);
        const { toolbar } = renderToolbar();
        act(() => within(toolbar).getAllByRole("button")[0].focus());
        expect(calls).toEqual([]);
      });
    });

    it("fades the marked edges from the app chrome stylesheet, already imported by the style index", () => {
      // An existing sheet on purpose: Turbopack (next dev) does not pick up a newly @imported CSS file until .next is cleared.
      const css = readFileSync(path.resolve(__dirname, "../../styles/canvas-chrome.css"), "utf8");
      expect(css).toMatch(/\.toolbar-scroll\[data-more-end\][^{]*\{[^}]*mask-image/);
      expect(css).toMatch(/\.toolbar-scroll\[data-more-start\][^{]*\{[^}]*mask-image/);
      expect(css).toContain("scroll-padding-inline: var(--toolbar-fade)");
      const index = readFileSync(path.resolve(__dirname, "../../styles/index.css"), "utf8");
      expect(index).toContain('@import "./canvas-chrome.css"');
      expect(index).not.toContain("toolbar-scroll.css");
    });
  });
});
