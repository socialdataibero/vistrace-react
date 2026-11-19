/**
 * Which columns can be filtered and with which widgets, decided from the DuckDB type string of the upstream
 * step's columns. Local classifier on purpose: `columnSemantics.ts` is protected and serves other needs.
 */
import type { ColumnInfo } from "@/types/nodes";
import type { ColumnExclusionReason, ColumnKind, FilterWidget } from "./types";

/** «Opciones» (radio) is recommended only up to this many distinct values; above it the UI uses a select. */
export const RADIO_MAX_OPTIONS = 8;

/** «Casillas» sit inline up to this many items; with more, the same list goes in a box with its own scroll. */
export const CHECKBOX_INLINE_MAX = 8;

/** Integer columns with at most this many distinct values default to `range` with two selects of values. */
export const RANGE_SELECT_MAX_DISTINCT = 200;

const TEXT_TYPE = /^(VARCHAR|TEXT|STRING|CHAR|BPCHAR)(\s*\(\s*\d+\s*\))?$/;
const DECIMAL_TYPE = /^(DECIMAL|NUMERIC)(\s*\(\s*\d+\s*(,\s*\d+\s*)?\))?$/;
const INTEGER_TYPES = new Set([
  "TINYINT",
  "SMALLINT",
  "INTEGER",
  "INT",
  "BIGINT",
  "HUGEINT",
  "UTINYINT",
  "USMALLINT",
  "UINTEGER",
  "UBIGINT",
  "UHUGEINT",
  "INT1",
  "INT2",
  "INT4",
  "INT8",
]);
const FLOAT_TYPES = new Set(["DOUBLE", "FLOAT", "REAL", "FLOAT4", "FLOAT8"]);
// TIMESTAMP_NS is left out on purpose: DuckDB cannot cast the open bounds ('0001-01-01', '9999-12-31')
// to nanosecond timestamps (verified in DuckDB 1.4.4: "Could not convert string '0001-01-01' to INT64").
const TIMESTAMP_TYPES = new Set([
  "TIMESTAMP",
  "DATETIME",
  "TIMESTAMP WITH TIME ZONE",
  "TIMESTAMPTZ",
  "TIMESTAMP_S",
  "TIMESTAMP_MS",
  "TIMESTAMP_US",
]);
const BOOLEAN_TYPES = new Set(["BOOLEAN", "BOOL", "LOGICAL"]);

/**
 * Classifies a DuckDB type string. Case and extra spaces are ignored; anything not recognised exactly
 * (lists, structs, maps, unions, enums, JSON, GEOMETRY, BLOB, UUID, TIME, INTERVAL, TIMESTAMP_NS…) is
 * `unsupported`, so INTERVAL is never an integer and TIME never a date.
 */
export function classifyColumnType(type: string | null | undefined): ColumnKind {
  const normalized = String(type ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  if (!normalized) return "unsupported";
  if (TEXT_TYPE.test(normalized)) return "text";
  if (INTEGER_TYPES.has(normalized)) return "integer";
  if (FLOAT_TYPES.has(normalized) || DECIMAL_TYPE.test(normalized)) return "decimal";
  if (normalized === "DATE") return "date";
  if (TIMESTAMP_TYPES.has(normalized)) return "timestamp";
  if (BOOLEAN_TYPES.has(normalized)) return "boolean";
  return "unsupported";
}

const WIDGETS_BY_KIND: Record<ColumnKind, readonly FilterWidget[]> = {
  text: ["select", "radio", "checkbox", "toggle", "search"],
  integer: ["select", "radio", "checkbox", "atLeast", "atMost", "range"],
  decimal: ["select", "radio", "checkbox", "atLeast", "atMost", "range"],
  date: ["dateRange"],
  timestamp: ["dateRange"],
  boolean: ["select", "radio", "checkbox", "toggle"],
  unsupported: [],
};

/** The widgets a column of this kind can use, in «Tipo de control» order. Empty for `unsupported`. */
export function widgetsForKind(kind: ColumnKind): readonly FilterWidget[] {
  return WIDGETS_BY_KIND[kind] ?? [];
}

/** True when `widget` is one of `widgetsForKind(kind)`. */
export function isWidgetAllowedForKind(widget: FilterWidget, kind: ColumnKind): boolean {
  return widgetsForKind(kind).includes(widget);
}

/**
 * The widget a new filter gets: text → select, integer with ≤ RANGE_SELECT_MAX_DISTINCT distinct values →
 * range, other numbers (or an unknown count) → atLeast, date / timestamp → dateRange, boolean → select,
 * unsupported → null.
 */
export function defaultWidgetForKind(kind: ColumnKind, distinctCount?: number | null): FilterWidget | null {
  switch (kind) {
    case "text":
    case "boolean":
      return "select";
    case "integer":
      return typeof distinctCount === "number" && distinctCount <= RANGE_SELECT_MAX_DISTINCT ? "range" : "atLeast";
    case "decimal":
      return "atLeast";
    case "date":
    case "timestamp":
      return "dateRange";
    default:
      return null;
  }
}

/**
 * Why a column is not offered, or null when it is. A name with a double quote is excluded because the
 * protected executor wraps column names in double quotes without escaping them.
 */
export function columnExclusionReason(column: Pick<ColumnInfo, "name" | "type">): ColumnExclusionReason | null {
  if (!column.name) return "emptyName";
  if (column.name.includes('"')) return "quoteInName";
  if (classifyColumnType(column.type) === "unsupported") return "unsupportedType";
  return null;
}

export interface FilterableColumn {
  name: string;
  type: string;
  kind: Exclude<ColumnKind, "unsupported">;
}

/** The columns «Columna» may offer, in source order, each with its kind. */
export function listFilterableColumns(columns: readonly Pick<ColumnInfo, "name" | "type">[]): FilterableColumn[] {
  const result: FilterableColumn[] = [];
  for (const column of columns) {
    if (columnExclusionReason(column) !== null) continue;
    result.push({ name: column.name, type: column.type, kind: classifyColumnType(column.type) as FilterableColumn["kind"] });
  }
  return result;
}

/**
 * Orders option values for display. The options query sorts them as text ("10" before "2"); for integer
 * and decimal columns this returns them in numeric order. Other kinds keep the given order. Never mutates.
 */
export function sortOptionValues(values: readonly string[], kind: ColumnKind): string[] {
  const copy = [...values];
  if (kind !== "integer" && kind !== "decimal") return copy;
  return copy.sort((a, b) => Number(a) - Number(b));
}
