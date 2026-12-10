import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dagStoreApi } from "@/stores/dagStore";
import type { DAGNode } from "@/engine/types";
import type { CanvasFrame } from "@/types/canvas";
import type { DataTable } from "@/types/data";
import { useMapFlowCreation } from "./useMapFlowCreation";

const originalExecuteAll = dagStoreApi.getState().executeAll;

const geoTable: DataTable = {
  name: "estados",
  rowCount: 32,
  columns: [
    { name: "geom", type: "GEOMETRY", nullable: false, role: "geometry" },
    { name: "estado_nombre", type: "VARCHAR", nullable: false },
    { name: "cve", type: "VARCHAR", nullable: false },
  ],
  suggestedMapFlows: [
    {
      geoTableName: "estados",
      dataTableName: "ventas",
      join: { leftColumn: "cve", rightColumn: "estado", score: 80, sharedValueCount: 20, sampleCoverage: 1, reason: "same key" },
    },
  ],
};
const dataTable: DataTable = {
  name: "ventas",
  rowCount: 100,
  columns: [
    { name: "estado", type: "VARCHAR", nullable: false },
    { name: "total", type: "DOUBLE", nullable: false },
  ],
};

beforeEach(() => {
  vi.useFakeTimers();
  dagStoreApi.setState({ nodes: {}, edges: [], executeAll: vi.fn(async () => {}) });
});

afterEach(() => {
  vi.useRealTimers();
  dagStoreApi.setState({ nodes: {}, edges: [], executeAll: originalExecuteAll });
});

describe("useMapFlowCreation — reveal", () => {
  it("reveals the chart step it selects, once it selects it", () => {
    const setSelectedNode = vi.fn();
    const onRevealNode = vi.fn();
    const { result } = renderHook(() =>
      useMapFlowCreation({
        addNode: (type, config, pageId) => dagStoreApi.getState().addNode(type, config as never, pageId),
        currentPageId: "p1",
        nodes: {},
        nodePositions: {},
        nodeSizes: {},
        tables: [geoTable, dataTable],
        setNodePositions: vi.fn(),
        setSelectedNode,
        onRevealNode,
      })
    );

    act(() => result.current("estados"));
    expect(onRevealNode).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(80);
    });

    const chartId = setSelectedNode.mock.calls.at(-1)?.[0];
    expect(dagStoreApi.getState().nodes[chartId]?.type).toBe("chart");
    expect(onRevealNode).toHaveBeenCalledTimes(1);
    expect(onRevealNode).toHaveBeenCalledWith(chartId);
  });
});

describe("useMapFlowCreation — the four steps start a new flow below, as one block", () => {
  const TABLE: DAGNode = { id: "t1", type: "table", config: {}, inputIds: [], status: "idle", result: null, pageId: "p1" } as unknown as DAGNode;

  function placeMap(frames?: CanvasFrame[]) {
    const setNodePositions = vi.fn();
    const { result } = renderHook(() =>
      useMapFlowCreation({
        addNode: (type, config, pageId) => dagStoreApi.getState().addNode(type, config as never, pageId),
        currentPageId: "p1",
        nodes: { t1: TABLE },
        nodePositions: { t1: { x: 100, y: 50 } },
        nodeSizes: {},
        frames,
        tables: [geoTable, dataTable],
        setNodePositions,
        setSelectedNode: vi.fn(),
      })
    );
    act(() => result.current("estados"));
    expect(setNodePositions).toHaveBeenCalledTimes(1);
    const update = setNodePositions.mock.calls[0][0] as (prev: Record<string, { x: number; y: number }>) => Record<string, { x: number; y: number }>;
    const positions = update({ t1: { x: 100, y: 50 } });
    const created = Object.values(dagStoreApi.getState().nodes);
    const idOf = (type: string, tableName?: string) =>
      created.find((node) => node.type === type && (!tableName || (node.config as { tableName?: string }).tableName === tableName))!.id;
    return {
      positions,
      geo: positions[idOf("from", "estados")],
      data: positions[idOf("from", "ventas")],
      join: positions[idOf("join")],
      chart: positions[idOf("chart")],
    };
  }

  it("places geo, data, join and chart with W10's shape at (min x, max bottom + 160)", () => {
    // The table (100, 50) counts 377 high (its floor): the block starts at 50 + 377 + 160 = 587.
    const { positions, geo, data, join, chart } = placeMap();
    expect(positions.t1).toEqual({ x: 100, y: 50 });
    expect(geo).toEqual({ x: 100, y: 587 });
    expect(data).toEqual({ x: 100, y: 1071 }); // 587 + 436 + 48
    expect(join).toEqual({ x: 516, y: 587 }); // 100 + 320 + 96
    expect(chart).toEqual({ x: 932, y: 587 }); // 516 + 320 + 96
  });

  it("a frame of another page changes nothing", () => {
    const frame: CanvasFrame = { id: "f2", pageId: "p2", name: "Otro", x: 0, y: 0, width: 3000, height: 5000, nodeIds: [] };
    const { geo, data, join, chart } = placeMap([frame]);
    expect([geo, data, join, chart]).toEqual([
      { x: 100, y: 587 },
      { x: 100, y: 1071 },
      { x: 516, y: 587 },
      { x: 932, y: 587 },
    ]);
  });
});
