import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DAGEdge } from "@/engine/types";
import EdgeRenderer from "./EdgeRenderer";

const edges: DAGEdge[] = [{ id: "e1", fromNodeId: "a", toNodeId: "b", toInputIndex: 0 }];

function renderEdges(props: Partial<React.ComponentProps<typeof EdgeRenderer>> = {}) {
  return render(
    <EdgeRenderer
      edges={edges}
      nodes={{ a: { type: "table" }, b: { type: "table" } }}
      nodePositions={{ a: { x: 0, y: 0 }, b: { x: 400, y: 100 } }}
      connectingFrom={null}
      connectingMouse={{ x: 0, y: 0 }}
      pan={{ x: 0, y: 0 }}
      zoom={1}
      {...props}
    />
  );
}

const hit = (container: HTMLElement) => container.querySelector<SVGPathElement>("[data-edge-hit='e1']");

describe("EdgeRenderer", () => {
  it("stays hidden from assistive technology and without pointer events by default (no hit path)", () => {
    const { container } = renderEdges();
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.getAttribute("class")).toContain("pointer-events-none");
    expect(hit(container)).toBeNull();
    expect(container.querySelector("[data-edge-id='e1']")).toBeTruthy();
  });

  it("interactive: an invisible hit path 12 units wide that takes pointer events on its stroke", () => {
    const { container } = renderEdges({ interactive: true });
    const path = hit(container)!;
    expect(path.getAttribute("stroke")).toBe("transparent");
    expect(path.getAttribute("stroke-width")).toBe("12");
    expect(path.style.pointerEvents).toBe("stroke");
    expect(path.getAttribute("class")).toContain("cursor-pointer");
    expect(path.getAttribute("d")).toBe(container.querySelector("[data-edge-id='e1']")!.getAttribute("d"));
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("svg")!.getAttribute("class")).toContain("pointer-events-none");
  });

  it("click selects, right click opens the menu, a press does not bubble", () => {
    const onEdgeSelect = vi.fn();
    const onEdgeContextMenu = vi.fn();
    const onParentMouseDown = vi.fn();
    const onParentClick = vi.fn();
    const { container } = render(
      <div onMouseDown={onParentMouseDown} onClick={onParentClick}>
        <EdgeRenderer
          edges={edges}
          nodes={{ a: { type: "table" }, b: { type: "table" } }}
          nodePositions={{ a: { x: 0, y: 0 }, b: { x: 400, y: 100 } }}
          connectingFrom={null}
          connectingMouse={{ x: 0, y: 0 }}
          pan={{ x: 0, y: 0 }}
          zoom={1}
          interactive
          onEdgeSelect={onEdgeSelect}
          onEdgeContextMenu={onEdgeContextMenu}
        />
      </div>
    );
    fireEvent.mouseDown(hit(container)!);
    fireEvent.click(hit(container)!);
    expect(onEdgeSelect).toHaveBeenCalledWith("e1");
    fireEvent.contextMenu(hit(container)!, { clientX: 5, clientY: 6 });
    expect(onEdgeContextMenu).toHaveBeenCalledWith("e1", expect.objectContaining({ clientX: 5, clientY: 6 }));
    expect(onParentMouseDown).not.toHaveBeenCalled();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("draws hover and selected states with their own arrowhead; the idle one is unchanged", () => {
    const idle = renderEdges({ interactive: true });
    const drawn = (c: HTMLElement) => c.querySelector("[data-edge-id='e1']")!;
    expect(drawn(idle.container).getAttribute("stroke")).toBe("#64748b");
    expect(drawn(idle.container).getAttribute("marker-end")).toBe("url(#arrowhead)");
    fireEvent.mouseEnter(hit(idle.container)!);
    expect(drawn(idle.container).getAttribute("marker-end")).toBe("url(#arrowhead-hover)");
    idle.unmount();

    const selected = renderEdges({ interactive: true, selectedEdgeId: "e1" });
    expect(drawn(selected.container).getAttribute("class")).toContain("stroke-accent-strong");
    expect(drawn(selected.container).getAttribute("marker-end")).toBe("url(#arrowhead-selected)");
    expect(selected.container.querySelector("#arrowhead-selected polygon")!.getAttribute("class")).toContain(
      "fill-accent-strong"
    );
  });

  it("a selected connection is drawn plain when the connections stop being interactive", () => {
    const { container } = renderEdges({ interactive: false, selectedEdgeId: "e1" });
    expect(container.querySelector("[data-edge-id='e1']")!.getAttribute("data-edge-state")).toBe("idle");
  });
});
