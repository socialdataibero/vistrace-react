import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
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

function makeNode(type: string, id = "abcdef123"): DAGNode {
  return { id, type, config: {}, inputIds: [], status: "idle", result: null, pageId: "p" } as unknown as DAGNode;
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
