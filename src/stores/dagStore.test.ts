import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { executeQueryLimited, importTableData } from "@/db/duckdb";
import { canvasFixture } from "@/test/iberoFixtures";
import type { QueryResult } from "@/types/nodes";
import { dagStoreApi } from "./dagStore";

vi.mock("@/db/duckdb", () => ({
  executeQueryLimited: vi.fn(), importTableData: vi.fn(),
  dropTable: vi.fn(), clearAllTables: vi.fn(), exportTableData: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function result(value: number): QueryResult {
  return { columns: [{ name: "value", type: "INTEGER", nullable: false }], rows: [{ value }], totalRows: 1, sql: "" };
}

beforeEach(() => {
  vi.mocked(executeQueryLimited).mockReset();
  vi.mocked(importTableData).mockReset();
  const { nodes, edges } = canvasFixture().dag;
  nodes.source = { ...nodes.source, type: "sql", config: { query: "SELECT 0 AS value", autoRun: true } };
  nodes.result = { ...nodes.result, status: "idle", result: null };
  dagStoreApi.setState({ nodes, edges });
});

describe("DAG execution generations", () => {
  it.each(["resolve", "reject"] as const)("ignores an obsolete query %s and does not rerun downstream nodes", async (settlement) => {
    const old = deferred<QueryResult>();
    vi.mocked(executeQueryLimited).mockReturnValueOnce(old.promise).mockResolvedValue(result(2));
    dagStoreApi.getState().updateNodeConfig("source", { query: "SELECT 1 AS value" });
    await waitFor(() => expect(executeQueryLimited).toHaveBeenCalledTimes(1));
    dagStoreApi.getState().updateNodeConfig("source", { query: "SELECT 2 AS value" });
    await waitFor(() => expect(dagStoreApi.getState().nodes.result.status).toBe("success"));
    expect(executeQueryLimited).toHaveBeenCalledTimes(3);
    if (settlement === "resolve") old.resolve(result(1));
    else old.reject(new Error("Old query failed"));
    await old.promise.catch(() => {});
    await Promise.resolve();
    expect(dagStoreApi.getState().nodes.source).toMatchObject({ status: "success", result: { rows: [{ value: 2 }] } });
    expect(dagStoreApi.getState().nodes.result.result?.rows).toEqual([{ value: 2 }]);
    expect(executeQueryLimited).toHaveBeenCalledTimes(3);
  });

  it.each(["resolve", "reject"] as const)("does not recreate a deleted node after a query %s in executeAll", async (settlement) => {
    const pending = deferred<QueryResult>();
    vi.mocked(executeQueryLimited).mockReturnValueOnce(pending.promise);
    const execution = dagStoreApi.getState().executeAll();
    await waitFor(() => expect(executeQueryLimited).toHaveBeenCalledTimes(1));
    dagStoreApi.getState().removeNode("source");
    if (settlement === "resolve") pending.resolve(result(1));
    else pending.reject(new Error("Deleted query failed"));
    await execution;
    expect(dagStoreApi.getState().nodes.source).toBeUndefined();
    expect(dagStoreApi.getState().nodes.result.status).toBe("idle");
    expect(executeQueryLimited).toHaveBeenCalledTimes(1);
  });

  it("invalidates in-flight results when config changes without auto execution", async () => {
    const pending = deferred<QueryResult>();
    vi.mocked(executeQueryLimited).mockReturnValueOnce(pending.promise);
    const execution = dagStoreApi.getState().executeAll();
    await waitFor(() => expect(executeQueryLimited).toHaveBeenCalledTimes(1));
    dagStoreApi.getState().updateNodeConfig("source", { query: "" }, { autoExecute: false });
    pending.resolve(result(1));
    await execution;
    expect(dagStoreApi.getState().nodes.source).toMatchObject({ status: "idle", result: null });
    expect(executeQueryLimited).toHaveBeenCalledTimes(1);
  });

  it("ignores JavaScript imports completed after the node is deleted", async () => {
    const pending = deferred<{ columns: QueryResult["columns"]; rowCount: number }>();
    vi.mocked(importTableData).mockReturnValueOnce(pending.promise);
    dagStoreApi.setState(({ nodes }) => ({ nodes: {
      source: { ...nodes.source, status: "success", result: result(1) },
      result: { ...nodes.result, type: "javascript", config: { code: "return input;" } },
    } }));
    const execution = dagStoreApi.getState().executeNode("result");
    dagStoreApi.getState().removeNode("result");
    pending.resolve({ columns: result(1).columns, rowCount: 1 });
    await execution;
    expect(dagStoreApi.getState().nodes.result).toBeUndefined();
  });
});
