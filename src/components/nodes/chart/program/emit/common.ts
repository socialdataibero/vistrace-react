import type { ColumnInfo, ChartConfig } from "@/types/nodes";
import type { Expr, ObjEntry, Stmt } from "../ast";
import type { HelperName } from "../helpers/catalog";
import { arr, call, cond, lit, obj, ref, spread, stmt, sub } from "../build";
import { chartTheme } from "../../chartTheme";
import { isNumericType } from "../../chartUtils";
import type { DirectChartId, ResolvedSettings } from "../../chartSettings";
import { TEMPORAL_X_CHARTS, valueArrayName, type FieldRole } from "../fieldNames";

/** What every emitter knows about the chart it writes. It never holds rows. */
export interface EmitCtx {
  chart: DirectChartId;
  config: ChartConfig;
  columns: ColumnInfo[];
  resolved: ResolvedSettings;
  /** `datos`, or `filas` when there is a preparation section. */
  rows: string;
  /** The constant of each role in use. */
  names: Partial<Record<FieldRole, string>>;
  /** The column of each role in use. */
  columnOf: Partial<Record<FieldRole, string>>;
  anchor: "top" | "middle" | "bottom";
}

/** The pieces of `Plot.plot` a type produces; generate.ts puts them in the contract's key order. */
export interface PlotParts {
  auto: Stmt[];
  marginLeft: Expr;
  marginBottom: Expr;
  marginTop?: Expr;
  marginRight?: Expr;
  grid: boolean;
  fx?: Expr;
  x?: Expr;
  y?: Expr;
  color?: Expr;
  marks: Expr[];
}

export const BASE = chartTheme.colors.base;
export const BASE_STRONG = chartTheme.colors.baseStrong;
export const ZERO = chartTheme.colors.zeroLine;
export const LINK = chartTheme.colors.linkStroke;
export const OUTLINE = chartTheme.colors.markOutline;
export const INK = chartTheme.colors.ink;
export const INK2 = chartTheme.colors.inkSecondary;

/** Short builders. */
export const e = (key: string, value: Expr): ObjEntry => ({ key, value });
export const s = (value: string): Expr => lit(value);
export const n = (value: number): Expr => lit(value);
export const h = (name: HelperName, ...args: Expr[]): Expr => call.helper(name, ...args);
export const P = (name: Parameters<typeof call.plot>[0], ...args: Expr[]): Expr => call.plot(name, ...args);

export function has(c: EmitCtx, role: FieldRole): boolean {
  return c.names[role] !== undefined;
}

/** The constant of a role as an expression; a missing role is a generator bug. */
export function k(c: EmitCtx, role: FieldRole): Expr {
  return ref(constName(c, role));
}

export function constName(c: EmitCtx, role: FieldRole): string {
  const name = c.names[role];
  if (!name) throw new Error(`The role ${role} is not in use`);
  return name;
}

export function rowsRef(c: EmitCtx): Expr {
  return ref(c.rows);
}

/** The SQL type of the column of a role; undefined when it is unknown. */
export function typeOfRole(c: EmitCtx, role: FieldRole): string | undefined {
  const column = c.columnOf[role];
  if (column === undefined) return undefined;
  return c.columns.find((info) => info.name === column)?.type;
}

export function isNumericRole(c: EmitCtx, role: FieldRole): boolean {
  const type = typeOfRole(c, role);
  return type !== undefined && isNumericType(type);
}

/** Text: the type is known and not numeric. */
export function isTextRole(c: EmitCtx, role: FieldRole): boolean {
  const type = typeOfRole(c, role);
  return type !== undefined && !isNumericType(type);
}

export function isDateType(type: string | undefined): boolean {
  return type !== undefined && !isNumericType(type) && /^(date|timestamp)/i.test(type);
}

export function isTemporalChart(chart: DirectChartId): boolean {
  return TEMPORAL_X_CHARTS.includes(chart);
}

/**
 * Temporal X that is not numeric: it is parsed into dates when every value is ISO text, and otherwise it stays text.
 * The type cannot tell which (a DATE column may hold text that is not `Date.toJSON()` text), so these charts always
 * ask for thinned labels; the helper returns nothing when the values are Dates.
 */
export function xIsTextOrUnknown(c: EmitCtx): boolean {
  // A column typed as a number can still hold text (UNION, ENUM, hand-typed): the helper drops the ticks for numbers.
  return isTemporalChart(c.chart);
}

/**
 * The values of a role as the base chart read them, for the decisions it took on the raw rows: when a temporal
 * chart uses its (non-numeric) X column in another role, the rows hold Dates there but the legend, the left margin and
 * the Y labels were decided on the text that arrived. Null when the role does not need it.
 */
export function rawValuesExpr(c: EmitCtx, role: FieldRole): Expr | null {
  if (!isTemporalChart(c.chart) || !has(c, role)) return null;
  const column = c.columnOf[role];
  if (column === undefined || column !== c.columnOf.x) return null;
  const type = typeOfRole(c, role);
  if (type !== undefined && isNumericType(type)) return null;
  const rows: Expr = isDateType(type) ? h("fechasComoTexto", ref("datos"), arr([k(c, role)])) : ref("datos");
  return h("columna", rows, k(c, role));
}

/** `const <plural> = columna(...)` of the Y values, read from the raw text when Y is the temporal X column. */
export function yArrayStmt(c: EmitCtx): Stmt {
  const raw = rawValuesExpr(c, "y");
  return raw ? stmt(arrayName(c, "y"), raw) : arrayStmt(c, "y");
}

export function arrayName(c: EmitCtx, role: FieldRole): string {
  return valueArrayName(constName(c, role));
}

export function arrayRef(c: EmitCtx, role: FieldRole): Expr {
  return ref(arrayName(c, role));
}

/** `const <plural> = columna(F, <const>);` */
export function arrayStmt(c: EmitCtx, role: FieldRole): Stmt {
  return stmt(arrayName(c, role), h("columna", rowsRef(c), k(c, role)));
}

export function fillOrBase(c: EmitCtx, fallback: string = BASE): Expr {
  return has(c, "color") ? k(c, "color") : lit(fallback);
}

export function styleExpr(): Expr {
  return obj([e("fontSize", s(chartTheme.fontSize.base)), e("background", s("transparent"))]);
}

export function reducerLit(c: EmitCtx): Expr {
  return lit(c.resolved.reducer);
}

/** The width left for the x axis: the width minus the left margin (a literal 36 when the margin is the literal). */
export function axisWidthStmt(literalMargin: boolean): Stmt {
  return stmt("anchoDelEje", sub(ref("anchoGrafica"), literalMargin ? lit(36) : ref("margenIzquierdo")));
}

/** `giro`: the literal of the X-labels setting, or the automatic expression. */
export function rotationStmt(c: EmitCtx, automatic: Expr): Stmt {
  return stmt("giro", c.resolved.rotation === "auto" ? automatic : lit(c.resolved.rotation));
}

/** The legend of a colour role: `mostrarLeyenda(<array>)` when its type is known and not numeric, otherwise `true`. */
export function legendValue(c: EmitCtx, role: FieldRole): { leg: Expr; stmt?: Stmt } {
  if (has(c, role) && isTextRole(c, role)) {
    const raw = rawValuesExpr(c, role);
    return { leg: h("mostrarLeyenda", arrayRef(c, role)), stmt: raw ? stmt(arrayName(c, role), raw) : arrayStmt(c, role) };
  }
  return { leg: lit(true) };
}

/** `L`, the standard colour option: `{ legend, marginLeft }`. */
export function legendOption(leg: Expr, marginLeft: Expr): Expr {
  return obj([e("legend", leg), e("marginLeft", marginLeft)]);
}

/** The format of an x or y axis: dates when the values are Date objects, numbers otherwise (also for JavaScript-step rows). */
export function formatExpr(c: EmitCtx, role: FieldRole, values: Expr): Expr {
  return h("formatoDeEje", k(c, role), values);
}

/** `etiquetasQueCaben(values, anchoDelEje, giro|0[, orden])`. */
export function ticksExpr(values: Expr, rotation: Expr, order: boolean): Expr {
  const args = [values, ref("anchoDelEje"), rotation];
  if (order) args.push(ref("orden"));
  return h("etiquetasQueCaben", ...args);
}

/** `const orden = ordenPorValor(rows, category, value, reducer, direction[, colour]);` or null when not set. */
export function orderStmt(c: EmitCtx, rows: Expr, category: Expr, value: Expr, reducer: Expr, colour?: Expr): Stmt | null {
  if (c.resolved.order === "auto") return null;
  const args = [rows, category, value, reducer, lit(c.resolved.order)];
  if (colour) args.push(colour);
  return stmt("orden", h("ordenPorValor", ...args));
}

/** `const textoDeBarra = textoDelValor(R, formatoDeValor(<value const>, <value array>));` */
export function barTextStmt(c: EmitCtx, valueRole: FieldRole): Stmt {
  return stmt("textoDeBarra", h("textoDelValor", reducerLit(c), h("formatoDeValor", k(c, valueRole), arrayRef(c, valueRole))));
}

export function zeroRule(name: "ruleX" | "ruleY", withStroke: boolean): Expr {
  return withStroke ? P(name, arr([n(0)]), obj([e("stroke", s(ZERO))])) : P(name, arr([n(0)]));
}

export type StripMode = "simple" | "category" | "runtime";

/** The mode of the barcode, decided from the column types: text means a known, non-numeric type. */
export function barcodeMode(config: ChartConfig, columns: ColumnInfo[]): StripMode {
  const isText = (name: string | undefined): boolean => {
    if (!name) return false;
    const type = columns.find((info) => info.name === name)?.type;
    return type !== undefined && !isNumericType(type);
  };
  if (!isText(config.yColumn)) return "simple";
  if (!isText(config.colorColumn) || config.colorColumn === config.yColumn) return "category";
  return "runtime";
}

export function anchorOf(config: ChartConfig): "top" | "middle" | "bottom" {
  const a = config.beeswarmAnchor;
  return a === "top" || a === "bottom" ? a : "middle";
}

export { arr, cond, lit, obj, ref, spread, stmt, sub };
