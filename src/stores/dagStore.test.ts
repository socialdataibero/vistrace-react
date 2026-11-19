import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DAGEdge, DAGNode } from "@/engine/types";
import type { NodeConfig, NodeType, QueryResult } from "@/types/nodes";

const { executeQueryLimited } = vi.hoisted(() => ({
  executeQueryLimited: vi.fn(),
}));

vi.mock("@/db/duckdb", () => ({
  executeQueryLimited,
  importTableData: vi.fn(),
  dropTable: vi.fn(),
  clearAllTables: vi.fn(),
  exportTableData: vi.fn(),
}));

import { dagStoreApi } from "./dagStore";

const UPSTREAM_SQL = 'SELECT * FROM "ventas"';

function makeResult(sql = ""): QueryResult {
  return {
    columns: [{ name: "estado", type: "VARCHAR", nullable: true }],
    rows: [{ estado: "Jalisco" }],
    totalRows: 1,
    sql,
  };
}

function makeNode(
  id: string,
  type: NodeType,
  config: NodeConfig,
  extra: Partial<DAGNode> = {}
): DAGNode {
  return { id, type, config, inputIds: [], result: null, status: "idle", pageId: "page-1", ...extra };
}

function edge(fromNodeId: string, toNodeId: string, toInputIndex = 0): DAGEdge {
  return { id: `${fromNodeId}->${toNodeId}`, fromNodeId, toNodeId, toInputIndex };
}

const successfulSource = (id = "src") =>
  makeNode(id, "sql", { query: UPSTREAM_SQL } as NodeConfig, {
    status: "success",
    result: makeResult(UPSTREAM_SQL),
  });

function setGraph(nodes: DAGNode[], edges: DAGEdge[]) {
  dagStoreApi.setState({
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
    edges,
  });
}

const node = (id: string) => dagStoreApi.getState().nodes[id];

beforeEach(() => {
  executeQueryLimited.mockReset();
  executeQueryLimited.mockImplementation(async (sql: string) => makeResult(sql));
  setGraph([], []);
});

describe("dagStore.executeNode for a controls step", () => {
  it("runs with an upstream and no controls, selecting everything from the upstream", async () => {
    setGraph(
      [successfulSource(), makeNode("f", "controls", { controls: [] } as NodeConfig)],
      [edge("src", "f")]
    );

    await dagStoreApi.getState().executeNode("f");

    expect(executeQueryLimited).toHaveBeenCalledTimes(1);
    expect(executeQueryLimited).toHaveBeenCalledWith(
      `WITH "_node_src" AS (${UPSTREAM_SQL}) SELECT * FROM "_node_src"`
    );
    expect(node("f").status).toBe("success");
    expect(node("f").result).not.toBeNull();
  });

  it("runs when every control is empty, passing every row through", async () => {
    setGraph(
      [
        successfulSource(),
        makeNode("f", "controls", {
          controls: [
            { id: "a", type: "dropdown", column: "estado", value: "" },
            { id: "b", type: "dropdown", column: "estado", value: [] },
            { id: "c", type: "text", column: "nombre" },
            { id: "d", type: "slider", column: "edad", value: null },
          ],
        } as NodeConfig),
      ],
      [edge("src", "f")]
    );

    await dagStoreApi.getState().executeNode("f");

    expect(executeQueryLimited).toHaveBeenCalledWith(
      `WITH "_node_src" AS (${UPSTREAM_SQL}) SELECT * FROM "_node_src"`
    );
    expect(node("f").status).toBe("success");
  });

  it("lets executeDirty run the step connected after it", async () => {
    setGraph(
      [
        successfulSource(),
        makeNode("f", "controls", { controls: [] } as NodeConfig),
        makeNode("t", "table", {} as NodeConfig),
      ],
      [edge("src", "f"), edge("f", "t")]
    );

    await dagStoreApi.getState().executeDirty("f");

    expect(node("f").status).toBe("success");
    expect(node("t").status).toBe("success");
    expect(node("t").result).not.toBeNull();
    expect(executeQueryLimited).toHaveBeenCalledTimes(2);
  });

  it("still sends the WHERE clause when a filter is active", async () => {
    setGraph(
      [
        successfulSource(),
        makeNode("f", "controls", {
          controls: [{ id: "a", type: "dropdown", column: "estado", value: "Jalisco" }],
        } as NodeConfig),
      ],
      [edge("src", "f")]
    );

    await dagStoreApi.getState().executeNode("f");

    expect(executeQueryLimited).toHaveBeenCalledWith(
      `WITH "_node_src" AS (${UPSTREAM_SQL}) SELECT * FROM "_node_src" WHERE "estado" = 'Jalisco'`
    );
    expect(node("f").status).toBe("success");
  });

  it("is still reset and sends nothing without an upstream", async () => {
    setGraph(
      [
        makeNode("f", "controls", {
          controls: [{ id: "a", type: "dropdown", column: "estado", value: "Jalisco" }],
        } as NodeConfig, { status: "success", result: makeResult("old") }),
      ],
      []
    );

    await dagStoreApi.getState().executeNode("f");

    expect(executeQueryLimited).not.toHaveBeenCalled();
    expect(node("f").status).toBe("idle");
    expect(node("f").result).toBeNull();
  });

  it("is still reset when its upstream failed", async () => {
    setGraph(
      [
        makeNode("src", "sql", { query: UPSTREAM_SQL } as NodeConfig, { status: "error", error: "boom" }),
        makeNode("f", "controls", { controls: [] } as NodeConfig, {
          status: "success",
          result: makeResult("old"),
        }),
      ],
      [edge("src", "f")]
    );

    await dagStoreApi.getState().executeNode("f");

    expect(executeQueryLimited).not.toHaveBeenCalled();
    expect(node("f").status).toBe("idle");
    expect(node("f").result).toBeNull();
  });
});

describe("dagStore.executeNode guards next to the controls one", () => {
  it("still resets a group step with nothing to do", async () => {
    setGraph(
      [
        successfulSource(),
        makeNode("g", "group", { groupByColumns: [], aggregations: [] } as NodeConfig, {
          status: "success",
          result: makeResult("old"),
        }),
      ],
      [edge("src", "g")]
    );

    await dagStoreApi.getState().executeNode("g");

    expect(executeQueryLimited).not.toHaveBeenCalled();
    expect(node("g").status).toBe("idle");
    expect(node("g").result).toBeNull();
  });

  it("still resets a join step without columns", async () => {
    setGraph(
      [
        successfulSource("left"),
        successfulSource("right"),
        makeNode("j", "join", { joinType: "INNER", leftColumn: "", rightColumn: "" } as NodeConfig, {
          status: "success",
          result: makeResult("old"),
        }),
      ],
      [edge("left", "j", 0), edge("right", "j", 1)]
    );

    await dagStoreApi.getState().executeNode("j");

    expect(executeQueryLimited).not.toHaveBeenCalled();
    expect(node("j").status).toBe("idle");
    expect(node("j").result).toBeNull();
  });
});
