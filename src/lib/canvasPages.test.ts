import { describe, expect, it } from "vitest";
import type { DAGEdge, DAGNode } from "@/engine/types";
import type { CanvasFrame, CanvasPage } from "@/types/canvas";
import { buildDeletedPagesState, buildDuplicatedPageState } from "./canvasPages";

function node(id: string, pageId: string): DAGNode {
  return { id, type: "from", pageId, config: { tableName: "t", filters: [] }, inputIds: [], status: "idle", result: null };
}

function fixture() {
  const pages: CanvasPage[] = [
    { id: "a", name: "A", order: 0 },
    { id: "b", name: "B", order: 1 },
    { id: "c", name: "C", order: 2 },
  ];
  const nodes = { na: node("na", "a"), nb: node("nb", "b"), nc: node("nc", "c") };
  const edges: DAGEdge[] = [
    { id: "e1", fromNodeId: "na", toNodeId: "nb", toInputIndex: 0 },
    { id: "e2", fromNodeId: "nc", toNodeId: "nc", toInputIndex: 0 },
  ];
  const nodePositions = { na: { x: 1, y: 1 }, nb: { x: 2, y: 2 }, nc: { x: 3, y: 3 } };
  const nodeSizes = { na: { width: 1, height: 1 }, nb: { width: 2, height: 2 }, nc: { width: 3, height: 3 } };
  const frames: CanvasFrame[] = [
    { id: "fa", pageId: "a", name: "Frame 1", x: 0, y: 0, width: 1, height: 1, nodeIds: ["na"] },
    { id: "fc", pageId: "c", name: "Frame 1", x: 0, y: 0, width: 1, height: 1, nodeIds: ["nc"] },
  ];
  return { pages, currentPageId: "a", nodes, edges, nodePositions, nodeSizes, frames, selectedNodeId: null as string | null };
}

describe("buildDeletedPagesState", () => {
  it("removes the nodes, edges, positions, sizes and frames of every deleted page", () => {
    const result = buildDeletedPagesState({ ...fixture(), pageIds: ["a", "b"] })!;
    expect(result.pages).toEqual([{ id: "c", name: "C", order: 0 }]);
    expect(Object.keys(result.nodes)).toEqual(["nc"]);
    expect(result.edges.map((edge) => edge.id)).toEqual(["e2"]);
    expect(Object.keys(result.nodePositions)).toEqual(["nc"]);
    expect(Object.keys(result.nodeSizes)).toEqual(["nc"]);
    expect(result.frames.map((frame) => frame.id)).toEqual(["fc"]);
  });

  it("moves the current page to a surviving page", () => {
    const result = buildDeletedPagesState({ ...fixture(), pageIds: ["a", "b"] })!;
    expect(result.currentPageId).toBe("c");
    const keepCurrent = buildDeletedPagesState({ ...fixture(), currentPageId: "b", pageIds: ["c"] })!;
    expect(keepCurrent.currentPageId).toBe("b");
  });

  it("never deletes the last page", () => {
    expect(buildDeletedPagesState({ ...fixture(), pageIds: ["a", "b", "c"] })).toBeNull();
    const single = fixture();
    expect(buildDeletedPagesState({ ...single, pages: [single.pages[0]], pageIds: ["a"] })).toBeNull();
  });

  it("ignores unknown and repeated ids", () => {
    expect(buildDeletedPagesState({ ...fixture(), pageIds: ["zzz"] })).toBeNull();
    const result = buildDeletedPagesState({ ...fixture(), pageIds: ["b", "b", "zzz"] })!;
    expect(result.pages.map((page) => page.id)).toEqual(["a", "c"]);
  });

  it("asks to clear the selection when the selected step is deleted", () => {
    expect(buildDeletedPagesState({ ...fixture(), selectedNodeId: "nb", pageIds: ["c", "b"] })!.shouldClearSelectedNode).toBe(true);
    expect(buildDeletedPagesState({ ...fixture(), selectedNodeId: "na", pageIds: ["c", "b"] })!.shouldClearSelectedNode).toBe(false);
  });
});

describe("buildDuplicatedPageState", () => {
  it("names the copy in Spanish", () => {
    let id = 0;
    const result = buildDuplicatedPageState({ ...fixture(), pageId: "a", generateId: () => `id-${id++}` })!;
    expect(result.pages.at(-1)?.name).toBe("A (copia)");
  });

  it("names the copy of a page still stored as «Page 1» «Página 1 (copia)»", () => {
    const base = fixture();
    const pages = base.pages.map((page) => (page.id === "a" ? { ...page, name: "Page 1" } : page));
    const result = buildDuplicatedPageState({ ...base, pages, pageId: "a", generateId: () => "id-x" })!;
    expect(result.pages.at(-1)?.name).toBe("Página 1 (copia)");
  });
});
