import { describe, expect, it } from "vitest";
import { executeSql, SQL_MISSING_INPUT2_ERROR, SQL_MISSING_INPUT_ERROR } from "./sql";
import type { DAGNode, ExecutionContext } from "../types";

function makeContext(ports: Record<number, string>): ExecutionContext {
  const ordered = Object.keys(ports).map(Number).sort().map((index) => ports[index]);
  return {
    executeQuery: async () => ({ columns: [], rows: [], totalRows: 0, sql: "" }),
    getNodeResult: () => null,
    getNodeConfig: () => undefined,
    getNodeType: () => undefined,
    getUpstreamNodes: () => ordered,
    getInputNodeAt: (_id, index) => ports[index],
  };
}

const sqlNode = (query: string) =>
  ({ id: "sql-1", type: "sql", config: { query, autoRun: true }, inputIds: [] }) as unknown as DAGNode;

describe("executeSql", () => {
  it("maps input and input2 to the first and second ports", async () => {
    const sql = await executeSql(sqlNode("SELECT * FROM input JOIN input2 USING (k)"), makeContext({ 0: "a", 1: "b" }));
    expect(sql).toBe('SELECT * FROM "_node_a" JOIN "_node_b" USING (k)');
  });

  it("explains a query that uses input2 without a second table", async () => {
    await expect(executeSql(sqlNode("SELECT * FROM input2"), makeContext({ 0: "a" }))).rejects.toThrow(SQL_MISSING_INPUT2_ERROR);
  });

  it("keeps input pointing at the second port when only that one is connected", async () => {
    await expect(executeSql(sqlNode("SELECT * FROM input JOIN input2 USING (k)"), makeContext({ 1: "b" }))).rejects.toThrow(SQL_MISSING_INPUT_ERROR);
    expect(await executeSql(sqlNode("SELECT * FROM input"), makeContext({ 1: "b" }))).toBe('SELECT * FROM "_node_b"');
  });

  it("asks for a table when nothing is connected", async () => {
    await expect(executeSql(sqlNode("SELECT * FROM input"), makeContext({}))).rejects.toThrow(SQL_MISSING_INPUT_ERROR);
  });
});
