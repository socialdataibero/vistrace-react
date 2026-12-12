import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import { t } from "@/i18n";
import { CODE_CHART_ICON, getNodeTypeIcon } from "@/lib/iconography";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import DataNodeComponent from "./DataNodeComponent";

vi.mock("@/stores/dagStore", () => ({
  useDagStore: (sel: (s: unknown) => unknown) => sel({ nodes: {}, addEdge: vi.fn(), getUpstreamNodeIds: () => [] }),
}));
vi.mock("./FromNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./SQLNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./GroupNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./JoinNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./TableNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./DistinctNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./JSNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./ControlsNode", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./PresentationNodeBody", () => ({ default: () => <div>cuerpo</div> }));
vi.mock("./chart/ChartNode", () => ({ default: () => <div>cuerpo</div> }));

function makeNode(type: string, id = "abcdef123", config: Record<string, unknown> = {}): DAGNode {
  return { id, type, config, inputIds: [], status: "idle", result: null, pageId: "p" } as unknown as DAGNode;
}

function iconMarkup(Icon: React.ComponentType<{ className?: string }>): string {
  const { container, unmount } = render(<Icon className="h-3.5 w-3.5" />);
  const markup = container.innerHTML;
  unmount();
  return markup;
}

function renderNode(node: DAGNode, props: Partial<React.ComponentProps<typeof DataNodeComponent>> = {}) {
  return render(
    <DataNodeComponent
      node={node}
      position={{ x: 0, y: 0 }}
      size={{ width: 300 }}
      isSelected={false}
      onDragStart={vi.fn()}
      onPortDragStart={vi.fn()}
      onResizeStart={vi.fn()}
      onSelect={vi.fn()}
      onDelete={vi.fn()}
      {...props}
    />
  );
}

describe("DataNodeComponent", () => {
  it.each([
    ["join", "unión_abcde"],
    ["chart", "gráfica_abcde"],
    ["distinct", "únicos_abcde"],
    ["group", "resumen_abcde"],
    ["sql", "consulta_abcde"],
  ])("shows a correctly spelled default name for %s", (type, name) => {
    renderNode(makeNode(type));
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it("a code chart step shows the variant name and icon in its badge, and keeps the chart display name", () => {
    const codeIcon = iconMarkup(CODE_CHART_ICON);
    const chartIcon = iconMarkup(getNodeTypeIcon("chart"));
    expect(codeIcon).not.toBe(chartIcon);

    const { container, unmount } = renderNode(makeNode("chart", "abcdef123", { ...CODE_CHART_CONFIG, customCode: "" }));
    const badge = container.querySelector(".node-header-type")!;
    expect(badge).toHaveTextContent("Crear gráfica desde código");
    expect(badge.querySelector("svg")!.outerHTML).toBe(codeIcon);
    expect(screen.getByText("gráfica_abcde")).toBeInTheDocument();
    unmount();

    const plain = renderNode(makeNode("chart"));
    const plainBadge = plain.container.querySelector(".node-header-type")!;
    expect(plainBadge).toHaveTextContent(t("nodeTypes.types.chart.label"));
    expect(plainBadge).not.toHaveTextContent("desde código");
    expect(plainBadge.querySelector("svg")!.outerHTML).toBe(chartIcon);
  });

  it("names the step root with the badge's type name: code chart vs plain chart, also with error or running", () => {
    const rootLabel = (container: HTMLElement) => container.querySelector("[data-node-id]")!.getAttribute("aria-label")!;
    for (const status of ["idle", "error", "running"] as const) {
      const codeNode = { ...makeNode("chart", "abcdef123", { ...CODE_CHART_CONFIG, customCode: "" }), status, error: status === "error" ? "Error: boom" : undefined } as unknown as DAGNode;
      const code = renderNode(codeNode);
      expect(rootLabel(code.container).startsWith("Crear gráfica desde código: gráfica_abcde")).toBe(true);
      code.unmount();
      const plainNode = { ...makeNode("chart"), status, error: status === "error" ? "Error: boom" : undefined } as unknown as DAGNode;
      const plain = renderNode(plainNode);
      expect(rootLabel(plain.container).startsWith(`${t("nodeTypes.types.chart.label")}: gráfica_abcde`)).toBe(true);
      plain.unmount();
    }
  });

  it("the «+» menu creates the code chart step with its config", () => {
    const onAddDownstreamNode = vi.fn(() => "");
    renderNode(makeNode("join"), { onAddDownstreamNode });
    fireEvent.click(screen.getByRole("button", { name: t("nodes.shell.addNext", { name: "unión_abcde" }) }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Crear gráfica desde código" }));
    // The step no longer computes a position: the canvas places the new step from this one.
    expect(onAddDownstreamNode).toHaveBeenCalledWith("chart", CODE_CHART_CONFIG);
  });

  it("shows no «+» without an add function", () => {
    renderNode(makeNode("join"));
    expect(screen.queryByRole("button", { name: t("nodes.shell.addNext", { name: "unión_abcde" }) })).toBeNull();
  });

  it("selects the step (without modifiers) when its root gets keyboard focus", () => {
    const onSelect = vi.fn();
    const { container } = renderNode(makeNode("join"), { onSelect });
    container.querySelector<HTMLElement>("[data-node-id]")!.focus();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].shiftKey).toBe(false);
  });

  it("uses the keyboard selection path (independent of the active tool) when one is given", () => {
    const onSelect = vi.fn();
    const onKeyboardSelect = vi.fn();
    const { container } = renderNode(makeNode("join"), { onSelect, onKeyboardSelect });
    container.querySelector<HTMLElement>("[data-node-id]")!.focus();
    expect(onKeyboardSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("gives the JavaScript step an output port like every other step", () => {
    const { container } = renderNode(makeNode("javascript"));
    expect(container.querySelector(".port.output")).not.toBeNull();
  });

  it("keeps the current selection when an already selected step gets focus", () => {
    const onSelect = vi.fn();
    const { container } = renderNode(makeNode("join"), { onSelect, isSelected: true });
    container.querySelector<HTMLElement>("[data-node-id]")!.focus();
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("DataNodeComponent collapsing a resized step", () => {
  it("drops the stored height while collapsed so the step shrinks to its header, and restores it on expand", () => {
    const { container } = renderNode(makeNode("from"), { size: { width: 300, height: 480, minHeight: 200 } });
    const outer = container.firstElementChild as HTMLElement;
    const root = container.querySelector<HTMLElement>("[data-node-id]")!;
    expect(outer.style.height).toBe("480px");
    fireEvent.click(screen.getByRole("button", { name: /^Contraer/ }));
    expect(outer.style.height).toBe("");
    expect(outer.style.minHeight).toBe("");
    expect(root.style.height).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /^Expandir/ }));
    expect(outer.style.height).toBe("480px");
    expect(root.style.height).toBe("100%");
  });
});
