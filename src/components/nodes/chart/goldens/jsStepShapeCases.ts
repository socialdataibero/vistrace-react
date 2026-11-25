/**
 * Rows that do not have the server's JSON shape (the output of a JavaScript step): date text that is not
 * `Date.toJSON()` text, and `Date` objects. Self-contained on purpose: the reference markup in
 * `__goldens__/js-step-shapes.json` was rendered by the base tree (commit e21b35d) from these same cases.
 * `identical` cases must draw exactly as the base did; `deviation` cases are accepted differences (see the test).
 */
export interface JsStepColumn {
  name: string;
  type: string;
  nullable: boolean;
}

export interface JsStepCase {
  id: string;
  kind: "identical" | "deviation";
  config: Record<string, unknown>;
  columns: JsStepColumn[];
  rows: Record<string, unknown>[];
  size: { width: number; height: number };
}

const col = (name: string, type: string): JsStepColumn => ({ name, type, nullable: true });
const SIZE = { width: 400, height: 220 };
const N = 18;
const KS = ["u", "w", "z"];
const ESTADOS = ["abierto", "cerrado", "en curso", "pausado"];
const day = (i: number) => `2024-0${1 + (i % 6)}-15`;
const stamp = (i: number) => `2024-03-0${1 + (i % 6)} 10:30:00`;
const dateObj = (i: number) => new Date(Date.UTC(2024, i % 6, 15 + (i % 3)));
const value = (i: number) => ((i * 37) % 11) + 1;

function rowsWith(make: (i: number) => unknown): Record<string, unknown>[] {
  return Array.from({ length: N }, (_, i) => ({ f: make(i), v: value(i), k: KS[i % 3] }));
}
function sixty(make: (i: number) => unknown, count = 60): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, i) => ({ f: make(i), v: value(i), k: KS[i % 3] }));
}
const columnsOf = (type: string): JsStepColumn[] => [col("f", type), col("v", "DOUBLE"), col("k", "VARCHAR")];

const barOn = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "f", yColumn: "v" };
const lineOn = { chartType: "line", chartCatalogId: "line-chart", xColumn: "f", yColumn: "v" };

export const JS_STEP_CASES: JsStepCase[] = [
  // (a) Date text that is not canonical, typed DATE or TIMESTAMP, in non-temporal roles.
  { id: "date-text-vertical-bar", kind: "identical", config: barOn, columns: columnsOf("DATE"), rows: rowsWith(day), size: SIZE },
  { id: "date-text-heatmap", kind: "identical", config: { chartType: "heatmap", chartCatalogId: "heatmap", xColumn: "f", yColumn: "k" }, columns: columnsOf("DATE"), rows: rowsWith(day), size: SIZE },
  { id: "timestamp-text-box-plot", kind: "identical", config: { chartType: "box", chartCatalogId: "box-plot", xColumn: "f", yColumn: "v" }, columns: columnsOf("TIMESTAMP"), rows: rowsWith(stamp), size: SIZE },
  { id: "date-text-line-x", kind: "identical", config: lineOn, columns: columnsOf("DATE"), rows: rowsWith(day), size: SIZE },
  { id: "timestamp-text-line-x", kind: "identical", config: lineOn, columns: columnsOf("TIMESTAMP"), rows: rowsWith(stamp), size: SIZE },
  // (b) Date objects.
  { id: "date-object-varchar-vertical-bar", kind: "identical", config: barOn, columns: columnsOf("VARCHAR"), rows: rowsWith(dateObj), size: SIZE },
  { id: "date-object-json-vertical-bar", kind: "identical", config: barOn, columns: columnsOf("JSON"), rows: rowsWith(dateObj), size: SIZE },
  { id: "date-object-varchar-line-x", kind: "identical", config: lineOn, columns: columnsOf("VARCHAR"), rows: rowsWith(dateObj), size: SIZE },
  { id: "date-object-json-line-x", kind: "identical", config: lineOn, columns: columnsOf("JSON"), rows: rowsWith(dateObj), size: SIZE },
  { id: "date-object-timestamp-line-x", kind: "identical", config: lineOn, columns: columnsOf("TIMESTAMP"), rows: rowsWith(dateObj), size: SIZE },
  { id: "date-object-timestamp-vertical-bar", kind: "deviation", config: barOn, columns: columnsOf("TIMESTAMP"), rows: rowsWith(dateObj), size: SIZE },
  // (c) Text that is typed DATE/TIMESTAMP but is not `Date.toJSON()` text, or years the parser rejects: the X labels
  // of the temporal types are still thinned (60 labels do not fit in 400 px).
  ...[
    { id: "unpadded-date-line", type: "line-chart", chartType: "line", extra: {} },
    { id: "unpadded-date-area", type: "area-chart", chartType: "area", extra: {} },
    { id: "unpadded-date-multi-series-line", type: "multi-series-line", chartType: "line", extra: { colorColumn: "k" } },
    { id: "unpadded-date-scatter", type: "scatterplot", chartType: "scatter", extra: {} },
  ].map((d): JsStepCase => ({
    id: d.id, kind: "identical",
    config: { chartType: d.chartType, chartCatalogId: d.type, xColumn: "f", yColumn: "v", ...d.extra },
    columns: columnsOf("DATE"), rows: sixty((i) => `2024-${1 + Math.floor(i / 28)}-${1 + (i % 28)}`), size: SIZE,
  })),
  { id: "unpadded-time-timestamp-line", kind: "identical", config: lineOn, columns: columnsOf("TIMESTAMP"), rows: sixty((i) => `2024-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, "0")} 0:00:00`, 40), size: SIZE },
  { id: "far-years-timestamp-line", kind: "identical", config: lineOn, columns: columnsOf("TIMESTAMP"), rows: sixty((i) => `+0${10000 + i}-01-01T00:00:00.000Z`), size: SIZE },
  // (d) Temporal X used as the colour: the legend is decided on the text that arrived, not on the parsed dates.
  { id: "timestamp-ms-line-color-x", kind: "identical", config: { ...lineOn, colorColumn: "f" }, columns: columnsOf("TIMESTAMP"), rows: rowsWith((i) => `2024-03-01T10:30:00.${String(100 + (i % 12) * 7).padStart(3, "0")}Z`), size: SIZE },
  { id: "two-spellings-varchar-line-color-x", kind: "identical", config: { ...lineOn, colorColumn: "f" }, columns: columnsOf("VARCHAR"), rows: rowsWith((i) => `2024-0${1 + Math.floor((i % 10) / 2)}-15${i % 2 ? " 00:00:00" : ""}`), size: SIZE },
  // (e) The same temporal column on X and on Y (a table with no numeric column): the left margin reads the text.
  ...["line-chart", "scatterplot"].map((type): JsStepCase => ({
    id: `same-date-column-x-y-${type}`, kind: "identical",
    config: { chartType: type === "line-chart" ? "line" : "scatter", chartCatalogId: type, xColumn: "f", yColumn: "f" },
    columns: [col("f", "TIMESTAMP"), col("k", "VARCHAR")],
    rows: Array.from({ length: N }, (_, i) => ({ f: `2024-03-0${1 + (i % 6)}T10:30:00.000Z`, k: KS[i % 3] })), size: SIZE,
  })),
  // (f) Numeric-typed columns that hold text (the server sends a UNION member as text): drawn as they arrive.
  { id: "numeric-text-double-vertical-bar", kind: "identical", config: { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "k", yColumn: "v" }, columns: columnsOf("VARCHAR").map((c) => (c.name === "v" ? col("v", "DOUBLE") : c)), rows: Array.from({ length: N }, (_, i) => ({ f: "", v: ["1000", " 7 ", "2e3", "15"][i % 4], k: KS[i % 3] })), size: SIZE },
  { id: "numeric-text-integer-scatter", kind: "identical", config: { chartType: "scatter", chartCatalogId: "scatterplot", xColumn: "v", yColumn: "w" }, columns: [col("v", "INTEGER"), col("w", "INTEGER")], rows: Array.from({ length: N }, (_, i) => ({ v: String(value(i)), w: String((i * 5) % 9) })), size: SIZE },
  // (g) A numeric-typed X that holds many distinct texts (a server UNION member, an ENUM whose type name contains
  // "int"): the base thinned the X labels whenever every X value was text, whatever the column type said.
  ...[
    { id: "union-integer-text", type: "INTEGER", text: (i: number) => String((i * 7) % 50) },
    { id: "union-decimal-text", type: "DECIMAL(9,2)", text: (i: number) => `${(i * 7) % 50}.25` },
    { id: "enum-int-name", type: `ENUM(${Array.from({ length: 40 }, (_, j) => `'mint-${String(j).padStart(2, "0")}'`).join(",")})`, text: (i: number) => `mint-${String(i % 40).padStart(2, "0")}` },
  ].flatMap((d) =>
    [
      { chart: "line-chart", chartType: "line", extra: { yColumn: "v" } },
      { chart: "area-chart", chartType: "area", extra: { yColumn: "v" } },
      { chart: "scatterplot", chartType: "scatter", extra: { yColumn: "v" } },
      { chart: "heatmap", chartType: "heatmap", extra: { yColumn: "k" } },
      { chart: "temporal-histogram", chartType: "histogram", extra: {} },
    ].map((c): JsStepCase => ({
      id: `${d.id}-x-${c.chart}`, kind: "identical",
      config: { chartType: c.chartType, chartCatalogId: c.chart, xColumn: "s", ...c.extra },
      columns: [col("s", d.type), col("v", "DOUBLE"), col("k", "VARCHAR")],
      rows: Array.from({ length: 60 }, (_, i) => ({ s: d.text(i), v: value(i), k: KS[i % 3] })), size: SIZE,
    })),
  ),
  // Accepted deviation (c): a swatch legend on a beeswarm whose colour column has a numeric-looking type but holds booleans.
  { id: "boolean-in-double-beeswarm-color", kind: "deviation", config: { chartType: "dot", chartCatalogId: "beeswarm", xColumn: "v", colorColumn: "b" }, columns: [col("v", "DOUBLE"), col("b", "DOUBLE")], rows: Array.from({ length: N }, (_, i) => ({ v: value(i), b: i % 3 === 0 })), size: SIZE },
  // Accepted deviation (b), beyond a category: Date objects in a TIMESTAMP column used as the colour.
  { id: "date-object-timestamp-scatter-color", kind: "deviation", config: { chartType: "scatter", chartCatalogId: "scatterplot", xColumn: "v", yColumn: "w", colorColumn: "f" }, columns: [col("f", "TIMESTAMP"), col("v", "DOUBLE"), col("w", "DOUBLE")], rows: Array.from({ length: N }, (_, i) => ({ f: dateObj(i), v: value(i), w: (i * 5) % 9 })), size: SIZE },
  // The legacy histogram (no chartCatalogId) that also has a yColumn: three datasets.
  ...[
    { id: "legacy-histogram-y-varchar", rows: Array.from({ length: N }, (_, i) => ({ v: value(i), e: ESTADOS[i % 4] })), columns: [col("v", "DOUBLE"), col("e", "VARCHAR")] },
    { id: "legacy-histogram-y-numeric", rows: Array.from({ length: N }, (_, i) => ({ v: value(i), e: (i * 13) % 7 })), columns: [col("v", "DOUBLE"), col("e", "DOUBLE")] },
    { id: "legacy-histogram-y-nulls", rows: Array.from({ length: N }, (_, i) => ({ v: i % 5 === 0 ? null : value(i), e: i % 4 === 0 ? null : ESTADOS[i % 4] })), columns: [col("v", "DOUBLE"), col("e", "VARCHAR")] },
  ].map((d): JsStepCase => ({ id: d.id, kind: "identical", config: { chartType: "histogram", xColumn: "v", yColumn: "e" }, columns: d.columns, rows: d.rows, size: SIZE })),
];
