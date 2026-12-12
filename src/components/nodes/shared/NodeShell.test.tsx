import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import axe from "axe-core";
import NodeShell from "./NodeShell";

vi.mock("@/stores/dagStore", () => ({
  useDagStore: (sel: (s: unknown) => unknown) => sel({ nodes: {}, getUpstreamNodeIds: () => [] }),
}));

function renderShell(props: Partial<React.ComponentProps<typeof NodeShell>> = {}) {
  return render(
    <NodeShell
      nodeType="from"
      nodeId="abcdef123"
      nodeName="juegos"
      status="idle"
      isSelected={false}
      onDragStart={vi.fn()}
      onPortDragStart={vi.fn()}
      onDelete={vi.fn()}
      onAddDownstream={vi.fn()}
      onToggleCollapse={vi.fn()}
      {...props}
    >
      <div>cuerpo</div>
    </NodeShell>
  );
}

describe("NodeShell selected state", () => {
  it("a selected step says so in its description, and its name stays the same", () => {
    const { container, rerender } = renderShell();
    const root = () => container.querySelector<HTMLElement>("[data-node-id]")!;
    const name = root().getAttribute("aria-label");
    expect(root()).not.toHaveAccessibleDescription(t("nodes.shell.selected"));
    rerender(
      <NodeShell
        nodeType="from"
        nodeId="abcdef123"
        nodeName="juegos"
        status="idle"
        isSelected
        onDragStart={vi.fn()}
        onPortDragStart={vi.fn()}
        onDelete={vi.fn()}
        onAddDownstream={vi.fn()}
        onToggleCollapse={vi.fn()}
      >
        <div>cuerpo</div>
      </NodeShell>
    );
    expect(root()).toHaveAccessibleDescription(t("nodes.shell.selected"));
    expect(root().getAttribute("aria-label")).toBe(name);
  });
});

describe("NodeShell header", () => {
  it("names every header button and uses no title attribute on them", () => {
    const { container } = renderShell();
    for (const name of [
      t("nodes.shell.addNext", { name: "juegos" }),
      t("nodes.shell.collapse", { name: "juegos" }),
      t("nodes.shell.actions", { name: "juegos" }),
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    container.querySelectorAll("button").forEach((button) => {
      expect(button).not.toHaveAttribute("title");
      expect(button.getAttribute("aria-label")).toBeTruthy();
    });
  });

  it("opens the add menu without a Cancelar item, and Escape closes it and returns focus", () => {
    renderShell();
    const plus = screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "juegos" }) });
    fireEvent.click(plus);
    expect(plus).toHaveAttribute("aria-haspopup", "menu");
    expect(plus).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: t("nodes.shell.addMenuTitle") });
    expect(screen.queryByRole("menuitem", { name: /cancel/i })).toBeNull();
    expect(menu).not.toHaveTextContent(/cancel/i);
    const items = screen.getAllByRole("menuitem");
    expect(items.length).toBeGreaterThan(5);
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: "ArrowDown" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(items[1], { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(plus).toHaveFocus();
    expect(plus).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the add menu inside the window when the step sits near the bottom", () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("role") === "menu") return { height: 600, width: 250, top: 0, left: 0, right: 250, bottom: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      if (this.getAttribute("aria-haspopup") === "menu") return { height: 24, width: 24, top: 800, left: 100, right: 124, bottom: 824, x: 100, y: 800, toJSON: () => ({}) } as DOMRect;
      return original.call(this);
    });
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "juegos" }) }));
    const menu = screen.getByRole("menu", { name: t("nodes.shell.addMenuTitle") });
    // 900 - 12 (padding) - 600 (menu) = 288, not 826.
    expect(menu.style.top).toBe("288px");
    // A window shorter than the menu scrolls the menu instead of cutting it off.
    expect(menu.style.maxHeight).toBe("calc(100vh - 24px)");
    expect(menu.style.overflowY).toBe("auto");
    vi.restoreAllMocks();
  });

  it("closes the actions menu with Escape and on an outside click", () => {
    renderShell();
    const more = screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) });
    fireEvent.click(more);
    const menu = screen.getByRole("menu");
    expect(menu).toBeInTheDocument();
    fireEvent.keyDown(screen.getAllByRole("menuitem")[0], { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more).toHaveFocus();

    fireEvent.click(more);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("toggles collapse with an accurate name and aria-expanded", () => {
    renderShell({ collapsed: true });
    const expand = screen.getByRole("button", { name: t("nodes.shell.expand", { name: "juegos" }) });
    expect(expand).toHaveAttribute("aria-expanded", "false");
  });

  it("shows no fake timestamp and names the status glyphs", () => {
    const { rerender } = renderShell({ status: "success" });
    expect(screen.queryByText(/just now|hace un momento/i)).toBeNull();
    rerender(
      <NodeShell nodeType="from" nodeId="abcdef123" nodeName="juegos" status="running" isSelected={false} onDragStart={vi.fn()} onPortDragStart={vi.fn()} onDelete={vi.fn()}>
        <div />
      </NodeShell>
    );
    expect(screen.getByRole("img", { name: t("nodes.shell.statusRunning") })).toBeInTheDocument();
  });

  it("renders the humanized error notice instead of the truncated strip", () => {
    renderShell({ status: "error", error: "Error: Join node requires two input connections" });
    expect(screen.getByRole("group", { name: t("nodes.errorNotice.groupLabel") })).toHaveTextContent(t("errors.joinInputs.title"));
    expect(screen.getByRole("img", { name: t("nodes.shell.statusError") })).toBeInTheDocument();
  });
});

describe("NodeShell keyboard access", () => {
  const root = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-node-id]")!;

  it("makes the step root a focusable named group", () => {
    const { container } = renderShell();
    const el = root(container);
    expect(el).toHaveAttribute("tabindex", "0");
    expect(el).toHaveAttribute("role", "group");
    expect(el).toHaveAttribute("aria-label", t("nodes.shell.rootLabel", { type: "Fuente de datos", name: "juegos" }));
  });

  it("names the step root with the same type name as the badge, in every status", () => {
    const codeLabel = "Crear gráfica desde código";
    const chartLabel = t("nodeTypes.types.chart.label");
    for (const status of ["idle", "error", "running"] as const) {
      const code = renderShell({ nodeType: "chart", typeLabel: codeLabel, status, error: status === "error" ? "Error: boom" : undefined });
      expect(root(code.container).getAttribute("aria-label")).toMatch(new RegExp(`^${codeLabel}: juegos`));
      code.unmount();
      const plain = renderShell({ nodeType: "chart", status, error: status === "error" ? "Error: boom" : undefined });
      const plainLabel = root(plain.container).getAttribute("aria-label")!;
      expect(plainLabel).toMatch(new RegExp(`^${chartLabel}: juegos`));
      expect(plainLabel).not.toContain(codeLabel);
      plain.unmount();
    }
  });

  it("says in words when the step has an error or is running", () => {
    const { container, rerender } = renderShell({ status: "error", error: "Error: boom" });
    expect(root(container).getAttribute("aria-label")).toContain("con error");
    rerender(
      <NodeShell nodeType="from" nodeId="abcdef123" nodeName="juegos" status="running" isSelected={false} onDragStart={vi.fn()} onPortDragStart={vi.fn()} onDelete={vi.fn()}>
        <div />
      </NodeShell>
    );
    expect(root(container).getAttribute("aria-label")).toContain("ejecutándose");
  });

  it("asks to select the step only when the root itself gets keyboard focus", () => {
    const onKeyboardFocus = vi.fn();
    const { container } = renderShell({ onKeyboardFocus });
    root(container).focus();
    expect(onKeyboardFocus).toHaveBeenCalledTimes(1);
    onKeyboardFocus.mockClear();
    screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) }).focus();
    expect(onKeyboardFocus).not.toHaveBeenCalled();
  });

  it("does not select on focus caused by a pointer press", () => {
    const onKeyboardFocus = vi.fn();
    const { container } = renderShell({ onKeyboardFocus });
    fireEvent.mouseDown(root(container));
    root(container).focus();
    expect(onKeyboardFocus).not.toHaveBeenCalled();
  });

  it("is not focusable in presentation mode", () => {
    const { container } = renderShell({ presentationMode: true });
    expect(root(container)).not.toHaveAttribute("tabindex");
  });

  it("titles the actions menu with the step name", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) }));
    expect(screen.getByRole("menu", { name: t("nodes.shell.actions", { name: "juegos" }) })).toBeInTheDocument();
  });

  it("returns focus to the actions trigger after Copy and Duplicate", () => {
    const onCopy = vi.fn();
    const onDuplicate = vi.fn();
    renderShell({ onCopy, onDuplicate });
    const more = screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) });
    fireEvent.click(more);
    fireEvent.click(screen.getAllByRole("menuitem")[0]);
    expect(onCopy).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(more).toHaveFocus();
    fireEvent.click(more);
    fireEvent.click(screen.getAllByRole("menuitem")[1]);
    expect(onDuplicate).toHaveBeenCalled();
    expect(more).toHaveFocus();
  });

  it("moves focus to the canvas after Delete when the step really unmounts and its owner does not move focus", () => {
    function Host() {
      const [present, setPresent] = React.useState(true);
      return (
        <main id="lienzo" tabIndex={-1}>
          {present ? (
            <NodeShell
              nodeType="from"
              nodeId="abcdef123"
              nodeName="juegos"
              status="idle"
              isSelected={false}
              onDragStart={vi.fn()}
              onPortDragStart={vi.fn()}
              onDelete={() => setPresent(false)}
            >
              <div>cuerpo</div>
            </NodeShell>
          ) : null}
        </main>
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) }));
    const items = screen.getAllByRole("menuitem");
    items[items.length - 1].focus();
    expect(items[items.length - 1]).toHaveFocus();
    fireEvent.click(items[items.length - 1]);
    expect(document.querySelector("[data-node-id]")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.getElementById("lienzo")).toHaveFocus();
  });

  it("keeps the focus its owner chose when deleting (e.g. the nearest remaining step)", () => {
    const next = document.createElement("div");
    next.tabIndex = 0;
    document.body.appendChild(next);
    renderShell({ onDelete: () => next.focus() });
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) }));
    const items = screen.getAllByRole("menuitem");
    fireEvent.click(items[items.length - 1]);
    expect(next).toHaveFocus();
    next.remove();
  });

  it("marks its portaled menus with the step they belong to", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) }));
    expect(screen.getByRole("menu").closest("[data-owner-node-id]")).toHaveAttribute("data-owner-node-id", "abcdef123");
  });

  it("returns focus to the add button after choosing a step type", () => {
    const onAddDownstream = vi.fn();
    renderShell({ onAddDownstream });
    const plus = screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "juegos" }) });
    fireEvent.click(plus);
    fireEvent.click(screen.getAllByRole("menuitem")[0]);
    expect(onAddDownstream).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(plus).toHaveFocus();
  });

  it("the type badge uses the type name and icon unless the step kind gives its own", () => {
    const { container, rerender } = renderShell({ nodeType: "chart" });
    const badge = () => container.querySelector(".node-header-type")!;
    expect(badge()).toHaveTextContent(t("nodeTypes.types.chart.label"));
    expect(badge().querySelector("svg")).not.toBeNull();
    const KindIcon = () => <svg data-testid="kind-icon" />;
    rerender(
      <NodeShell
        nodeType="chart"
        nodeId="abcdef123"
        nodeName="juegos"
        status="idle"
        isSelected={false}
        onDragStart={vi.fn()}
        onPortDragStart={vi.fn()}
        onDelete={vi.fn()}
        typeLabel="Crear gráfica desde código"
        typeIcon={KindIcon}
      >
        <div>cuerpo</div>
      </NodeShell>
    );
    expect(badge()).toHaveTextContent("Crear gráfica desde código");
    expect(badge().querySelector('[data-testid="kind-icon"]')).not.toBeNull();
    // The display name of the step does not change with the kind.
    expect(screen.getByText("juegos")).toBeInTheDocument();
  });

  it("the «+» menu offers «Crear gráfica desde código» and passes its config", () => {
    const onAddDownstream = vi.fn();
    renderShell({ onAddDownstream });
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "juegos" }) }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Crear gráfica desde código" }));
    expect(onAddDownstream).toHaveBeenCalledWith("chart", CODE_CHART_CONFIG);
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "juegos" }) }));
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodeTypes.types.chart.label") }));
    expect(onAddDownstream).toHaveBeenLastCalledWith("chart", undefined);
  });

  it("announces an error only when it appears or changes, not when the step mounts already in error", async () => {
    const { rerender } = renderShell({ status: "error", error: "Error: Join node requires two input connections" });
    expect(screen.queryByRole("alert")).toBeNull();
    const props = { nodeType: "from", nodeId: "abcdef123", nodeName: "juegos", isSelected: false, onDragStart: vi.fn(), onPortDragStart: vi.fn(), onDelete: vi.fn() };
    rerender(<NodeShell {...props} status="error" error="Error: Out of Memory Error: boom"><div /></NodeShell>);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    rerender(<NodeShell {...props} status="success"><div /></NodeShell>);
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<NodeShell {...props} status="error" error="Error: Join node requires two input connections"><div /></NodeShell>);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("NodeShell tooltips (no native title)", () => {
  afterEach(() => vi.useRealTimers());
  const bubbleText = () => document.querySelector(".vt-tooltip")?.textContent ?? null;

  it("uses the app tooltip on both ports and on the step name, with no title attribute", () => {
    vi.useFakeTimers();
    const { container } = renderShell({ showInputPort: true, showOutputPort: true });
    expect(container.querySelectorAll("[title]")).toHaveLength(0);

    const output = container.querySelector(".port.output") as HTMLElement;
    expect(output).toHaveAttribute("aria-label", t("nodes.shell.portOutput"));
    fireEvent.pointerEnter(output, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    expect(bubbleText()).toBe(t("nodes.shell.portOutput"));
    fireEvent.pointerDown(output);
    expect(bubbleText()).toBeNull();
    fireEvent.pointerUp(output);

    const input = container.querySelector(".port.input") as HTMLElement;
    fireEvent.pointerEnter(input, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    expect(bubbleText()).toBe(t("nodes.shell.portInput"));

    const name = container.querySelector(".node-name") as HTMLElement;
    fireEvent.pointerEnter(name, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    expect(bubbleText()).toBe("juegos");
  });

  it("still starts a connection drag from the output port", () => {
    const onPortDragStart = vi.fn();
    const { container } = renderShell({ showOutputPort: true, onPortDragStart });
    fireEvent.mouseDown(container.querySelector(".port.output") as HTMLElement);
    expect(onPortDragStart).toHaveBeenCalledTimes(1);
  });

  it("does not start a text selection when the connection drag starts, and text inside a step stays selectable", () => {
    const { container } = renderShell({ showOutputPort: true });
    // fireEvent returns false when the default action (here: starting a text selection) was prevented.
    expect(fireEvent.mouseDown(container.querySelector(".port.output") as HTMLElement)).toBe(false);
    expect(fireEvent.mouseDown(screen.getByText("cuerpo"))).toBe(true);
  });
});

describe("NodeShell ports and tooltips (review fixes)", () => {
  afterEach(() => vi.useRealTimers());

  it("ports raise no axe violation (no aria-label on a role-less div)", async () => {
    const { container } = renderShell({ showInputPort: true, showOutputPort: true });
    const result = await axe.run(container, { runOnly: ["aria-prohibited-attr"] });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it("opens no tooltip on a port while a pointer button is held (connection drag)", () => {
    vi.useFakeTimers();
    const { container } = renderShell({ showInputPort: true, showOutputPort: true });
    const input = container.querySelector(".port.input") as HTMLElement;
    fireEvent.pointerDown(document.body);
    fireEvent.pointerEnter(input, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(300));
    expect(document.querySelector(".vt-tooltip")).toBeNull();
    fireEvent.pointerUp(document.body);
    fireEvent.pointerLeave(input, { pointerType: "mouse" });
    fireEvent.pointerEnter(input, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(300));
    expect(document.querySelector(".vt-tooltip")).not.toBeNull();
  });

  it("a mousedown on the step-name bubble does not start dragging the step", () => {
    vi.useFakeTimers();
    const onDragStart = vi.fn();
    const { container } = renderShell({ onDragStart });
    fireEvent.pointerEnter(container.querySelector(".node-name") as HTMLElement, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    fireEvent.mouseDown(document.querySelector(".vt-tooltip") as HTMLElement);
    expect(onDragStart).not.toHaveBeenCalled();
  });
});


describe("NodeShell actions menu with several steps selected", () => {
  const open = () => fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.actions", { name: "juegos" }) }));

  it("names the selection, not the step, when the step is one of several selected", () => {
    renderShell({ isSelected: true, inMultiSelection: true });
    open();
    const menu = screen.getByRole("menu");
    expect(menu).toHaveTextContent(t("canvas.contextMenu.duplicateSelection"));
    expect(menu).toHaveTextContent(t("canvas.contextMenu.deleteSelection"));
    expect(menu).not.toHaveTextContent(t("canvas.contextMenu.duplicateNode"));
  });

  it("keeps naming the step when it is the only one selected", () => {
    renderShell({ isSelected: true, inMultiSelection: false });
    open();
    expect(screen.getByRole("menu")).toHaveTextContent(t("canvas.contextMenu.duplicateNode"));
  });
});

describe("NodeShell «+» button and the ne resize handle", () => {
  it("sits outside the 14px ne handle (7px past the corner) so the handle can be grabbed", () => {
    renderShell({ onResizeStart: vi.fn() });
    const plus = screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "juegos" }) });
    const wrapper = plus.parentElement as HTMLElement;
    // The button is 24px wide and `right` is the gap between its right edge and the step's: its left edge
    // must be at or beyond +7px, where the handle ends.
    expect(-parseFloat(wrapper.style.right) - 24).toBeGreaterThanOrEqual(7);
  });
});
