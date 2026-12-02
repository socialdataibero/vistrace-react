import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { executeQueryLimited, importTableData } from "@/db/duckdb";
import { runJavaScriptInSandbox } from "@/lib/javascriptSandbox";
import { DAG_QUERY_ROW_LIMIT } from "@/lib/nodeRowLimits";
import { canvasFixture } from "@/test/iberoFixtures";
import type { QueryResult } from "@/types/nodes";
import { dagStoreApi } from "./dagStore";

vi.mock("@/db/duckdb", () => ({
  executeQueryLimited: vi.fn(), importTableData: vi.fn(),
  exportTableData: vi.fn(),
}));

vi.mock("@/lib/javascriptSandbox", () => ({ runJavaScriptInSandbox: vi.fn() }));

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
  vi.mocked(runJavaScriptInSandbox).mockReset();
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
    expect(executeQueryLimited).toHaveBeenLastCalledWith(expect.any(String), DAG_QUERY_ROW_LIMIT);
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

  it("clears both previews while the updated query is running", async () => {
    const pending = deferred<QueryResult>();
    vi.mocked(executeQueryLimited).mockResolvedValue(result(1));
    await dagStoreApi.getState().executeAll();
    expect(dagStoreApi.getState().nodes.result.result?.rows).toEqual([{ value: 1 }]);

    vi.mocked(executeQueryLimited).mockReturnValueOnce(pending.promise).mockResolvedValue(result(2));
    dagStoreApi.getState().updateNodeConfig("source", { query: "SELECT 2 AS value" });
    expect(dagStoreApi.getState().nodes.source).toMatchObject({ status: "running", result: null });
    expect(dagStoreApi.getState().nodes.result.result).toBeNull();
    pending.resolve(result(2));
    await waitFor(() => expect(dagStoreApi.getState().nodes.result.result?.rows).toEqual([{ value: 2 }]));
  });

  it("runs JavaScript through the sandbox only after imported code is approved", async () => {
    const input = Array.from({ length: DAG_QUERY_ROW_LIMIT }, (_, value) => ({ value }));
    const columns = result(1).columns;
    vi.mocked(runJavaScriptInSandbox).mockResolvedValue([{ value: 1999 }]);
    vi.mocked(importTableData).mockResolvedValue({ columns, rowCount: 1 });
    dagStoreApi.setState(({ nodes }) => ({ nodes: {
      source: { ...nodes.source, status: "success", result: { ...result(1), rows: input, totalRows: 5000 } },
      result: { ...nodes.result, type: "javascript", config: { code: "return input.slice(-1);", untrusted: true } },
    } }));

    await dagStoreApi.getState().executeNode("result");
    expect(runJavaScriptInSandbox).not.toHaveBeenCalled();
    expect(dagStoreApi.getState().nodes.result.status).toBe("error");

    dagStoreApi.getState().updateNodeConfig("result", { untrusted: false });
    await waitFor(() => expect(dagStoreApi.getState().nodes.result.status).toBe("success"));
    expect(runJavaScriptInSandbox).toHaveBeenCalledWith("return input.slice(-1);", input);
    expect(importTableData).toHaveBeenCalledWith("_node_result_js", [{ value: 1999 }], expect.any(Array));
    expect(dagStoreApi.getState().nodes.result.result?.rows).toEqual([{ value: 1999 }]);
  });

  it("ignores JavaScript imports completed after the node is deleted", async () => {
    const pending = deferred<{ columns: QueryResult["columns"]; rowCount: number }>();
    vi.mocked(runJavaScriptInSandbox).mockImplementation(async (_code, input) => input);
    vi.mocked(importTableData).mockReturnValueOnce(pending.promise);
    dagStoreApi.setState(({ nodes }) => ({ nodes: {
      source: { ...nodes.source, status: "success", result: result(1) },
      result: { ...nodes.result, type: "javascript", config: { code: "return input;" } },
    } }));
    const execution = dagStoreApi.getState().executeNode("result");
    await waitFor(() => expect(importTableData).toHaveBeenCalledOnce());
    dagStoreApi.getState().removeNode("result");
    pending.resolve({ columns: result(1).columns, rowCount: 1 });
    await execution;
    expect(dagStoreApi.getState().nodes.result).toBeUndefined();
  });
});

describe("edge removal", () => {
  it("drops the removed upstream from the target's inputIds", () => {
    vi.mocked(executeQueryLimited).mockResolvedValue(result(1));
    const edge = dagStoreApi.getState().edges.find((e) => e.toNodeId === "result")!;
    dagStoreApi.getState().removeEdge(edge.id);
    expect(dagStoreApi.getState().nodes.result.inputIds).toEqual([]);
  });
});
