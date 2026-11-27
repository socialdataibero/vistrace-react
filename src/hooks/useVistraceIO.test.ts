import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { exportTableData } from "@/db/duckdb";
import { dataStoreApi } from "@/stores/dataStore";
import { canvasFixture } from "@/test/iberoFixtures";
import { useVistraceIO } from "./useVistraceIO";

vi.mock("@/db/duckdb", () => ({
  exportTableData: vi.fn(), importTableData: vi.fn(),
  executeQueryLimited: vi.fn(), dropTable: vi.fn(), clearAllTables: vi.fn(),
}));

afterEach(() => vi.unstubAllGlobals());

describe("canvas export", () => {
  it("exports source, join-input and SQL tables without unrelated catalog entries", async () => {
    const state = canvasFixture();
    state.dag.nodes.source.config = { tableName: " DATA ", filters: [] };
    state.dag.nodes.other = { ...state.dag.nodes.source, id: "other", config: { tableName: "join_input", filters: [] } };
    state.dag.nodes.join = { ...state.dag.nodes.result, id: "join", type: "join", config: { joinType: "INNER", leftColumn: "id", rightColumn: "id" }, inputIds: ["source", "other"] };
    state.dag.edges.push(
      { id: "left", fromNodeId: "source", toNodeId: "join", toInputIndex: 0 },
      { id: "right", fromNodeId: "other", toNodeId: "join", toInputIndex: 1 },
    );
    state.dag.nodes.query = { ...state.dag.nodes.source, id: "query", type: "sql", config: {
      query: "WITH cte AS (SELECT * FROM sql_data) SELECT 'FROM unrelated' FROM cte JOIN input ON true /* JOIN unrelated */", autoRun: true,
    } };
    dataStoreApi.setState({ tables: ["data", "join_input", "sql_data", "unrelated", "cte", "input"].map((name) => ({ name, columns: [], rowCount: 1, fileType: "csv" })) });
    const exported = { columns: [], rows: [{ id: 1 }], rowCount: 1, dataEmbedded: true };
    vi.mocked(exportTableData).mockResolvedValue(exported);
    const createObjectURL = vi.fn().mockReturnValue("blob:export");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { result } = renderHook(() => useVistraceIO({ title: "Canvas", buildCurrentPersistedState: () => state, applyPersistedState: vi.fn() }));
    await result.current.exportVistrace();
    expect(vi.mocked(exportTableData).mock.calls).toEqual([["data"], ["join_input"], ["sql_data"]]);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const content = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
    const file = JSON.parse(content);
    expect(file).toMatchObject({ format: "vistrace", version: 1, appState: state });
    expect(file.data.tables).toEqual(["data", "join_input", "sql_data"].map((name) => ({ name, ...exported, fileType: "csv" })));
  });
});
