import { v4 as uuidv4 } from "uuid";
import { t, tp } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import { DAGEdge, DAGNode } from "@/engine/types";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import { CODE_CHART_CONFIG, CODE_CHART_VARIANT, isCodeChartConfig, isCodeChartNode } from "@/lib/nodeKinds";
import { DataTable } from "@/types/data";
import {
  AggregationConfig,
  ChartConfig,
  ChartType,
  ColumnFilter,
  ControlDefinition,
  ControlsConfig,
  DistinctConfig,
  FromConfig,
  GroupConfig,
  JavaScriptConfig,
  JoinConfig,
  NodeConfig,
  NodeType,
  SQLConfig,
  TableDisplayConfig,
} from "@/types/nodes";

export interface AIGraphNode {
  id: string;
  type: NodeType;
  config: NodeConfig;
  /** Real id of the existing code chart whose code this node replaces. */
  replaces?: string;
}

export interface AIGraphEdge {
  from: string;
  to: string;
  toInputIndex: number;
}

export interface AIGraphPlan {
  summary: string;
  nodes: AIGraphNode[];
  edges: AIGraphEdge[];
  focusNodeId?: string;
  warnings: string[];
}

export interface AIGraphContextNode {
  ref: string;
  nodeId: string;
  type: NodeType;
  status: DAGNode["status"];
  summary: string;
  columns: string[];
  kind?: "code-chart";
  /** Code charts only: the step that feeds the chart's first input. */
  inputNodeId?: string;
}

const SUPPORTED_NODE_TYPES: NodeType[] = [
  "from",
  "sql",
  "group",
  "join",
  "chart",
  "table",
  "distinct",
  "javascript",
  "controls",
];

const SUPPORTED_AGGREGATIONS: AggregationConfig["function"][] = ["COUNT", "SUM", "AVG", "MIN", "MAX"];
const SUPPORTED_JOIN_TYPES: JoinConfig["joinType"][] = ["INNER", "LEFT", "RIGHT", "FULL"];
const SUPPORTED_FILTER_OPERATORS: ColumnFilter["operator"][] = [
  "=",
  "!=",
  ">",
  "<",
  ">=",
  "<=",
  "IN",
  "NOT IN",
  "LIKE",
  "BETWEEN",
];
const SUPPORTED_CHART_TYPES: ChartType[] = [
  "bar",
  "line",
  "scatter",
  "area",
  "pie",
  "histogram",
  "heatmap",
  "box",
  "dot",
  "barY",
  "barX",
  "stackedBar",
  "waffle",
  "waterfall",
  "treemap",
  "grid",
  "link",
  "choropleth",
  "geoPoint",
  "spike",
  "sankey",
];
const SUPPORTED_CONTROL_TYPES: ControlDefinition["type"][] = ["dropdown", "slider", "date", "text"];
const SUPPORTED_AI_CHART_VARIANTS = new Map(
  CHART_CATALOG
    .filter((entry) => entry.supported && entry.chartType)
    .map((entry) => [entry.id, entry])
);

const CHART_TYPE_ALIASES: Record<string, ChartType> = {
  area: "area",
  areachart: "area",
  bar: "bar",
  bars: "barX",
  barx: "barX",
  bary: "barY",
  box: "box",
  boxplot: "box",
  bubble: "scatter",
  bubbles: "scatter",
  column: "bar",
  columns: "bar",
  dot: "dot",
  dotplot: "dot",
  heatmap: "heatmap",
  histogram: "histogram",
  line: "line",
  linechart: "line",
  pie: "pie",
  scatter: "scatter",
  scatterplot: "scatter",
  stacked: "stackedBar",
  stackedbar: "stackedBar",
  temporal: "line",
  treemap: "treemap",
  waffle: "waffle",
  waterfall: "waterfall",
  link: "link",
  linkchart: "link",
  cartogram: "grid",
  grid: "grid",
  gridcartogram: "grid",
  map: "geoPoint",
  geomap: "geoPoint",
  dotmap: "geoPoint",
  bubblemap: "geoPoint",
  spike: "spike",
  spikemap: "spike",
  choropleth: "choropleth",
  sankey: "sankey",
  sankeydiagram: "sankey",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function coerceString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function coerceBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return undefined;
}

function coerceStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(coerceString)
    .filter((entry): entry is string => Boolean(entry));
}

function normalizeNodeReference(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function buildContextNodeRefSegment(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || "node";
}

/** The first `max` UTF-16 units of `text`, without leaving half of a surrogate pair at the end. */
function sliceWhole(text: string, max: number): string {
  if (text.length <= max) return text;
  const code = text.charCodeAt(max - 1);
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 1 : max);
}

function summarizeCodeChart(config: ChartConfig): string {
  const title = coerceString(config.title);
  if (title) return `code chart: ${sliceWhole(title.replace(/\r\n|[\r\n\u2028\u2029]/g, " "), 80)}`;
  const firstLine =
    typeof config.customCode === "string"
      ? config.customCode.split("\n").find((line) => line.trim().length > 0)?.trim()
      : undefined;
  return firstLine ? `code chart: ${sliceWhole(firstLine, 80)}` : "code chart";
}

function summarizeExistingNode(node: DAGNode): string {
  switch (node.type) {
    case "from": {
      const config = node.config as FromConfig;
      return config.tableName ? `source ${config.tableName}` : "source node";
    }
    case "sql": {
      const config = node.config as SQLConfig;
      const firstLine = config.query.split("\n").find((line) => line.trim().length > 0)?.trim();
      return firstLine ? `custom sql: ${firstLine.slice(0, 80)}` : "custom sql node";
    }
    case "group": {
      const config = node.config as GroupConfig;
      return config.groupByColumns.length > 0
        ? `group by ${config.groupByColumns.join(", ")} with summaries`
        : "group by + summarize node";
    }
    case "join":
      return "join tables node";
    case "chart": {
      const config = node.config as ChartConfig;
      if (isCodeChartConfig(config)) return summarizeCodeChart(config);
      return config.chartType ? `${config.chartType} chart` : "chart node";
    }
    case "table":
      return "view table";
    case "distinct":
      return "remove duplicates node";
    case "controls":
      return "interactive filter node";
    case "javascript":
      return "javascript node";
  }
}

export function buildAIGraphContextNodes(
  nodes: Record<string, DAGNode>,
  currentPageId: string,
  edges: DAGEdge[] = []
): AIGraphContextNode[] {
  const counters = new Map<string, number>();
  const firstInput = new Map<string, DAGEdge>();
  for (const edge of edges) {
    const current = firstInput.get(edge.toNodeId);
    if (!current || edge.toInputIndex < current.toInputIndex) firstInput.set(edge.toNodeId, edge);
  }

  return Object.values(nodes)
    .filter((node) => node.pageId === currentPageId)
    .map((node) => {
      const baseRef =
        node.type === "from"
          ? `from_${buildContextNodeRefSegment((node.config as FromConfig).tableName || "table")}`
          : buildContextNodeRefSegment(node.type);
      const nextCount = (counters.get(baseRef) ?? 0) + 1;
      counters.set(baseRef, nextCount);
      const ref = nextCount === 1 ? baseRef : `${baseRef}_${nextCount}`;

      const contextNode: AIGraphContextNode = {
        ref,
        nodeId: node.id,
        type: node.type,
        status: node.status,
        summary: summarizeExistingNode(node),
        columns: node.result?.columns.map((column) => column.name).slice(0, 10) ?? [],
      };
      if (isCodeChartNode(node)) {
        contextNode.kind = "code-chart";
        const inputNodeId = firstInput.get(node.id)?.fromNodeId;
        if (inputNodeId !== undefined) contextNode.inputNodeId = inputNodeId;
      }
      return contextNode;
    });
}

function normalizeTableName(rawName: unknown, tables: DataTable[]): string {
  const requested = coerceString(rawName);
  if (!requested) {
    return tables.length === 1 ? tables[0].name : "";
  }

  const exact = tables.find((table) => table.name === requested);
  if (exact) return exact.name;

  const lower = requested.toLowerCase();
  const caseInsensitive = tables.find((table) => table.name.toLowerCase() === lower);
  if (caseInsensitive) return caseInsensitive.name;

  if (tables.length === 1) {
    return tables[0].name;
  }

  return "";
}

function resolvePlanNodeId(reference: unknown, nodes: AIGraphNode[]): string | null {
  const ref = coerceString(reference);
  if (!ref) return null;

  const exact = nodes.find((node) => node.id === ref);
  if (exact) return exact.id;

  const lower = ref.toLowerCase();
  const caseInsensitive = nodes.find((node) => node.id.toLowerCase() === lower);
  if (caseInsensitive) return caseInsensitive.id;

  const normalizedRef = normalizeNodeReference(ref);
  const normalizedMatches = nodes.filter((node) => normalizeNodeReference(node.id) === normalizedRef);
  if (normalizedMatches.length === 1) return normalizedMatches[0].id;

  const typeMatches = nodes.filter((node) => normalizeNodeReference(node.type) === normalizedRef);
  if (typeMatches.length === 1) return typeMatches[0].id;

  return null;
}

function resolveExistingNodeId(reference: unknown, existingNodes: AIGraphContextNode[]): string | null {
  const ref = coerceString(reference);
  if (!ref) return null;

  const exact = existingNodes.find((node) => node.ref === ref || node.nodeId === ref);
  if (exact) return exact.nodeId;

  const lower = ref.toLowerCase();
  const caseInsensitive = existingNodes.find(
    (node) => node.ref.toLowerCase() === lower || node.nodeId.toLowerCase() === lower
  );
  if (caseInsensitive) return caseInsensitive.nodeId;

  // A code chart's summary carries free text (its title or code), so it never takes part in matching.
  const matchableSummary = (node: AIGraphContextNode) => (node.kind === "code-chart" ? "" : node.summary);

  const normalizedRef = normalizeNodeReference(ref);
  const normalizedMatches = existingNodes.filter(
    (node) =>
      normalizeNodeReference(node.ref) === normalizedRef ||
      (node.kind !== "code-chart" && normalizeNodeReference(node.summary) === normalizedRef)
  );
  if (normalizedMatches.length === 1) return normalizedMatches[0].nodeId;

  const fuzzyMatches = existingNodes.filter((node) => {
    const candidates = [node.ref, node.nodeId, matchableSummary(node), node.type]
      .map(normalizeNodeReference)
      .filter((candidate) => candidate.length > 0);

    return candidates.some(
      (candidate) => candidate.includes(normalizedRef) || normalizedRef.includes(candidate)
    );
  });
  if (fuzzyMatches.length === 1) return fuzzyMatches[0].nodeId;

  const typeMatches = existingNodes.filter((node) => normalizeNodeReference(node.type) === normalizedRef);
  if (typeMatches.length === 1) return typeMatches[0].nodeId;

  return null;
}

function addInferredEdge(
  edges: AIGraphEdge[],
  from: string,
  to: string,
  warnings: string[],
  toInputIndex = 0
): void {
  const exists = edges.some(
    (edge) => edge.from === from && edge.to === to && edge.toInputIndex === toInputIndex
  );

  if (exists || from === to) return;

  edges.push({ from, to, toInputIndex });
  warnings.push(t("ai.plan.inferredEdge", { from, to }));
}

/** One note for any number of connections to missing steps. */
function noteEdgeMissingSteps(warnings: string[]): void {
  const note = t("ai.plan.edgeMissingSteps");
  if (!warnings.includes(note)) warnings.push(note);
}

function inferMissingEdges(nodes: AIGraphNode[], edges: AIGraphEdge[], warnings: string[]): void {
  if (nodes.length < 2) return;

  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const incoming = edges.filter((edge) => edge.to === node.id);

    if (node.type === "from") continue;

    if (node.type === "join") {
      if (incoming.length === 0 && index >= 2) {
        addInferredEdge(edges, nodes[index - 2].id, node.id, warnings, 0);
        addInferredEdge(edges, nodes[index - 1].id, node.id, warnings, 1);
      } else if (incoming.length === 1 && index >= 1) {
        const missingInputIndex = incoming[0].toInputIndex === 0 ? 1 : 0;
        const fallbackSource = nodes
          .slice(0, index)
          .reverse()
          .find((candidate) => candidate.id !== incoming[0].from);
        if (fallbackSource) {
          addInferredEdge(edges, fallbackSource.id, node.id, warnings, missingInputIndex);
        }
      }
      continue;
    }

    if (incoming.length > 0) continue;

    const upstreamCandidate = nodes
      .slice(0, index)
      .reverse()
      .find((candidate) => candidate.type !== "chart");

    if (upstreamCandidate) {
      addInferredEdge(edges, upstreamCandidate.id, node.id, warnings);
    }
  }
}

function normalizeFilter(record: Record<string, unknown>): ColumnFilter | null {
  const column = coerceString(record.column);
  const operatorRaw = coerceString(record.operator)?.toUpperCase();
  if (!column || !operatorRaw) return null;

  const operator = SUPPORTED_FILTER_OPERATORS.find((candidate) => candidate === operatorRaw);
  if (!operator) return null;

  let value: unknown = record.value;
  if (operator === "IN" || operator === "NOT IN") {
    value = coerceStringArray(record.value);
  } else if (operator === "BETWEEN" && Array.isArray(record.value) && record.value.length >= 2) {
    const start = coerceNumber(record.value[0]);
    const end = coerceNumber(record.value[1]);
    if (start === undefined || end === undefined) return null;
    value = [start, end];
  } else if (typeof value === "string") {
    value = value.trim();
  }

  return { column, operator, value };
}

function normalizeFromConfig(
  rawConfig: Record<string, unknown>,
  tables: DataTable[],
  warnings: string[]
): FromConfig {
  const tableName = normalizeTableName(rawConfig.tableName, tables);
  const selectedColumns = coerceStringArray(rawConfig.selectedColumns);
  const sortColumn = coerceString(rawConfig.sortColumn);
  const sortDirection = coerceString(rawConfig.sortDirection)?.toLowerCase() === "desc" ? "desc" : "asc";
  const filters = Array.isArray(rawConfig.filters)
    ? rawConfig.filters
        .map((entry) => (isRecord(entry) ? normalizeFilter(entry) : null))
        .filter((entry): entry is ColumnFilter => entry !== null)
    : [];

  if (!tableName && tables.length > 0) {
    warnings.push(t("ai.plan.noValidTable"));
  } else if (coerceString(rawConfig.tableName) && tableName && coerceString(rawConfig.tableName) !== tableName) {
    warnings.push(t("ai.plan.replacedTable", { table: tableName }));
  }

  return {
    tableName,
    filters,
    selectedColumns: selectedColumns.length > 0 ? selectedColumns : undefined,
    sortColumn,
    sortDirection: sortColumn ? sortDirection : undefined,
  };
}

interface SqlScan {
  /** False when the text ends inside a string, a quoted identifier, a dollar-quoted string or a block comment. */
  endsOutsideLiterals: boolean;
  /** `--` comments found outside literals, in order: [start, end) where end is the line break or the end of the text. */
  lineComments: Array<[number, number]>;
}

const SQL_WORD_CHAR = /[\p{L}\p{N}_$]/u;
const SQL_TAG_START = /[\p{L}_]/u;
const SQL_TAG_CHAR = /[\p{L}\p{N}_]/u;

function isSqlWordChar(char: string | undefined): boolean {
  return char !== undefined && SQL_WORD_CHAR.test(char);
}

/** The `$tag$` (or `$$`) that opens a dollar-quoted string at `index`, or null. */
function readDollarTag(query: string, index: number): string | null {
  if (query[index + 1] === "$") return "$$";
  if (!SQL_TAG_START.test(query[index + 1] ?? "")) return null;
  let end = index + 2;
  while (end < query.length && SQL_TAG_CHAR.test(query[end])) end += 1;
  return query[end] === "$" ? query.slice(index, end + 1) : null;
}

/** End (exclusive) of a quoted text opened at `index`; a doubled quote stays inside; -1 when it never closes. */
function skipQuoted(query: string, index: number, quote: string, backslashEscapes: boolean): number {
  let cursor = index + 1;
  while (cursor < query.length) {
    const char = query[cursor];
    if (backslashEscapes && char === "\\") {
      cursor += 2;
    } else if (char === quote) {
      if (query[cursor + 1] !== quote) return cursor + 1;
      cursor += 2;
    } else {
      cursor += 1;
    }
  }
  return -1;
}

/** End (exclusive) of a block comment opened at `index`, counting nested comments; -1 when it never closes. */
function skipBlockComment(query: string, index: number): number {
  let depth = 1;
  let cursor = index + 2;
  while (cursor < query.length) {
    if (query[cursor] === "/" && query[cursor + 1] === "*") {
      depth += 1;
      cursor += 2;
    } else if (query[cursor] === "*" && query[cursor + 1] === "/") {
      depth -= 1;
      cursor += 2;
      if (depth === 0) return cursor;
    } else {
      cursor += 1;
    }
  }
  return -1;
}

/**
 * Lexes a DuckDB query once: '…' with '' escapes, E'…' with backslash escapes, "…" identifiers,
 * $tag$…$tag$ strings, nested block comments and `--` line comments.
 */
function scanSql(query: string): SqlScan {
  const lineComments: Array<[number, number]> = [];
  let index = 0;
  while (index < query.length) {
    const char = query[index];
    const next = query[index + 1];
    let end = index + 1;
    if (char === "'" || char === '"') {
      end = skipQuoted(query, index, char, false);
    } else if ((char === "E" || char === "e") && next === "'" && !isSqlWordChar(query[index - 1])) {
      end = skipQuoted(query, index + 1, "'", true);
    } else if (char === "$" && !isSqlWordChar(query[index - 1])) {
      const tag = readDollarTag(query, index);
      if (tag) {
        const close = query.indexOf(tag, index + tag.length);
        end = close === -1 ? -1 : close + tag.length;
      }
    } else if (char === "/" && next === "*") {
      end = skipBlockComment(query, index);
    } else if (char === "-" && next === "-") {
      const lineEnd = query.indexOf("\n", index);
      end = lineEnd === -1 ? query.length : lineEnd;
      lineComments.push([index, end]);
    } else if (isSqlWordChar(char)) {
      // Skip the rest of a word so `x$y` or `name'` never opens a literal in the middle of it.
      while (end < query.length && isSqlWordChar(query[end]) && query[end] !== "$") end += 1;
    }
    if (end === -1) return { endsOutsideLiterals: false, lineComments };
    index = end;
  }
  return { endsOutsideLiterals: true, lineComments };
}

function isSqlEndingChar(char: string): boolean {
  return char === ";" || /\s/.test(char);
}

/**
 * Removes trailing semicolons, whitespace and `--` comments: the step wraps the query in a subquery.
 * A query that ends inside a literal or a block comment is left as it is.
 */
function cleanSqlEnding(query: string): string {
  const { endsOutsideLiterals, lineComments } = scanSql(query);
  if (!endsOutsideLiterals) return query;

  let end = query.length;
  let commentIndex = lineComments.length - 1;
  for (;;) {
    while (end > 0 && isSqlEndingChar(query[end - 1])) end -= 1;
    while (commentIndex >= 0 && lineComments[commentIndex][0] >= end) commentIndex -= 1;
    // The last kept character lies inside a line comment that runs to the end: drop the comment.
    if (commentIndex >= 0 && end <= lineComments[commentIndex][1]) {
      end = lineComments[commentIndex][0];
      commentIndex -= 1;
      continue;
    }
    return query.slice(0, end);
  }
}

function normalizeSqlConfig(rawConfig: Record<string, unknown>): SQLConfig {
  const query = coerceString(rawConfig.query);
  const cleaned = query === undefined ? "" : cleanSqlEnding(query);
  return {
    query: cleaned || "SELECT * FROM input",
    autoRun: coerceBoolean(rawConfig.autoRun) ?? false,
  };
}

function normalizeGroupConfig(rawConfig: Record<string, unknown>): GroupConfig {
  const groupByColumns =
    coerceStringArray(rawConfig.groupByColumns).length > 0
      ? coerceStringArray(rawConfig.groupByColumns)
      : coerceStringArray(rawConfig.groupBy ?? rawConfig.dimensions ?? rawConfig.columns);
  const aggregations: AggregationConfig[] = [];

  const rawAggregations = Array.isArray(rawConfig.aggregations)
    ? rawConfig.aggregations
    : Array.isArray(rawConfig.aggregation)
      ? rawConfig.aggregation
      : isRecord(rawConfig.aggregation)
        ? [rawConfig.aggregation]
        : Array.isArray(rawConfig.measures)
          ? rawConfig.measures
          : [];

  if (rawAggregations.length > 0) {
    for (const entry of rawAggregations) {
      if (!isRecord(entry)) continue;
      const column = coerceString(entry.column ?? entry.field ?? entry.measure);
      const fn = coerceString(entry.function)?.toUpperCase();
      if (!column || !fn) continue;
      const functionName = SUPPORTED_AGGREGATIONS.find((candidate) => candidate === fn);
      if (!functionName) continue;

      aggregations.push({
        column,
        function: functionName,
        alias: coerceString(entry.alias),
      });
    }
  }

  return { groupByColumns, aggregations };
}

function normalizeJoinConfig(rawConfig: Record<string, unknown>): JoinConfig {
  const requestedJoin = coerceString(rawConfig.joinType)?.toUpperCase();
  const joinType =
    SUPPORTED_JOIN_TYPES.find((candidate) => candidate === requestedJoin) ?? "INNER";

  return {
    joinType,
    leftColumn: coerceString(rawConfig.leftColumn) ?? "",
    rightColumn: coerceString(rawConfig.rightColumn) ?? "",
  };
}

function inferChartCatalogId(chartType: ChartType | undefined, rawConfig: Record<string, unknown>): string | undefined {
  if (!chartType) return undefined;

  switch (chartType) {
    case "bar":
      return coerceString(rawConfig.facetColumn ?? rawConfig.facet) ? "grouped-bar" : "vertical-bar";
    case "barX":
      return "horizontal-bar";
    case "line":
      return coerceString(rawConfig.colorColumn ?? rawConfig.color ?? rawConfig.seriesColumn)
        ? "multi-series-line"
        : "line-chart";
    case "area":
      return "area-chart";
    case "scatter":
      if (coerceString(rawConfig.sizeColumn ?? rawConfig.size)) return "bubble-chart";
      if (coerceString(rawConfig.colorColumn ?? rawConfig.color ?? rawConfig.seriesColumn)) return "color-scatterplot";
      return "scatterplot";
    case "dot":
      return "dot-comparison";
    case "histogram":
      return coerceString(rawConfig.facetColumn ?? rawConfig.facet) ? "faceted-dodge" : "histogram";
    case "box":
      return "box-plot";
    case "stackedBar":
      return "stacked-bar";
    case "waffle":
      return "waffle-chart";
    case "waterfall":
      return "waterfall-chart";
    case "treemap":
      return "treemap";
    case "grid":
      return "grid-cartogram";
    case "link":
      return "link-chart";
    case "choropleth":
      return "world-choropleth";
    case "geoPoint":
      return "dot-map";
    case "spike":
      return "spike-map";
    case "sankey":
      return "sankey-diagram";
    default:
      return undefined;
  }
}

const CODE_CHART_LONG_CHARS = 20000;

function isRawCodeChartConfig(rawConfig: Record<string, unknown>): boolean {
  return (
    rawConfig.variant === CODE_CHART_VARIANT ||
    rawConfig.chartVariant === CODE_CHART_VARIANT ||
    coerceString(rawConfig.customCode) !== undefined
  );
}

function isBlankInLine(char: string): boolean {
  return char !== "\n" && /\s/.test(char);
}

/** Removes blank lines at the start and the end; everything in between stays as written. */
function trimBlankLines(code: string): string {
  let start = 0;
  for (let index = 0; index < code.length; index += 1) {
    if (code[index] === "\n") start = index + 1;
    else if (!isBlankInLine(code[index])) break;
  }
  let last = code.length - 1;
  while (last >= start && /\s/.test(code[last])) last -= 1;
  if (last < start) return "";
  const lineBreak = code.indexOf("\n", last + 1);
  if (lineBreak === -1) return code.slice(start);
  return code.slice(start, code[lineBreak - 1] === "\r" && lineBreak - 1 > last ? lineBreak - 1 : lineBreak);
}

const JS_WORD_CHAR = /[\p{L}\p{N}_$]/u;
// Characters (and words) after which a `/` starts a regular expression instead of a division.
const REGEX_AFTER_CHARS = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);
const REGEX_AFTER_WORDS = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);

function isJsWordChar(char: string | undefined): boolean {
  return char !== undefined && JS_WORD_CHAR.test(char);
}

/**
 * The code with the text of comments, strings, template literals and regular expressions replaced by spaces
 * (line breaks kept), so every index still points at the same character. Quotes, slashes and the `${…}`
 * parts of templates stay as code.
 */
function blankJsNonCode(code: string): string {
  const chars = code.split("");
  const length = code.length;
  const blank = (from: number, to: number) => {
    for (let index = from; index < to; index += 1) if (chars[index] !== "\n") chars[index] = " ";
  };
  // One entry per open `${`: how many `{` are open inside it.
  const templateDepths: number[] = [];
  // Returns the index after the template text that starts at `from`.
  const skipTemplateText = (from: number): number => {
    let cursor = from;
    while (cursor < length) {
      const char = code[cursor];
      if (char === "\\") {
        cursor += 2;
      } else if (char === "`") {
        blank(from, cursor);
        return cursor + 1;
      } else if (char === "$" && code[cursor + 1] === "{") {
        blank(from, cursor);
        templateDepths.push(0);
        return cursor + 2;
      } else {
        cursor += 1;
      }
    }
    blank(from, length);
    return length;
  };
  const regexAllowed = (previous: number): boolean => {
    const char = previous < 0 ? "" : code[previous];
    if (REGEX_AFTER_CHARS.has(char)) return true;
    if (!isJsWordChar(char)) return false;
    let start = previous;
    while (start > 0 && previous - start < 12 && isJsWordChar(code[start - 1])) start -= 1;
    return REGEX_AFTER_WORDS.has(code.slice(start, previous + 1));
  };

  // Index of the last code character that is not whitespace; -1 before any.
  let previous = -1;
  // A `/` before this index never starts a regular expression (a failed attempt already looked there).
  let noRegexBefore = 0;
  let index = 0;
  while (index < length) {
    const char = code[index];
    const next = code[index + 1];
    if (char === "/" && next === "/") {
      const lineEnd = code.indexOf("\n", index);
      const stop = lineEnd === -1 ? length : lineEnd;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === "/" && next === "*") {
      const close = code.indexOf("*/", index + 2);
      const stop = close === -1 ? length : close + 2;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === "'" || char === '"') {
      let cursor = index + 1;
      while (cursor < length && code[cursor] !== char && code[cursor] !== "\n") cursor += code[cursor] === "\\" ? 2 : 1;
      cursor = Math.min(cursor, length);
      blank(index + 1, cursor);
      previous = index;
      index = code[cursor] === char ? cursor + 1 : cursor;
      continue;
    }
    if (char === "`") {
      previous = index;
      index = skipTemplateText(index + 1);
      continue;
    }
    if (char === "/" && index >= noRegexBefore && regexAllowed(previous)) {
      let cursor = index + 1;
      let inClass = false;
      while (cursor < length && code[cursor] !== "\n") {
        const inner = code[cursor];
        if (inner === "\\") {
          cursor += 2;
          continue;
        }
        if (inner === "[") inClass = true;
        else if (inner === "]") inClass = false;
        else if (inner === "/" && !inClass) break;
        cursor += 1;
      }
      if (cursor < length && code[cursor] === "/") {
        blank(index + 1, cursor);
        previous = cursor;
        index = cursor + 1;
        continue;
      }
      noRegexBefore = cursor;
    }
    if (char === "{" && templateDepths.length > 0) {
      templateDepths[templateDepths.length - 1] += 1;
    } else if (char === "}" && templateDepths.length > 0) {
      if (templateDepths[templateDepths.length - 1] === 0) {
        templateDepths.pop();
        previous = index;
        index = skipTemplateText(index + 1);
        continue;
      }
      templateDepths[templateDepths.length - 1] -= 1;
    }
    if (!/\s/.test(char)) previous = index;
    index += 1;
  }
  return chars.join("");
}

const PALETTE_MUTATING_METHODS = new Set(["reverse", "sort", "push", "pop", "shift", "unshift", "splice", "fill"]);
const ASSIGNMENT_OPERATOR = /(?:\?\?|\|\||&&|\*\*|<<|>>>|>>|[-+*/%&|^])?=(?![=>])/y;
const OBJECT_ASSIGN_TO_PALETTE = /\bObject\s*\.\s*assign\s*\(\s*T(?![\p{L}\p{N}_$])/u;
const QUOTED_KEY = /^(["'])([\p{L}\p{N}_$]+)\1$/u;
const SERIE_ENTRY = /^serie\s*(?::\s*[\p{L}\p{N}_$]+\s*)?(=)?/u;

interface PaletteFindings {
  bareSerie: boolean;
  changesPalette: boolean;
}

function skipSpaces(text: string, index: number): number {
  let cursor = index;
  while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1;
  return cursor;
}

// Longest destructuring pattern that is looked at.
const DESTRUCTURING_MAX_CHARS = 2000;

/** True when the destructuring pattern that ends with `}` at `close` takes `serie` without a default. */
function destructuresBareSerie(code: string, close: number): boolean {
  let depth = 0;
  let open = close;
  const limit = Math.max(0, close - DESTRUCTURING_MAX_CHARS);
  for (; open >= limit; open -= 1) {
    if (code[open] === "}") depth += 1;
    else if (code[open] === "{") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (open < limit) return false;
  const pattern = code.slice(open + 1, close);
  if (pattern.includes("{")) return false;
  return pattern.split(",").some((entry) => {
    const match = SERIE_ENTRY.exec(entry.trim());
    return match !== null && match[1] === undefined;
  });
}

/**
 * Reads of `T.serie` without `??` or `||` right after them, and changes made to the palette `T`
 * (assignments, in-place array methods, `Object.assign(T…`). `code` must come from `blankJsNonCode`.
 */
function findPaletteProblems(code: string, original: string): PaletteFindings {
  const length = code.length;
  // Next `]` and next line break from every index, so bracket paths are read in constant time.
  const nextBracket = new Int32Array(length + 1);
  const nextLineBreak = new Int32Array(length + 1);
  nextBracket[length] = length;
  nextLineBreak[length] = length;
  for (let index = length - 1; index >= 0; index -= 1) {
    nextBracket[index] = code[index] === "]" ? index : nextBracket[index + 1];
    nextLineBreak[index] = code[index] === "\n" ? index : nextLineBreak[index + 1];
  }

  const findings: PaletteFindings = { bareSerie: false, changesPalette: OBJECT_ASSIGN_TO_PALETTE.test(code) };
  for (let index = code.indexOf("T"); index !== -1; index = code.indexOf("T", index + 1)) {
    const before = code[index - 1];
    if (isJsWordChar(before) || before === "." || isJsWordChar(code[index + 1])) continue;

    // The property path after `T`: `.a`, `?.a`, `[…]`, `?.[…]`.
    const segments: Array<{ name: string | null; end: number }> = [];
    let cursor = index + 1;
    for (;;) {
      let start = cursor;
      if (code[start] === "?" && code[start + 1] === ".") start += 2;
      else if (code[start] !== "." && code[start] !== "[") break;
      if (code[start] === ".") start += 1;
      if (code[start] === "[") {
        const close = nextBracket[start];
        if (close >= nextLineBreak[start]) break;
        const key = QUOTED_KEY.exec(original.slice(start + 1, close).trim());
        segments.push({ name: key ? key[2] : null, end: close + 1 });
        cursor = close + 1;
      } else if (isJsWordChar(code[start])) {
        let end = start;
        while (end < length && isJsWordChar(code[end])) end += 1;
        segments.push({ name: code.slice(start, end), end });
        cursor = end;
      } else {
        break;
      }
    }

    if (segments.length === 0) {
      // `{ serie } = T`
      let back = index - 1;
      while (back >= 0 && /\s/.test(code[back])) back -= 1;
      if (code[back] === "=" && !"=!<>+-*/%&|^?".includes(code[back - 1] ?? "")) {
        back -= 1;
        while (back >= 0 && /\s/.test(code[back])) back -= 1;
        if (code[back] === "}" && destructuresBareSerie(code, back)) findings.bareSerie = true;
      }
      continue;
    }

    if (segments[0].name === "serie") {
      const after = skipSpaces(code, segments[0].end);
      if (!code.startsWith("??", after) && !code.startsWith("||", after)) findings.bareSerie = true;
    }

    const afterPath = skipSpaces(code, cursor);
    ASSIGNMENT_OPERATOR.lastIndex = afterPath;
    const lastName = segments[segments.length - 1].name;
    if (
      ASSIGNMENT_OPERATOR.test(code) ||
      (segments.length >= 2 && lastName !== null && PALETTE_MUTATING_METHODS.has(lastName) && code[afterPath] === "(")
    ) {
      findings.changesPalette = true;
    }
    if (findings.bareSerie && findings.changesPalette) break;
  }
  return findings;
}

function normalizeCodeChartConfig(rawConfig: Record<string, unknown>, warnings: string[]): ChartConfig {
  const rawCode = coerceString(rawConfig.customCode) !== undefined ? rawConfig.customCode : rawConfig.code;
  const customCode = typeof rawCode === "string" ? trimBlankLines(rawCode) : "";
  const title = coerceString(rawConfig.title);

  if (customCode.trim().length === 0) {
    warnings.push(t("ai.plan.codeChartNoCode"));
  } else {
    if (customCode.length > CODE_CHART_LONG_CHARS) {
      warnings.push(t("ai.plan.codeChartLong", { count: formatInteger(customCode.length) }));
    }
    const problems = findPaletteProblems(blankJsNonCode(customCode), customCode);
    if (problems.bareSerie) warnings.push(t("ai.plan.codeChartBareSerie"));
    if (problems.changesPalette) warnings.push(t("ai.plan.codeChartAssignsPalette"));
  }

  return {
    ...CODE_CHART_CONFIG,
    ...(customCode.trim().length > 0 ? { customCode } : {}),
    ...(title ? { title } : {}),
  } as ChartConfig;
}

function normalizeChartConfig(rawConfig: Record<string, unknown>, warnings: string[]): ChartConfig {
  if (isRawCodeChartConfig(rawConfig)) return normalizeCodeChartConfig(rawConfig, warnings);

  const requestedChartType = coerceString(rawConfig.chartType);
  const normalizedChartKey = requestedChartType?.replace(/[\s_-]+/g, "").toLowerCase();
  const aliasedChartType = normalizedChartKey ? CHART_TYPE_ALIASES[normalizedChartKey] : undefined;
  const normalizedChartType =
    (requestedChartType && SUPPORTED_CHART_TYPES.find((candidate) => candidate === requestedChartType)) ||
    aliasedChartType;
  const requestedChartCatalogId = coerceString(rawConfig.chartCatalogId ?? rawConfig.chartVariant ?? rawConfig.variant);
  const requestedChartEntry = requestedChartCatalogId
    ? SUPPORTED_AI_CHART_VARIANTS.get(requestedChartCatalogId)
    : undefined;
  const chartType = requestedChartEntry?.chartType ?? normalizedChartType;
  const chartCatalogId = requestedChartEntry?.id ?? inferChartCatalogId(chartType, rawConfig);

  if (
    requestedChartType &&
    !SUPPORTED_CHART_TYPES.includes(requestedChartType as ChartType) &&
    !aliasedChartType
  ) {
    warnings.push(t("ai.plan.unsupportedChartType", { value: requestedChartType }));
  }
  if (requestedChartCatalogId && !requestedChartEntry) {
    warnings.push(t("ai.plan.unsupportedChartVariant", { value: requestedChartCatalogId }));
  }
  if (requestedChartEntry && normalizedChartType && requestedChartEntry.chartType !== normalizedChartType) {
    warnings.push(t("ai.plan.adjustedChartType", { type: String(requestedChartEntry.chartType), variant: requestedChartEntry.id ?? requestedChartCatalogId }));
  }

  return {
    chartType,
    chartCatalogId,
    xColumn: coerceString(rawConfig.xColumn ?? rawConfig.x ?? rawConfig.categoryColumn),
    yColumn: coerceString(rawConfig.yColumn ?? rawConfig.y ?? rawConfig.valueColumn),
    x2Column: coerceString(rawConfig.x2Column ?? rawConfig.x2 ?? rawConfig.endXColumn ?? rawConfig.destinationXColumn),
    y2Column: coerceString(rawConfig.y2Column ?? rawConfig.y2 ?? rawConfig.endYColumn ?? rawConfig.destinationYColumn),
    colorColumn: coerceString(rawConfig.colorColumn ?? rawConfig.color ?? rawConfig.seriesColumn),
    sizeColumn: coerceString(rawConfig.sizeColumn ?? rawConfig.size),
    lengthColumn: coerceString(rawConfig.lengthColumn ?? rawConfig.length ?? rawConfig.weightColumn),
    labelColumn: coerceString(rawConfig.labelColumn ?? rawConfig.label),
    facetColumn: coerceString(rawConfig.facetColumn ?? rawConfig.facet),
    title: coerceString(rawConfig.title),
    caption: coerceString(rawConfig.caption),
  };
}

function normalizeTableConfig(rawConfig: Record<string, unknown>): TableDisplayConfig {
  const sortColumn = coerceString(rawConfig.sortColumn);
  const sortDirection = coerceString(rawConfig.sortDirection)?.toLowerCase() === "desc" ? "desc" : "asc";

  return {
    hiddenColumns: coerceStringArray(rawConfig.hiddenColumns),
    columnOrder: coerceStringArray(rawConfig.columnOrder),
    sortColumn,
    sortDirection: sortColumn ? sortDirection : undefined,
  };
}

function normalizeDistinctConfig(rawConfig: Record<string, unknown>): DistinctConfig {
  return {
    columns: coerceStringArray(rawConfig.columns),
  };
}

function normalizeJavaScriptConfig(rawConfig: Record<string, unknown>): JavaScriptConfig {
  return {
    code: coerceString(rawConfig.code) ?? "// input is available\nreturn input;",
  };
}

function normalizeControlsConfig(rawConfig: Record<string, unknown>): ControlsConfig {
  const controls = Array.isArray(rawConfig.controls)
    ? rawConfig.controls
        .map((entry) => {
          if (!isRecord(entry)) return null;
          const controlType = coerceString(entry.type);
          const type = SUPPORTED_CONTROL_TYPES.find((candidate) => candidate === controlType);
          const column = coerceString(entry.column);
          if (!type || !column) return null;

          const normalized: ControlDefinition = {
            id: coerceString(entry.id) ?? uuidv4(),
            type,
            column,
            value: entry.value,
          };

          if (Array.isArray(entry.options)) {
            normalized.options = coerceStringArray(entry.options);
          }

          const min = coerceNumber(entry.min);
          const max = coerceNumber(entry.max);
          if (min !== undefined) normalized.min = min;
          if (max !== undefined) normalized.max = max;

          return normalized;
        })
        .filter((entry): entry is ControlDefinition => entry !== null)
    : [];

  return { controls };
}

function normalizeNodeConfig(
  type: NodeType,
  rawConfig: Record<string, unknown>,
  tables: DataTable[],
  warnings: string[]
): NodeConfig {
  switch (type) {
    case "from":
      return normalizeFromConfig(rawConfig, tables, warnings);
    case "sql":
      return normalizeSqlConfig(rawConfig);
    case "group":
      return normalizeGroupConfig(rawConfig);
    case "join":
      return normalizeJoinConfig(rawConfig);
    case "chart":
      return normalizeChartConfig(rawConfig, warnings);
    case "table":
      return normalizeTableConfig(rawConfig);
    case "distinct":
      return normalizeDistinctConfig(rawConfig);
    case "javascript":
      return normalizeJavaScriptConfig(rawConfig);
    case "controls":
      return normalizeControlsConfig(rawConfig);
  }
}

function normalizeSummary(summary: unknown, newNodeCount: number, replacementCount: number): string {
  const text = coerceString(summary);
  if (text) return text;
  if (newNodeCount > 0) {
    return tp("ai.plan.summaryCreated", newNodeCount);
  }
  if (replacementCount > 0) return t("ai.plan.summaryReplaced");
  return t("ai.plan.summaryNone");
}

/** Existing code chart named exactly (or ignoring case) by its ref or nodeId; no fuzzy matching. */
function findReplacedCodeChart(reference: string, existingNodes: AIGraphContextNode[]): AIGraphContextNode | undefined {
  const codeCharts = existingNodes.filter((node) => node.kind === "code-chart");
  const exact = codeCharts.find((node) => node.ref === reference || node.nodeId === reference);
  if (exact) return exact;
  const lower = reference.toLowerCase();
  return codeCharts.find((node) => node.ref.toLowerCase() === lower || node.nodeId.toLowerCase() === lower);
}

export function normalizeAIGraphPlan(
  rawPlan: unknown,
  tables: DataTable[],
  existingNodes: AIGraphContextNode[] = []
): AIGraphPlan | null {
  if (!isRecord(rawPlan)) return null;

  const warnings: string[] = [];
  const rawNodes = Array.isArray(rawPlan.nodes) ? rawPlan.nodes : [];
  const seenIds = new Set<string>();
  const nodes: AIGraphNode[] = [];
  const replacedIds = new Set<string>();
  const droppedIds: string[] = [];

  for (const entry of rawNodes) {
    if (!isRecord(entry)) continue;

    const type = coerceString(entry.type) as NodeType | undefined;
    if (!type || !SUPPORTED_NODE_TYPES.includes(type)) {
      warnings.push(t("ai.plan.unsupportedStep"));
      continue;
    }

    const preferredId = coerceString(entry.id) ?? `${type}_${nodes.length + 1}`;
    let id = preferredId;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${preferredId}_${suffix}`;
      suffix += 1;
    }

    const rawConfig = isRecord(entry.config) ? entry.config : {};
    const configWarnings: string[] = [];
    const config = normalizeNodeConfig(type, rawConfig, tables, configWarnings);
    const node: AIGraphNode = { id, type, config };
    const requestedReplace = coerceString(entry.replaces);
    let replaceWarning: string | undefined;
    if (requestedReplace && type === "chart" && isCodeChartConfig(config)) {
      const target = findReplacedCodeChart(requestedReplace, existingNodes);
      if (target && !(config as ChartConfig).customCode) {
        // A replacement without code changes nothing: no step is created for it.
        warnings.push(t("ai.plan.replaceNoCode"));
        droppedIds.push(id);
        continue;
      }
      if (target && !replacedIds.has(target.nodeId)) {
        replacedIds.add(target.nodeId);
        node.replaces = target.nodeId;
      } else {
        replaceWarning = t("ai.plan.replaceNotFound");
      }
    }
    seenIds.add(id);
    warnings.push(...configWarnings);
    if (replaceWarning) warnings.push(replaceWarning);
    nodes.push(node);
  }

  const replacedBy = new Map(
    nodes.flatMap((node) => (node.replaces !== undefined ? [[node.id, node.replaces] as const] : []))
  );
  const currentInputs = new Map(
    existingNodes.flatMap((node) =>
      node.kind === "code-chart" && node.inputNodeId !== undefined ? [[node.nodeId, node.inputNodeId] as const] : []
    )
  );
  const rawEdges = Array.isArray(rawPlan.edges) ? rawPlan.edges : [];
  const namesDroppedNode = (reference: unknown) => {
    const ref = coerceString(reference)?.toLowerCase();
    return ref !== undefined && droppedIds.some((id) => id.toLowerCase() === ref);
  };

  const candidates: AIGraphEdge[] = [];
  for (const entry of rawEdges) {
    if (!isRecord(entry)) continue;
    const planFrom = resolvePlanNodeId(entry.from, nodes);
    const planTo = resolvePlanNodeId(entry.to, nodes);
    // A replacement node stands for the step it replaces; out of it, only edges toward a new node are kept.
    const fromReplaced = planFrom ? replacedBy.get(planFrom) : undefined;
    const toReplaced = planTo ? replacedBy.get(planTo) : undefined;
    if (fromReplaced !== undefined && (!planTo || toReplaced !== undefined)) continue;
    if ((!planFrom && namesDroppedNode(entry.from)) || (!planTo && namesDroppedNode(entry.to))) continue;
    const from = fromReplaced ?? planFrom ?? resolveExistingNodeId(entry.from, existingNodes);
    const to = toReplaced ?? planTo ?? resolveExistingNodeId(entry.to, existingNodes);
    if (!from || !to) {
      noteEdgeMissingSteps(warnings);
      continue;
    }
    if (from === to) continue;
    // The connection a replaced chart already has changes nothing.
    if (replacedIds.has(to) && currentInputs.get(to) === from) continue;
    const toInputIndex = Math.max(0, Math.trunc(coerceNumber(entry.toInputIndex) ?? 0));
    candidates.push({ from, to, toInputIndex });
  }

  // An edge into a replaced step asks for new data as well as new code: that replacement is cancelled whole,
  // together with the new steps whose every outgoing edge only leads to it.
  const cancelledTargets = new Set(candidates.filter((edge) => replacedIds.has(edge.to)).map((edge) => edge.to));
  const cancelledIds = new Set(
    nodes.filter((node) => node.replaces !== undefined && cancelledTargets.has(node.replaces)).map((node) => node.id)
  );
  if (cancelledTargets.size > 0) {
    warnings.push(t("ai.plan.replaceNeedsNewChart"));
    let changed = true;
    while (changed) {
      changed = false;
      for (const node of nodes) {
        if (node.replaces !== undefined || cancelledIds.has(node.id)) continue;
        const outgoing = candidates.filter((edge) => edge.from === node.id);
        if (outgoing.length > 0 && outgoing.every((edge) => cancelledTargets.has(edge.to) || cancelledIds.has(edge.to))) {
          cancelledIds.add(node.id);
          changed = true;
        }
      }
    }
  }
  const keptNodes = nodes.filter((node) => !cancelledIds.has(node.id));
  const newNodes = keptNodes.filter((node) => node.replaces === undefined);
  const replacementCount = keptNodes.length - newNodes.length;
  const allNodeIds = new Set(keptNodes.map((node) => node.id));
  const nodeIds = new Set(newNodes.map((node) => node.id));
  const edges: AIGraphEdge[] = [];

  for (const edge of candidates) {
    const { from, to } = edge;
    if (cancelledIds.has(from) || cancelledIds.has(to) || cancelledTargets.has(to)) continue;
    const fromExists = nodeIds.has(from) || existingNodes.some((node) => node.nodeId === from);
    const toExists = nodeIds.has(to) || existingNodes.some((node) => node.nodeId === to);
    if (!fromExists || !toExists) {
      noteEdgeMissingSteps(warnings);
      continue;
    }
    if (!nodeIds.has(from) && !nodeIds.has(to)) {
      warnings.push(t("ai.plan.edgeExistingOnly"));
      continue;
    }
    edges.push(edge);
  }

  inferMissingEdges(newNodes, edges, warnings);

  const focusNodeId = coerceString(rawPlan.focusNodeId);
  const fallbackFocusNodeId =
    keptNodes.findLast((node) => node.type === "chart")?.id ??
    keptNodes.at(-1)?.id;
  // When cancelling left nothing, the model's summary describes a change that was not made.
  const summary =
    cancelledIds.size > 0 && keptNodes.length === 0
      ? t("ai.plan.summaryNone")
      : normalizeSummary(rawPlan.summary, newNodes.length, replacementCount);

  return {
    summary,
    nodes: keptNodes,
    edges,
    focusNodeId: focusNodeId && allNodeIds.has(focusNodeId) ? focusNodeId : fallbackFocusNodeId,
    warnings,
  };
}
