import { describe, expect, it } from "vitest";
import type { DAGNode } from "@/engine/types";
import { buildFirstNodeVerticalPosition, findAvailableNodePosition, rectanglesOverlap } from "@/lib/canvasPlacement";

describe("buildFirstNodeVerticalPosition", () => {
  it("centers the first node vertically on the visible surface", () => {
    expect(
      buildFirstNodeVerticalPosition({
        surfaceHeight: 900,
        nodeHeight: 540,
      })
    ).toEqual({
      x: 360,
      y: 180,
    });
  });
});

describe("findAvailableNodePosition", () => {
  const node = (id: string) => ({ id, type: "table", pageId: "p1", config: {} }) as unknown as DAGNode;
  const base = (ids: string[], positions: Record<string, { x: number; y: number }>) => ({
    type: "table" as const,
    visibleNodes: Object.fromEntries(ids.map((id) => [id, node(id)])),
    nodePositions: positions,
    nodeSizes: {},
    getNodeWidth: () => 300,
    getNodeHeight: () => 200,
  });

  it("returns the preferred position when it is free", () => {
    const found = findAvailableNodePosition({ ...base(["a"], { a: { x: 0, y: 0 } }), preferredPosition: { x: 700, y: 0 } });
    expect(found).toEqual({ x: 700, y: 0 });
  });

  it("never lands on another step, even when a crowded spot defeats every nearby try", () => {
    // A wall of steps around the preferred spot: no free position within the 24 tries.
    const positions: Record<string, { x: number; y: number }> = {};
    const ids: string[] = [];
    for (let column = 0; column < 4; column += 1) {
      for (let row = 0; row < 6; row += 1) {
        const id = `n${column}-${row}`;
        ids.push(id);
        positions[id] = { x: column * 300, y: row * 200 };
      }
    }
    const found = findAvailableNodePosition({ ...base(ids, positions), preferredPosition: { x: 340, y: 240 } });
    const rect = { ...found, width: 300, height: 200 };
    const overlaps = ids.some((id) => rectanglesOverlap(rect, { ...positions[id], width: 300, height: 200 }));
    expect(overlaps).toBe(false);
    // Fallback: keeps the preferred x and sits one padding below the lowest step (6 rows of 200 + 28).
    expect(found).toEqual({ x: 340, y: 1228 });
  });

  it("goes below a frame that hangs lower than every step", () => {
    const positions: Record<string, { x: number; y: number }> = {};
    const ids: string[] = [];
    for (let column = 0; column < 4; column += 1) {
      for (let row = 0; row < 6; row += 1) {
        const id = `n${column}-${row}`;
        ids.push(id);
        positions[id] = { x: column * 300, y: row * 200 };
      }
    }
    const found = findAvailableNodePosition({
      ...base(ids, positions),
      preferredPosition: { x: 340, y: 240 },
      frames: [{ x: 0, y: 1000, width: 1200, height: 600 }],
    });
    expect(found).toEqual({ x: 340, y: 1628 });
  });
});
