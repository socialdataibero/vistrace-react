import { createStore, useStore } from "@/lib/createStore";
import { v4 as uuidv4 } from "uuid";
import { ColumnInfo, FromConfig, GroupConfig, JavaScriptConfig, JoinConfig, NodeType, NodeConfig, QueryResult, SQLConfig } from "@/types/nodes";
import { DAGNode, DAGEdge, ExecutionContext } from "@/engine/types";
import { topologicalSortRecord, getDownstreamNodes, getUpstreamNodes } from "@/engine/dag";
import { getExecutor } from "@/engine/executor";
import { executeQueryLimited, importTableData } from "@/db/duckdb";
import { applyColumnSemanticsToColumns } from "@/lib/columnSemantics";
import { dataStoreApi } from "@/stores/dataStore";

interface DAGState {
  nodes: Record<string, DAGNode>;
  edges: DAGEdge[];

  addNode: (type: NodeType, config: NodeConfig, pageId: string) => string;
  removeNode: (nodeId: string) => void;
  updateNodeConfig: (
    nodeId: string,
    config: Partial<NodeConfig>,
    options?: { autoExecute?: boolean }
  ) => void;
  addEdge: (fromNodeId: string, toNodeId: string, toInputIndex?: number) => string | null;
  removeEdge: (edgeId: string) => void;
  executeNode: (nodeId: string) => Promise<void>;
  executeAll: () => Promise<void>;
  executeDirty: (nodeId: string) => Promise<void>;
  getNodeResult: (nodeId: string) => QueryResult | null;
  getUpstreamNodeIds: (nodeId: string) => string[];
}

function resetNodeExecutionState(nodeId: string, state: DAGState) {
  return {
    nodes: {
      ...state.nodes,
      [nodeId]: {
        ...state.nodes[nodeId],
        status: "idle" as const,
        error: undefined,
        result: null,
      },
    },
  };
}

function resetDirtySubgraph(nodeId: string, state: DAGState, configPatch: Partial<NodeConfig>) {
  const dirtyIds = new Set<string>([nodeId]);
  getDownstreamNodes(nodeId, state.edges).forEach((id) => dirtyIds.add(id));

  const nodes = { ...state.nodes };
  dirtyIds.forEach((dirtyId) => {
    const existing = nodes[dirtyId];
    if (!existing) return;
    nodes[dirtyId] = {
      ...existing,
      status: "idle",
      error: undefined,
      result: null,
    };
  });

  nodes[nodeId] = {
    ...nodes[nodeId],
    config: { ...nodes[nodeId].config, ...configPatch } as NodeConfig,
  };

  return nodes;
}

function inferJavaScriptColumnType(values: unknown[]): string {
  const sample = values.find((value) => value !== null && value !== undefined);
  if (sample === undefined) return "VARCHAR";
  if (typeof sample === "boolean") return "BOOLEAN";
  if (typeof sample === "number") return Number.isInteger(sample) ? "INTEGER" : "DOUBLE";
  if (typeof sample === "string") return "VARCHAR";
  return "JSON";
}

function normalizeJavaScriptRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new Error("JavaScript nodes must return an array of objects.");
  }

  return value.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`JavaScript row ${index + 1} is not an object.`);
    }
    return row as Record<string, unknown>;
  });
}

function inferJavaScriptColumns(rows: Record<string, unknown>[]): ColumnInfo[] {
  const columnNames = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return applyColumnSemanticsToColumns(
    columnNames.map((name) => ({
      name,
      type: inferJavaScriptColumnType(rows.map((row) => row[name])),
      nullable: rows.some((row) => row[name] === null || row[name] === undefined),
    }))
  );
}

interface CteDefinition {
  name: string;
  sql: string;
}

// How each step's query was composed, so downstream steps can declare its
// ancestors in one flat WITH list instead of nesting the full text. Not part
// of the store state and never persisted; an entry is only trusted while its
// `sql` still equals the node's `result.sql`.
const composedQueries = new Map<string, { sql: string; ctes: CteDefinition[]; body: string }>();

// Leading whitespace and SQL comments, then WITH. Each alternative consumes a
// single unambiguous token so a long prefix without WITH fails in linear time
// (no catastrophic backtracking).
const LEADING_WITH = /^(?:\s|--[^\n]*(?:\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*WITH\b/i;

// A step whose own SQL starts with WITH is wrapped, not merged into our list:
// the names of its own WITH must stay in an inner scope, or one named like a
// table an ancestor reads would capture that read (a Binder Error when it is
// MATERIALIZED, wrong rows when the text is later nested as a definition).
// The newline keeps a trailing line comment from swallowing the parenthesis;
// executeNode adds it too when such a step is declared as an upstream.
function composeWithDefinitions(defs: CteDefinition[], sql: string): string {
  if (defs.length === 0) return sql;
  const list = defs.map((def) => `"${def.name}" AS (${def.sql})`).join(", ");
  if (!LEADING_WITH.test(sql)) return `WITH ${list} ${sql}`;
  return `WITH ${list} SELECT * FROM (${sql}\n) AS "_step"`;
}

const dagStore = createStore<DAGState>((set, get) => ({
  nodes: {},
  edges: [],

  addNode: (type, config, pageId) => {
    const id = uuidv4();
    const node: DAGNode = {
      id,
      type,
      config,
      inputIds: [],
      result: null,
      status: "idle",
      pageId,
    };
    set((state) => ({
      nodes: { ...state.nodes, [id]: node },
    }));
    return id;
  },

  removeNode: (nodeId) => {
    set((state) => {
      const rest = { ...state.nodes };
      delete rest[nodeId];
      return {
        nodes: rest,
        edges: state.edges.filter(
          (e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId
        ),
      };
    });
  },

  updateNodeConfig: (nodeId, configPatch, options) => {
    const node = get().nodes[nodeId];
    if (!node) return;
    const autoExecute = options?.autoExecute ?? true;

    set((state) => ({
      nodes: autoExecute
        ? {
            ...state.nodes,
            [nodeId]: {
              ...state.nodes[nodeId],
              config: { ...state.nodes[nodeId].config, ...configPatch } as NodeConfig,
            },
          }
        : resetDirtySubgraph(nodeId, state, configPatch),
    }));

    if (autoExecute) {
      void get().executeDirty(nodeId);
    }
  },

  addEdge: (fromNodeId, toNodeId, toInputIndex = 0) => {
    const { nodes, edges } = get();
    if (!nodes[fromNodeId] || !nodes[toNodeId]) return null;
    if (fromNodeId === toNodeId) return null;

    const downstream = getDownstreamNodes(toNodeId, edges);
    if (downstream.has(fromNodeId)) return null;

    const existingEdge = edges.find(
      (e) => e.toNodeId === toNodeId && e.toInputIndex === toInputIndex
    );

    const edgeId = uuidv4();
    const newEdge: DAGEdge = { id: edgeId, fromNodeId, toNodeId, toInputIndex };

    set((state) => {
      const filteredEdges = existingEdge
        ? state.edges.filter((e) => e.id !== existingEdge.id)
        : state.edges;
      const updatedEdges = [...filteredEdges, newEdge];

      return {
        edges: updatedEdges,
        nodes: {
          ...state.nodes,
          [toNodeId]: {
            ...state.nodes[toNodeId],
            inputIds: getUpstreamNodes(toNodeId, updatedEdges),
          },
        },
      };
    });

    get().executeDirty(toNodeId);
    return edgeId;
  },

  removeEdge: (edgeId) => {
    const edge = get().edges.find((e) => e.id === edgeId);
    if (!edge) return;

    set((state) => ({
      edges: state.edges.filter((e) => e.id !== edgeId),
    }));

    get().executeDirty(edge.toNodeId);
  },

  executeNode: async (nodeId: string) => {
    const node = get().nodes[nodeId];
    if (!node) return;
    const state = get();
    const upstreamIds = getUpstreamNodes(nodeId, state.edges);
    const requiredInputs =
      node.type === "join"
        ? 2
        : ["group", "table", "chart", "distinct", "controls"].includes(node.type)
          ? 1
          : 0;

    if (node.type === "from") {
      const tableName = (node.config as FromConfig).tableName?.trim();
      if (!tableName) {
        set((currentState) => resetNodeExecutionState(nodeId, currentState));
        return;
      }

      const loadedTableNames = new Set(
        dataStoreApi.getState().tables.map((table) => table.name)
      );

      if (!loadedTableNames.has(tableName)) {
        set((currentState) => resetNodeExecutionState(nodeId, currentState));
        return;
      }
    }

    if (node.type === "sql" && !((node.config as SQLConfig).query || "").trim()) {
      set((currentState) => resetNodeExecutionState(nodeId, currentState));
      return;
    }

    if (node.type === "group") {
      const config = node.config as GroupConfig;
      const validAggregationCount =
        config.aggregations?.filter((aggregation) => aggregation.function && aggregation.column).length ?? 0;
      const hasOperation =
        (config.groupByColumns?.length ?? 0) > 0 ||
        validAggregationCount > 0;
      const configVersion = config.configVersion ?? 0;
      const lastRunVersion = config.lastRunVersion ?? 0;

      if (!hasOperation || lastRunVersion < configVersion) {
        set((currentState) => resetNodeExecutionState(nodeId, currentState));
        return;
      }
    }

    if (node.type === "join") {
      const config = node.config as JoinConfig;
      const hasJoinColumns = Boolean(config.leftColumn?.trim() && config.rightColumn?.trim());
      const configVersion = config.configVersion ?? 0;
      const lastRunVersion = config.lastRunVersion ?? 0;

      if (!hasJoinColumns || lastRunVersion < configVersion) {
        set((currentState) => resetNodeExecutionState(nodeId, currentState));
        return;
      }
    }

    if (upstreamIds.length < requiredInputs) {
      set((currentState) => resetNodeExecutionState(nodeId, currentState));
      return;
    }

    if (
      requiredInputs > 0 &&
      upstreamIds.some((upstreamId) => {
        const upstreamNode = state.nodes[upstreamId];
        return !upstreamNode || upstreamNode.status !== "success" || !upstreamNode.result;
      })
    ) {
      set((currentState) => resetNodeExecutionState(nodeId, currentState));
      return;
    }

    set((state) => ({
      nodes: {
        ...state.nodes,
        [nodeId]: { ...state.nodes[nodeId], status: "running" as const, error: undefined },
      },
    }));

    try {
      if (node.type === "javascript") {
        if (upstreamIds.length === 0) {
          throw new Error('Connect a table first. The variable "input" is only available when this JavaScript node has an upstream connection.');
        }

        const upstreamResult = get().nodes[upstreamIds[0]]?.result;
        if (!upstreamResult) {
          throw new Error("Upstream node has no results.");
        }

        const code = ((node.config as JavaScriptConfig).code || "").trim();
        if (!code) {
          throw new Error("No JavaScript code provided.");
        }

        const fn = new Function("input", code);
        const rawOutput = fn(upstreamResult.rows);
        const rows = normalizeJavaScriptRows(rawOutput);
        const columns = inferJavaScriptColumns(rows);
        const tableName = `_node_${nodeId}_js`;
        const imported = await importTableData(tableName, rows, columns);
        const sql = `SELECT * FROM "${tableName}"`;

        set((state) => ({
          nodes: {
            ...state.nodes,
            [nodeId]: {
              ...state.nodes[nodeId],
              result: {
                columns: imported.columns,
                rows,
                totalRows: rows.length,
                sql,
              },
              status: "success" as const,
              error: undefined,
            },
          },
        }));
        return;
      }

      const executor = getExecutor(node.type);
      const context: ExecutionContext = {
        executeQuery: executeQueryLimited,
        getNodeResult: (id) => get().nodes[id]?.result || null,
        getNodeConfig: (id) => get().nodes[id]?.config,
        getNodeType: (id) => get().nodes[id]?.type,
        getUpstreamNodes: (id) => getUpstreamNodes(id, get().edges),
      };

      const sql = await executor(node, context);

      if (!sql) {
        set((state) => ({
          nodes: {
            ...state.nodes,
            [nodeId]: { ...state.nodes[nodeId], result: null, status: "success" as const, error: undefined },
          },
        }));
        return;
      }

      const { nodes, edges } = get();
      const executionUpstreamIds = getUpstreamNodes(nodeId, edges);
      const ctes: CteDefinition[] = [];
      const addCte = (def: CteDefinition) => {
        if (!ctes.some((existing) => existing.name === def.name)) ctes.push(def);
      };

      for (const upId of executionUpstreamIds) {
        const upNode = nodes[upId];
        if (upNode?.result?.sql) {
          const entry = composedQueries.get(upId);
          if (entry && entry.sql === upNode.result.sql) {
            entry.ctes.forEach(addCte);
            const wrapped = entry.ctes.length > 0 && LEADING_WITH.test(entry.body);
            addCte({ name: `_node_${upId}`, sql: wrapped ? `${entry.body}\n` : entry.body });
          } else {
            addCte({ name: `_node_${upId}`, sql: upNode.result.sql });
          }
        }
      }

      for (const id of composedQueries.keys()) if (!nodes[id]) composedQueries.delete(id);
      const fullSql = composeWithDefinitions(ctes, sql);
      composedQueries.set(nodeId, { sql: fullSql, ctes, body: sql });

      const result = await executeQueryLimited(fullSql);

      set((state) => ({
        nodes: {
          ...state.nodes,
          [nodeId]: {
            ...state.nodes[nodeId],
            // Persist the fully expanded SQL so downstream nodes can reuse
            // transitive dependencies without losing upstream CTEs.
            result: { ...result, sql: fullSql },
            status: "success" as const,
            error: undefined,
          },
        },
      }));
    } catch (err) {
      set((state) => ({
        nodes: {
          ...state.nodes,
          [nodeId]: {
            ...state.nodes[nodeId],
            result: null,
            status: "error" as const,
            error: String(err),
          },
        },
      }));
    }
  },

  executeDirty: async (nodeId: string) => {
    const { nodes, edges } = get();
    const dirty = new Set<string>([nodeId]);
    const downstream = getDownstreamNodes(nodeId, edges);
    downstream.forEach((id) => dirty.add(id));

    const sorted = topologicalSortRecord(nodes, edges).filter((id) =>
      dirty.has(id)
    );

    for (const id of sorted) {
      await get().executeNode(id);
    }
  },

  executeAll: async () => {
    const { nodes, edges } = get();
    const sorted = topologicalSortRecord(nodes, edges);
    for (const id of sorted) {
      await get().executeNode(id);
    }
  },

  getNodeResult: (nodeId) => {
    return get().nodes[nodeId]?.result || null;
  },

  getUpstreamNodeIds: (nodeId) => {
    return getUpstreamNodes(nodeId, get().edges);
  },
}));

export function useDagStore<S>(selector: (state: DAGState) => S): S {
  return useStore(dagStore, selector);
}

// Direct access for outside React (e.g., setTimeout callbacks)
export const dagStoreApi = dagStore;

// Expose for debugging in dev
if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
  (window as unknown as Record<string, unknown>).__dagStore = dagStore;
}
