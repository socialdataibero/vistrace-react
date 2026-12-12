import { color as d3color, group as d3group, groupSort as d3groupSort, max as d3max, mean as d3mean, median as d3median, min as d3min, rollup as d3rollup, sum as d3sum } from "d3";
import {
  coerceTemporalColumns,
  dateTickFormatOptions,
  formatAxisTickValue,
  isPercentageLikeColumnName,
  isYearAxis,
  parseIsoDateValue,
} from "../../chartUtils";
import { HARD, brk, chainDoc, flatText, group, indent, ternaryDoc, type CodeDoc } from "./cleanAst";

/**
 * Text builders of the clean code. Each one returns the JavaScript text that replaces a helper
 * of today's program, decided on the values at hand. Pure: no Plot, no DOM, and no text is ever evaluated here. Where
 * a printed form has to give the helper's result, the check is TypeScript running the same d3 call or operation.
 * The `...Doc` builders also mark where a long line may break (`CodeDoc`); the `...Code` ones give the same text on
 * one line.
 */

type Row = Record<string, unknown>;
type Reduce = (values: Iterable<Row>, accessor: (d: Row) => unknown) => number | undefined;

const IDENT = /^[A-Za-z_$][\w$]*$/;
const RESERVED = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum",
  "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null",
  "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield",
]);

export const COMPACT_FORMAT = 'new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })';
const WHOLE_FORMAT = 'new Intl.NumberFormat("en-US", { useGrouping: false })';
const VALUE_FORMAT = 'new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })';

const REDUCERS: Record<string, Reduce> = {
  sum: d3sum as Reduce,
  mean: d3mean as Reduce,
  median: d3median as Reduce,
  min: d3min as Reduce,
  max: d3max as Reduce,
};

function reducerOf(name: string): Reduce {
  if (!Object.prototype.hasOwnProperty.call(REDUCERS, name)) throw new Error(`Unknown reducer: ${name}`);
  return REDUCERS[name];
}

/** `d.price`, or `d["tasa éxito"]` when the name is not a plain identifier. */
export function accessor(column: string, variable = "d"): string {
  return IDENT.test(column) && !RESERVED.has(column) ? `${variable}.${column}` : `${variable}[${JSON.stringify(column)}]`;
}

/** The key of an object literal for a column; `__proto__` is computed so that it sets an own field and
 * never the object's [[Prototype]]. */
function literalKey(column: string): string {
  if (column === "__proto__") return `[${JSON.stringify(column)}]`;
  return IDENT.test(column) ? column : JSON.stringify(column);
}

function finiteNumbers(values: unknown[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

function maxAbs(numbers: number[]): number {
  let m = 0;
  for (const n of numbers) m = Math.max(m, Math.abs(n));
  return m;
}

/** A missing value: null, undefined or empty text (what `toFiniteNumber` reads as no number). */
const isBlank = (v: unknown): boolean => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
/** The printed form of "not blank" for the expression `e`. */
const blankTest = (e: string): string => `${e} != null && String(${e}).trim() !== ""`;

const flatOrUndefined = (doc: CodeDoc | undefined): string | undefined => (doc === undefined ? undefined : flatText(doc));

/** A constructed formatter and its `.format…` part, which may go to a line of its own. */
const formatterDoc = (formatter: string, format: CodeDoc): CodeDoc => chainDoc(formatter, ".format", format);

/** The percentage body of formatAxisTickValue applied to `e` (an expression), decided on the column values. */
function percentApplied(values: unknown[], e: string): CodeDoc {
  const numbers = finiteNumbers(values);
  // Without numeric values formatAxisTickValue scales each value on its own; the conditional is already parenthesised.
  const arg =
    numbers.length === 0 ? `(Math.abs(${e}) <= 1 ? ${e} * 100 : ${e})` : maxAbs(numbers) <= 1 ? `(${e} * 100)` : `(${e})`;
  return formatterDoc(`new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs${arg} >= 10 ? 0 : 1 })`, `${arg} + "%"`);
}

/** formatoDeNumeros: the tick format formatAxisTickValue applies for this column and these values, or undefined. */
export function numberFormatDoc(column: string, values: unknown[]): CodeDoc | undefined {
  if (formatAxisTickValue(0, column, values) === undefined) return undefined;
  if (isPercentageLikeColumnName(column)) return ["(d) => ", percentApplied(values, "d")];
  if (isYearAxis(column, values)) return formatterDoc(WHOLE_FORMAT, "");
  return formatterDoc(COMPACT_FORMAT, "");
}

export const numberFormatCode = (column: string, values: unknown[]): string | undefined =>
  flatOrUndefined(numberFormatDoc(column, values));

/** formatoDeFechas: the date format of buildDateTickFormat, with its options in the same order. */
export function dateFormatDoc(values: unknown[]): CodeDoc | undefined {
  const options = dateTickFormatOptions(values);
  if (!options) return undefined;
  const entries = Object.entries({ timeZone: "UTC", ...options }).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  return formatterDoc(`new Intl.DateTimeFormat("es-MX", { ${entries.join(", ")} })`, "");
}

export const dateFormatCode = (values: unknown[]): string | undefined => flatOrUndefined(dateFormatDoc(values));

/** formatoDeEje: dates when some value is a Date, numbers otherwise. */
export function axisFormatDoc(column: string, values: unknown[]): CodeDoc | undefined {
  if (values.some((v) => v instanceof Date)) return dateFormatDoc(values);
  return numberFormatDoc(column, values);
}

export const axisFormatCode = (column: string, values: unknown[]): string | undefined =>
  flatOrUndefined(axisFormatDoc(column, values));

/** formatoDeValor(column, values) applied to the expression `applied` (value labels of bars and points). */
export function valueTextDoc(column: string, values: unknown[], applied: string): CodeDoc {
  if (formatAxisTickValue(0, column, values) === undefined) return formatterDoc(VALUE_FORMAT, `(${applied})`);
  if (isPercentageLikeColumnName(column)) return percentApplied(values, applied);
  if (isYearAxis(column, values)) return formatterDoc(WHOLE_FORMAT, `(${applied})`);
  return formatterDoc(COMPACT_FORMAT, `(${applied})`);
}

export const valueTextCode = (column: string, values: unknown[], applied: string): string =>
  flatText(valueTextDoc(column, values, applied));

/** formatGridCartogramValue applied to the value field `valueField` of a cell (a field name, read with `d`). */
export function cellFormatDoc(ratio: boolean, cellValues: number[], valueField: string): CodeDoc {
  const v = accessor(valueField);
  if (ratio) {
    const p = `(${v} - 1) * 100`;
    return formatterDoc(
      'new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 })',
      ["(", ternaryDoc(`Math.abs(${p}) >= 10`, `Math.round(${p})`, `Math.round(${p} * 10) / 10`), ') + "%"'],
    );
  }
  // Without cells (no rows yet) the text is the whole format, right for whatever values arrive.
  const big = cellValues.length === 0 || cellValues.some((c) => Math.abs(c) >= 1000);
  const small = cellValues.length === 0 || cellValues.some((c) => Math.abs(c) < 1000);
  const plain = cellValues.length > 0 && cellValues.every((c) => Math.abs(c) >= 10)
    ? formatterDoc('new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })', `(${v})`)
    : formatterDoc(`new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(${v}) >= 10 ? 0 : 1 })`, `(${v})`);
  const compact = formatterDoc(COMPACT_FORMAT, `(${v})`);
  if (big && !small) return compact;
  if (!big) return plain;
  return ternaryDoc(`Math.abs(${v}) >= 1000`, compact, plain);
}

export const cellFormatCode = (ratio: boolean, cellValues: number[], valueField: string): string =>
  flatText(cellFormatDoc(ratio, cellValues, valueField));

/**
 * tituloDeCelda: the title of a cell; the fields are field names read with `d`. `labelled` says the chart has a label
 * column; it decides the text only when there are no cells to look at.
 */
export function cellTitleDoc(
  ratio: boolean,
  cells: { etiqueta: string | null; valor: number }[],
  fields: { x: string; y: string; valor: string; etiqueta: string },
  labelled = true,
): CodeDoc {
  const format = cellFormatDoc(ratio, cells.map((c) => c.valor), fields.valor);
  // The parentheses go round any format with a `?` in its text, as before; their inside may go to lines of its own.
  const value = flatText(format).includes("?") ? group("(", indent(brk(""), format), brk(""), ")") : format;
  const label = accessor(fields.etiqueta);
  const x = accessor(fields.x);
  const y = accessor(fields.y);
  const empty = cells.length === 0;
  if (empty ? !labelled : cells.every((c) => !c.etiqueta)) return [`(d) => "(" + ${x} + ", " + ${y} + "): " + `, value];
  if (!empty && cells.every((c) => c.etiqueta)) return [`(d) => ${label} + ": " + `, value];
  return ["(d) => (", ternaryDoc(label, label, `"(" + ${x} + ", " + ${y} + ")"`), ') + ": " + ', value];
}

export const cellTitleCode = (
  ratio: boolean,
  cells: { etiqueta: string | null; valor: number }[],
  fields: { x: string; y: string; valor: string; etiqueta: string },
  labelled = true,
): string => flatText(cellTitleDoc(ratio, cells, fields, labelled));

/** True when every label fits at the page's minimum width: the tick key is then left out. */
export function ticksFitAtMinimum(count: number, margin: number, spacing: number, minimum = 340): boolean {
  return count <= Math.max(1, Math.floor((minimum - margin) / spacing));
}

/**
 * etiquetasQueCaben as an expression of `width`, so that the labels thin with the frame's width. With blank categories, Plot's own ticks (every
 * domain value, the blank included) are kept while every label fits, and the thinned list leaves the blank out. The
 * comparison reads `count`, the number of labels in `base` computed from the same rows, so that it follows the data
 * drawn and never a number frozen when the text was written.
 */
export function ticksDoc(input: {
  base: string;
  /** An expression giving the length of `base`; needed only with blanks. */
  count?: string;
  margin: number;
  spacing: number;
  withNulls: boolean;
  fitsAtMinimum: boolean;
  /** The size the labels thin with: `width` for an X axis (the default), `height` for a Y axis. */
  size?: "width" | "height";
}): CodeDoc | undefined {
  if (input.fitsAtMinimum) return undefined;
  const capacity = `Math.floor((${input.size ?? "width"} - ${input.margin}) / ${input.spacing})`;
  const thinned = chainDoc(input.base, `.filter((d, i, a) => i % Math.ceil(a.length / ${capacity}) === 0)`);
  if (!input.withNulls) return thinned;
  if (input.count === undefined) throw new Error("The thinning with blanks needs the count of the labels");
  return ternaryDoc(`${capacity} >= ${input.count}`, "undefined", thinned);
}

export const ticksCode = (input: Parameters<typeof ticksDoc>[0]): string | undefined => flatOrUndefined(ticksDoc(input));

const DATE_FORMS: { test: (t: string) => boolean; code: (a: string) => string; parse: (t: string) => Date }[] = [
  {
    test: (t) => /Z$|[+-]\d{2}:?\d{2}$/.test(t) || /^\d{4}-\d{2}-\d{2}$/.test(t),
    code: (a) => `new Date(${a})`,
    parse: (t) => new Date(t),
  },
  {
    test: (t) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(t),
    code: (a) => `new Date(${a} + "Z")`,
    parse: (t) => new Date(t + "Z"),
  },
  {
    // The last form: printed whenever the others do not apply; the time check decides whether it is exact.
    test: () => true,
    code: (a) => `new Date(${a}.replace(" ", "T") + "Z")`,
    parse: (t) => new Date(t.replace(" ", "T") + "Z"),
  },
];

function sameTime(parse: (t: string) => Date, texts: string[]): boolean {
  return texts.every((t) => {
    const want = parseIsoDateValue(t);
    return want !== null && parse(t).getTime() === want.getTime();
  });
}

/**
 * The guarded date parse of a column (conFechas): `<acc> == null ? <acc> : <form>`. `exact` says the form gives
 * parseIsoDateValue's time for every text; when no form does, the last one is printed (date text
 * unlike the server's, as a JavaScript step can send).
 */
export function dateParseCode(column: string, texts: string[]): { code: string; exact: boolean } {
  const a = accessor(column);
  let chosen = DATE_FORMS.find((f) => texts.every(f.test) && sameTime(f.parse, texts));
  const exact = chosen !== undefined;
  chosen = chosen ?? DATE_FORMS[DATE_FORMS.length - 1];
  return { code: `${a} == null ? ${a} : ${chosen.code(a)}`, exact };
}

function toTextCode(e: string): string {
  return `${e} instanceof Date ? ${e}.toISOString() : ${e}`;
}

/**
 * The `filas` line (fechasComoTexto, conFechas), decided on the lenient rows, steps in today's order. `code` is null
 * when no column needs a conversion. `asText` holds the columns converted to text, `parses` says a date parse is
 * printed, and `exact` that every printed parse form is exact.
 */
export function filasPrepCode(
  lenientRows: Row[],
  steps: { kind: "asText" | "parseDates"; columns: string[] }[],
): { code: string | null; asText: ReadonlySet<string>; parses: boolean; exact: boolean } {
  const parts: string[] = [];
  const asText = new Set<string>();
  let parses = false;
  let exact = true;
  let current = lenientRows;
  for (const step of steps) {
    for (const column of step.columns) {
      if (step.kind === "asText") {
        if (!current.some((r) => r[column] instanceof Date)) continue;
        parts.push(`${literalKey(column)}: ${toTextCode(accessor(column))}`);
        asText.add(column);
        current = current.map((r) => (r[column] instanceof Date ? { ...r, [column]: (r[column] as Date).toISOString() } : r));
      } else {
        const next = coerceTemporalColumns(current, [], [column]);
        if (next === current) continue;
        const texts = current.map((r) => r[column]).filter((v) => v !== null && v !== undefined) as string[];
        const parse = dateParseCode(column, texts);
        parts.push(`${literalKey(column)}: ${parse.code}`);
        parses = true;
        exact &&= parse.exact;
        current = next;
      }
    }
  }
  const code = parts.length === 0 ? null : `datos.map((d) => ({ ...d, ${parts.join(", ")} }))`;
  return { code, asText, parses, exact };
}

/**
 * The `puntos` line of the dot comparison (resumirPorCategoria). `rows` are the rows the helper reads; `inlineText`
 * holds the columns whose text conversion is folded into this line, so that no `filas` line is needed.
 */
export function pointsPrepDoc(input: {
  rows: Row[];
  rowsName: "datos" | "filas";
  cat: string;
  val: string;
  reducer: string;
  group?: string;
  inlineText: ReadonlySet<string>;
}): CodeDoc {
  const { rows, cat, val, group: groupColumn } = input;
  reducerOf(input.reducer);
  // `bare` is the expression alone; `wrapped` is safe before an operator.
  const conv = (column: string, e: string): { bare: string; wrapped: string } => {
    if (!input.inlineText.has(column)) return { bare: e, wrapped: e };
    const t = toTextCode(e);
    return { bare: t, wrapped: `(${t})` };
  };
  let needFilter = false;
  let needPlus = false;
  let catStrings = true;
  for (const d of rows) {
    const c = d[cat];
    const v = d[val];
    if (typeof v !== "number") needPlus = true;
    const kept = c !== null && c !== undefined && !isBlank(v) && Number.isFinite(Number(v));
    if (!kept) needFilter = true;
    else if (typeof c !== "string") catStrings = false;
  }
  const value = needPlus ? `+${accessor(val)}` : accessor(val);
  // `+null` and `+""` are 0: a row without a value is dropped, not counted as zero.
  const blank = rows.some((d) => isBlank(d[val])) ? `${blankTest(accessor(val))} && ` : "";
  const src = needFilter
    ? `${input.rowsName}.filter((d) => ${accessor(cat)} != null && ${blank}Number.isFinite(${value}))`
    : input.rowsName;
  const catItem = conv(cat, accessor(cat, "v[0]"));
  const catKey = conv(cat, accessor(cat));
  const properties = [`categoria: ${catStrings ? catItem.bare : `String(${catItem.bare})`}`, `valor: d3.${input.reducer}(v, (d) => ${value})`];
  let key = catStrings ? catKey.wrapped : `String(${catKey.bare})`;
  if (groupColumn) {
    const clean = rows.every((d) => typeof d[groupColumn] === "string" && d[groupColumn] !== "");
    const G = conv(groupColumn, accessor(groupColumn, "v[0]"));
    properties.push(clean ? `grupo: ${G.bare}` : `...(${G.wrapped} != null && ${G.wrapped} !== "" ? { grupo: String(${G.wrapped}) } : {})`);
    const groupKey = conv(groupColumn, accessor(groupColumn));
    key = `${key} + "__" + ${clean ? groupKey.wrapped : `(${groupKey.wrapped} ?? "")`}`;
  }
  // One property per line when the line of the point is too long.
  const item = group("(v) => ({", indent(properties.map((p, i) => [brk(" "), p, i < properties.length - 1 ? "," : ""])), brk(" "), "})");
  return ["d3.rollups(", indent(HARD, `${src},`, HARD, item, ",", HARD, `(d) => ${key}`), HARD, ").map(([, punto]) => punto)"];
}

export const pointsPrepCode = (input: Parameters<typeof pointsPrepDoc>[0]): string => flatText(pointsPrepDoc(input));

const COLOUR_FUNCTION = /^(?:url|var|rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(.*\)$/;
const COLOUR_KEYWORDS = new Set(["currentcolor", "none", "transparent"]);

/**
 * Whether Plot would read `name`, given as a fill, as a colour constant rather than a field: Plot's own test, with
 * d3.color standing for its list of named colours. It may say yes for a few more names, which only keeps a line.
 */
function readAsColour(name: string): boolean {
  const value = name.toLowerCase().trim();
  return /^#[0-9a-f]{3,8}$/.test(value) || COLOUR_FUNCTION.test(value) || COLOUR_KEYWORDS.has(value) || d3color(value) !== null;
}

/**
 * The cartogram cells (celdasDelCartograma), decided on the lenient rows. `rename` when the line would only rename
 * columns: the marks then read `datos` with these field names.
 */
export function cellsPrepCode(
  lenientRows: Row[],
  rowsName: "datos" | "filas",
  x: string,
  y: string,
  val: string,
  label?: string,
  allowRename = true,
): { code: string; doc: CodeDoc } | { rename: { x: string; y: string; valor: string; etiqueta: string | null } } {
  const isNumber = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const numbersOnly = lenientRows.every((d) => isNumber(d[x]) && isNumber(d[y]) && isNumber(d[val]));
  const labelsAreText = label === undefined || lenientRows.every((d) => typeof d[label] === "string");
  // The renamed cell mark fills with the value column's name, which Plot takes as a constant colour when it looks like one.
  if (allowRename && rowsName === "datos" && numbersOnly && labelsAreText && !readAsColour(val)) {
    return { rename: { x, y, valor: val, etiqueta: label ?? null } };
  }
  const num = (c: string) => (lenientRows.every((d) => typeof d[c] === "number") ? accessor(c) : `+${accessor(c)}`);
  const valid = lenientRows.every((d) => [x, y, val].every((c) => !isBlank(d[c]) && Number.isFinite(Number(d[c]))));
  const labelText =
    label === undefined
      ? "null"
      : labelsAreText
        ? accessor(label)
        : `${accessor(label)} == null ? null : String(${accessor(label)})`;
  const map = `.map((d) => ({ x: ${num(x)}, y: ${num(y)}, valor: ${num(val)}, etiqueta: ${labelText} }))`;
  // A blank (null, undefined, empty text) must be dropped before `+` turns it into 0.
  const blankCols = [x, y, val].filter((c) => lenientRows.some((d) => isBlank(d[c])));
  const test = (c: string) => `${blankCols.includes(c) ? `${blankTest(accessor(c))} && ` : ""}Number.isFinite(${num(c)})`;
  const doc = valid ? `${rowsName}${map}` : chainDoc(`${rowsName}.filter((d) => ${[x, y, val].map(test).join(" && ")})`, map);
  return { code: flatText(doc), doc };
}

/**
 * The `orden` line (ordenPorValor) as a d3.groupSort expression. `matches` says the same d3 calls, run here on the
 * rows, give `expected` (the helper's list). A mismatch can only come from ±Infinity in the data; the form is still
 * returned.
 */
export function orderPrepCode(input: {
  rows: Row[];
  rowsName: "datos" | "filas" | "puntos";
  cat: string;
  val: string;
  reducer: string;
  dir: "asc" | "desc";
  colour?: string;
  dotComparison: boolean;
  expected: unknown[];
}): { code: string; doc: CodeDoc; nullTail: boolean; matches: boolean } {
  const { rows, cat, val, colour, dir, expected } = input;
  const desc = dir === "desc";
  const reducerName = input.dotComparison ? "sum" : input.reducer;
  const R = reducerOf(reducerName);
  const Rbase = reducerOf(input.reducer);
  const valueOf = (d: Row) => d[val];
  const keyed = rows.filter((d) => d[cat] != null);
  const nullKeys = [...new Set(rows.filter((d) => d[cat] == null).map((d) => d[cat]))];
  const nullTail = nullKeys.length > 0;

  const simulate = (form: "short" | "long", guard: boolean): unknown[] => {
    const total = (g: Row[]): number => {
      let t =
        form === "long" && colour
          ? d3sum(d3rollup(g, (v) => Rbase(v, valueOf), (d) => d[colour]).values() as Iterable<number | undefined>)
          : R(g, valueOf);
      if (guard) t = t ?? (desc ? -Infinity : Infinity);
      return (desc ? -(t as number) : t) as number;
    };
    return [...d3groupSort(keyed, total, (d) => d[cat]), ...nullKeys];
  };
  const same = (list: unknown[]) => list.length === expected.length && list.every((x, i) => Object.is(x, expected[i]));

  let form: "short" | "long" = "short";
  if (colour && !input.dotComparison) form = reducerName === "sum" && same(simulate("short", false)) ? "short" : "long";
  let guard = false;
  if (form === "short" && reducerName !== "sum") {
    for (const g of d3group(keyed, (d) => d[cat]).values()) {
      if (R(g, valueOf) == null) {
        guard = true;
        break;
      }
    }
  }
  const matches = same(simulate(form, guard));

  const a = accessor(cat);
  let inner =
    form === "long"
      ? `d3.sum(d3.rollup(g, (v) => d3.${input.reducer}(v, (d) => ${accessor(val)}), (d) => ${accessor(colour as string)}).values())`
      : `d3.${reducerName}(g, (d) => ${accessor(val)})`;
  if (guard) inner = `(${inner} ?? ${desc ? "-" : ""}Infinity)`;
  const src = nullTail ? `${input.rowsName}.filter((d) => ${a} != null)` : input.rowsName;
  const sorted = `d3.groupSort(${src}, (g) => ${desc ? "-" : ""}${inner}, (d) => ${a})`;
  // With blank categories, the two elements of the array may go to lines of their own.
  const doc: CodeDoc = nullTail
    ? group("[", indent(brk(""), `...${sorted},`, brk(" "), `...new Set(${input.rowsName}.filter((d) => ${a} == null).map((d) => ${a}))`), brk(""), "]")
    : sorted;
  return { code: flatText(doc), doc, nullTail, matches };
}
