import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dagStoreApi } from "@/stores/dagStore";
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
