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

describe("dagStore.executeNode composes a chain as one flat WITH list", () => {
  const countWith = (sql: string) => (sql.match(/\bWITH\b/gi) ?? []).length;
  const countDefinitions = (sql: string, name: string) => sql.split(`"${name}" AS (`).length - 1;
  const sentSql = () => executeQueryLimited.mock.calls.map((call) => call[0] as string);
  const lastSentSql = () => sentSql()[sentSql().length - 1];
  const sqlStep = (id: string, query: string) => makeNode(id, "sql", { query } as NodeConfig);

  it("declares every ancestor of A -> B -> C once, in one list", async () => {
    setGraph(
      [
        successfulSource("a"),
        makeNode("b", "controls", { controls: [] } as NodeConfig),
        makeNode("c", "distinct", {} as NodeConfig),
      ],
      [edge("a", "b"), edge("b", "c")]
    );

    await dagStoreApi.getState().executeNode("b");
    await dagStoreApi.getState().executeNode("c");

    const sql = lastSentSql();
    expect(sql).toBe(
      `WITH "_node_a" AS (${UPSTREAM_SQL}), "_node_b" AS (SELECT * FROM "_node_a") SELECT DISTINCT * FROM "_node_b"`
    );
    expect(countWith(sql)).toBe(1);
    expect(countDefinitions(sql, "_node_a")).toBe(1);
    expect(countDefinitions(sql, "_node_b")).toBe(1);
  });

  it("keeps a chain of 12 steps flat and linear, and stores exactly what it sent", async () => {
    const ids = Array.from({ length: 12 }, (_, index) => `n${index}`);
    setGraph(
      ids.map((id, index) => sqlStep(id, index === 0 ? UPSTREAM_SQL : "SELECT * FROM input")),
      ids.slice(1).map((id, index) => edge(ids[index], id))
    );

    await dagStoreApi.getState().executeAll();

    const sent = sentSql();
    expect(sent).toHaveLength(12);
    const sql = sent[11];
    expect(countWith(sql)).toBe(1);
    expect(sql.split(" AS (").length - 1).toBe(11);
    ids.slice(0, 11).forEach((id) => expect(countDefinitions(sql, `_node_${id}`)).toBe(1));
    expect(sql.length).toBeLessThan(12 * 80);
    ids.forEach((id, index) => expect(node(id).result?.sql).toBe(sent[index]));
  });

  it("declares a shared ancestor of a diamond once, before both branches", async () => {
    setGraph(
      [
        successfulSource("x"),
        makeNode("b", "controls", { controls: [] } as NodeConfig),
        makeNode("c", "distinct", {} as NodeConfig),
        makeNode("j", "join", { joinType: "INNER", leftColumn: "estado", rightColumn: "estado" } as NodeConfig),
      ],
      [edge("x", "b"), edge("x", "c"), edge("b", "j", 0), edge("c", "j", 1)]
    );

    await dagStoreApi.getState().executeNode("b");
    await dagStoreApi.getState().executeNode("c");
    await dagStoreApi.getState().executeNode("j");

    const sql = lastSentSql();
    expect(countWith(sql)).toBe(1);
    expect(countDefinitions(sql, "_node_x")).toBe(1);
    expect(sql.startsWith(
      `WITH "_node_x" AS (${UPSTREAM_SQL}), "_node_b" AS (SELECT * FROM "_node_x"), "_node_c" AS (SELECT DISTINCT * FROM "_node_x") SELECT `
    )).toBe(true);
    expect(node("j").result?.sql).toBe(sql);
  });

  it("embeds an upstream without a remembered composition byte for byte, next to a flat one", async () => {
    const presetSql = 'WITH "_node_z" AS (SELECT 1 AS estado) SELECT * FROM "_node_z"';
    setGraph(
      [
        makeNode("l", "sql", { query: "SELECT 1 AS estado" } as NodeConfig, {
          status: "success",
          result: makeResult(presetSql),
        }),
        successfulSource("s"),
        makeNode("r", "controls", { controls: [] } as NodeConfig),
        makeNode("j", "join", { joinType: "INNER", leftColumn: "estado", rightColumn: "estado" } as NodeConfig),
      ],
      [edge("s", "r"), edge("l", "j", 0), edge("r", "j", 1)]
    );

    await dagStoreApi.getState().executeNode("r");
    await dagStoreApi.getState().executeNode("j");

    expect(lastSentSql()).toBe(
      `WITH "_node_l" AS (${presetSql}), "_node_s" AS (${UPSTREAM_SQL}), "_node_r" AS (SELECT * FROM "_node_s") ` +
        `SELECT "_node_l"."estado" FROM "_node_l" INNER JOIN "_node_r" ON "_node_l"."estado" = "_node_r"."estado"`
    );
  });

  it("falls back to the full text when an upstream result was replaced from outside", async () => {
    const restoredSql = 'WITH "_node_a" AS (SELECT 2 AS estado) SELECT * FROM "_node_a"';
    setGraph(
      [
        successfulSource("a"),
        makeNode("b", "controls", { controls: [] } as NodeConfig),
        makeNode("c", "distinct", {} as NodeConfig),
      ],
      [edge("a", "b"), edge("b", "c")]
    );

    await dagStoreApi.getState().executeNode("b");
    dagStoreApi.setState((state) => ({
      nodes: { ...state.nodes, b: { ...state.nodes.b, result: makeResult(restoredSql) } },
    }));
    await dagStoreApi.getState().executeNode("c");

    expect(lastSentSql()).toBe(`WITH "_node_b" AS (${restoredSql}) SELECT DISTINCT * FROM "_node_b"`);
  });

  it.each([
    {
      label: "WITH",
      query: "WITH t AS (SELECT * FROM input) SELECT * FROM t",
      body: 'WITH t AS (SELECT * FROM "_node_a") SELECT * FROM t',
    },
    {
      label: "WITH RECURSIVE",
      query: "WITH RECURSIVE r AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM r WHERE n < 3) SELECT * FROM r, input",
      body: 'WITH RECURSIVE r AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM r WHERE n < 3) SELECT * FROM r, "_node_a"',
    },
    {
      label: "a leading comment",
      query: "-- my step\nWITH t AS (SELECT * FROM input) SELECT * FROM t",
      body: '-- my step\nWITH t AS (SELECT * FROM "_node_a") SELECT * FROM t',
    },
    {
      label: "lower-case with",
      query: "with t as (select * from input) select * from t",
      body: 'with t as (select * from "_node_a") select * from t',
    },
    {
      label: "a MATERIALIZED definition",
      query: "WITH t AS MATERIALIZED (SELECT * FROM input) SELECT * FROM t",
      body: 'WITH t AS MATERIALIZED (SELECT * FROM "_node_a") SELECT * FROM t',
    },
    {
      label: "a trailing line comment without newline",
      query: "WITH t AS (SELECT * FROM input) SELECT * FROM t -- last line",
      body: 'WITH t AS (SELECT * FROM "_node_a") SELECT * FROM t -- last line',
    },
    {
      label: "a definition named like a table an earlier step reads",
      query: "WITH ventas AS (SELECT * FROM input WHERE estado = 'Jalisco') SELECT * FROM ventas",
      body: 'WITH ventas AS (SELECT * FROM "_node_a" WHERE estado = \'Jalisco\') SELECT * FROM ventas',
    },
  ])("wraps a step whose own SQL starts with $label in a sub-query", async ({ query, body }) => {
    const wrapped = `WITH "_node_a" AS (${UPSTREAM_SQL}) SELECT * FROM (${body}\n) AS "_step"`;
    setGraph(
      [successfulSource("a"), sqlStep("s", query), makeNode("d", "distinct", {} as NodeConfig)],
      [edge("a", "s"), edge("s", "d")]
    );

    await dagStoreApi.getState().executeNode("s");
    expect(lastSentSql()).toBe(wrapped);
    expect(node("s").result?.sql).toBe(wrapped);

    // As an upstream the wrapped step keeps its newline before the closing parenthesis.
    await dagStoreApi.getState().executeNode("d");
    expect(lastSentSql()).toBe(
      `WITH "_node_a" AS (${UPSTREAM_SQL}), "_node_s" AS (${body}\n) SELECT DISTINCT * FROM "_node_s"`
    );
  });

  it("declares a WITH step without inputs, which is not wrapped, as before", async () => {
    const query = "WITH t AS (SELECT 1 AS estado) SELECT * FROM t";
    setGraph([sqlStep("s", query), makeNode("d", "distinct", {} as NodeConfig)], [edge("s", "d")]);

    await dagStoreApi.getState().executeNode("s");
    expect(lastSentSql()).toBe(query);
    await dagStoreApi.getState().executeNode("d");
    expect(lastSentSql()).toBe(`WITH "_node_s" AS (${query}) SELECT DISTINCT * FROM "_node_s"`);
  });

  it.each([
    { label: "blank characters", prefix: " ".repeat(20) + "\n".repeat(10) },
    { label: "block comments", prefix: "/* note */ ".repeat(28) },
  ])("composes quickly when a step's own SQL starts with many $label and no WITH", async ({ prefix }) => {
    const query = `${prefix}SELECT * FROM input`;
    setGraph([successfulSource("a"), sqlStep("s", query)], [edge("a", "s")]);

    const started = performance.now();
    await dagStoreApi.getState().executeNode("s");

    expect(performance.now() - started).toBeLessThan(500);
    expect(node("s").status).toBe("success");
    expect(lastSentSql()).toBe(`WITH "_node_a" AS (${UPSTREAM_SQL}) ${prefix}SELECT * FROM "_node_a"`);
  });

  it("forgets the composition of a step once it leaves the graph", async () => {
    setGraph(
      [
        successfulSource("a"),
        makeNode("b", "controls", { controls: [] } as NodeConfig),
        makeNode("c", "distinct", {} as NodeConfig),
      ],
      [edge("a", "b"), edge("b", "c")]
    );
    await dagStoreApi.getState().executeNode("b");
    const removed = dagStoreApi.getState();
    const bSql = removed.nodes.b.result?.sql;

    setGraph([successfulSource("a"), makeNode("c", "distinct", {} as NodeConfig)], [edge("a", "c")]);
    await dagStoreApi.getState().executeNode("c");
    setGraph(Object.values(removed.nodes), removed.edges);
    await dagStoreApi.getState().executeNode("c");

    expect(lastSentSql()).toBe(`WITH "_node_b" AS (${bSql}) SELECT DISTINCT * FROM "_node_b"`);
  });
});
