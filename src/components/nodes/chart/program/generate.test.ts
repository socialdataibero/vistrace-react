import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { DIRECT_CHART_IDS, type ChartSettings, type DirectChartId } from "../chartSettings";
import type { Expr } from "./ast";
import { FIELD_NAMES, REQUIRED_ROLES, ROLE_CONFIG_KEY } from "./fieldNames";
import { HELPER_NAMES } from "./helpers/catalog";
import { prepareRows } from "../sandbox/sandboxProtocol";
import { ChartSetupError } from "../chartUtils";
import { generateChartCode, generateChartProgram, type ChartCodeInput, type ChartCodeResult } from "./generate";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

const COLUMNS = [
  col("estado", "VARCHAR"),
  col("ventas", "DOUBLE"),
  col("region", "VARCHAR"),
  col("fecha", "DATE"),
  col("marca", "TIMESTAMP"),
  col("anio", "INTEGER"),
  col("lat", "DOUBLE"),
  col("lon", "DOUBLE"),
];

/** A full set of fields for each of the 19 types, over COLUMNS. */
const FIELDS: Record<DirectChartId, Partial<ChartConfig>> = {
  "vertical-bar": { xColumn: "estado", yColumn: "ventas", colorColumn: "region" },
  "horizontal-bar": { xColumn: "ventas", yColumn: "estado", colorColumn: "region" },
  "grouped-bar": { yColumn: "ventas", colorColumn: "region", facetColumn: "estado" },
  "stacked-bar": { xColumn: "estado", yColumn: "ventas", colorColumn: "region" },
  histogram: { xColumn: "ventas" },
  "temporal-histogram": { xColumn: "fecha" },
  "line-chart": { xColumn: "fecha", yColumn: "ventas" },
  "multi-series-line": { xColumn: "fecha", yColumn: "ventas", colorColumn: "region" },
  "area-chart": { xColumn: "fecha", yColumn: "ventas", colorColumn: "region" },
  scatterplot: { xColumn: "anio", yColumn: "ventas", colorColumn: "region" },
  "bubble-chart": { xColumn: "anio", yColumn: "ventas", sizeColumn: "lat", colorColumn: "region" },
  "dot-comparison": { xColumn: "estado", yColumn: "ventas", colorColumn: "region" },
  beeswarm: { xColumn: "ventas", colorColumn: "region" },
  "box-plot": { xColumn: "estado", yColumn: "ventas" },
  "faceted-dodge": { xColumn: "ventas", facetColumn: "estado", colorColumn: "region" },
  "barcode-strip-plot": { xColumn: "ventas", yColumn: "estado", colorColumn: "region" },
  heatmap: { xColumn: "estado", yColumn: "region", colorColumn: "ventas" },
  "grid-cartogram": { xColumn: "anio", yColumn: "lat", colorColumn: "ventas", labelColumn: "estado" },
  "link-chart": { xColumn: "lat", yColumn: "lon", x2Column: "anio", y2Column: "ventas", colorColumn: "region", labelColumn: "estado" },
};

/** Rows as the server sends them over COLUMNS: DATE and TIMESTAMP as Date.toJSON() text. */
const ROWS: Record<string, unknown>[] = Array.from({ length: 10 }, (_, i) => ({
  estado: ["Norte", "Sur", "Este", "Oeste", "Centro"][i % 5],
  ventas: 100 + i * 37,
  region: ["a", "b"][i % 2],
  fecha: new Date(Date.UTC(2024, i, 1)).toJSON(),
  marca: new Date(Date.UTC(2024, 0, 1, i)).toJSON(),
  anio: 2020 + (i % 4),
  lat: i % 3,
  lon: Math.floor(i / 3),
}));

/** The same rows with the dates written as text without a zone (a JavaScript step, a VARCHAR column). */
const TEXT_DATES = ROWS.map((row) => ({ ...row, fecha: String(row.fecha).slice(0, 19), marca: String(row.marca).slice(0, 16) }));

function input(chart: string, fields: Partial<ChartConfig>, columns: ColumnInfo[] = COLUMNS, settings: ChartSettings = {}): ChartCodeInput {
  const entry = CHART_CATALOG.find((candidate) => candidate.id === chart);
  return { config: { chartType: entry?.chartType ?? "bar", chartCatalogId: chart, ...fields }, columns, settings };
}

function rowsFor(raw: Record<string, unknown>[], columns: ColumnInfo[]) {
  return { canonical: prepareRows(raw, columns, { temporalText: "canonical" }), lenient: prepareRows(raw, columns) };
}

function resultOf(
  chart: string,
  fields: Partial<ChartConfig>,
  columns: ColumnInfo[] = COLUMNS,
  settings: ChartSettings = {},
  raw: Record<string, unknown>[] = ROWS,
): ChartCodeResult {
  return generateChartCode({ ...input(chart, fields, columns, settings), rows: rowsFor(raw, columns) });
}

function codeOf(
  chart: string,
  fields: Partial<ChartConfig>,
  columns?: ColumnInfo[],
  settings?: ChartSettings,
  raw?: Record<string, unknown>[],
): string {
  const result = resultOf(chart, fields, columns, settings, raw);
  if (result.kind !== "code") throw new Error(`No code: ${result.kind}`);
  return result.code;
}

/** Words and helper names the clean code must never contain. */
function expectClean(code: string): void {
  for (const word of ["function", "return", "=> {", "background", "Math.max(", "anchoGrafica", "altoGrafica"]) {
    expect(code).not.toContain(word);
  }
  for (const name of HELPER_NAMES) expect(code).not.toContain(`${name}(`);
  const lines = code.split("\n");
  const consts = lines.filter((line) => line.startsWith("const "));
  expect(consts.length).toBeLessThanOrEqual(2);
  for (const line of consts) expect(line).toMatch(/^const (filas|puntos|celdas|orden) = /);
  expect(lines[lines.length - 1]).toBe("})");
}

function walk(expr: Expr, visit: (expr: Expr, parent: Expr | null) => void, parent: Expr | null = null): void {
  visit(expr, parent);
  switch (expr.kind) {
    case "arr":
      expr.items.forEach((item) => walk(item, visit, expr));
      break;
    case "obj":
      expr.entries.forEach((entry) => walk("spread" in entry ? entry.spread : entry.value, visit, expr));
      break;
    case "call":
      expr.args.forEach((arg) => walk(arg, visit, expr));
      break;
    case "sub":
      walk(expr.left, visit, expr);
      walk(expr.right, visit, expr);
      break;
    case "cond":
      walk(expr.test, visit, expr);
      walk(expr.then, visit, expr);
      walk(expr.else, visit, expr);
      break;
    default:
  }
}

describe("generateChartProgram: result kinds", () => {
  it("not-ready when a required field is missing, checked first", () => {
    expect(generateChartProgram(input("vertical-bar", { xColumn: "estado" })).kind).toBe("not-ready");
    expect(generateChartProgram({ config: {}, columns: COLUMNS, settings: {} }).kind).toBe("not-ready");
  });

  it("not-convertible for charts that are not direct", () => {
    expect(generateChartProgram(input("treemap", { xColumn: "estado", yColumn: "ventas" })).kind).toBe("not-convertible");
    expect(generateChartProgram(input("waffle-chart", { xColumn: "estado", yColumn: "ventas" })).kind).toBe("not-convertible");
    expect(generateChartProgram({ config: { chartType: "grid", chartCatalogId: "unknown", xColumn: "a", yColumn: "b", colorColumn: "c" }, columns: [], settings: {} }).kind).toBe("not-convertible");
    expect(generateChartProgram({ config: { chartType: "stackedBar", chartCatalogId: "unknown", xColumn: "a", yColumn: "b", colorColumn: "c" }, columns: [], settings: {} }).kind).toBe("not-convertible");
  });

  it("empty when a legacy alias is ready but misses what the type draws", () => {
    // `dot` asks only for X in the legacy rules; dot-comparison needs Y as well.
    const result = generateChartProgram({ config: { chartType: "dot", chartCatalogId: "unknown", xColumn: "estado" }, columns: COLUMNS, settings: {} });
    expect(result.kind).toBe("empty");
  });

  it("the aliases of the legacy dispatch reach the 19 types", () => {
    const aliases: Array<[ChartConfig["chartType"], string]> = [["bar", "vertical-bar"], ["barY", "vertical-bar"], ["barX", "horizontal-bar"], ["line", "line-chart"], ["area", "area-chart"], ["scatter", "scatterplot"], ["box", "box-plot"]];
    for (const [chartType, chart] of aliases) {
      const result = generateChartProgram({ config: { chartType, chartCatalogId: "unknown", xColumn: "fecha", yColumn: "ventas" }, columns: COLUMNS, settings: {} });
      expect(result.kind === "program" && result.chart).toBe(chart);
    }
  });

  it("the required roles agree with the catalog", () => {
    for (const chart of DIRECT_CHART_IDS) {
      const entry = CHART_CATALOG.find((candidate) => candidate.id === chart);
      const requiredByCatalog = Object.entries(entry?.fields ?? {}).filter(([, need]) => need === "required").map(([field]) => field).sort();
      const keys = { x: "x", y: "y", x2: "x2", y2: "y2", color: "color", size: "size", label: "label", facet: "facet" };
      const mine = REQUIRED_ROLES[chart].map((role) => keys[role]).sort();
      // The generator may ask for more than the catalog (multi-series-line, barcode-strip-plot) but never less.
      for (const field of requiredByCatalog) expect(mine).toContain(field);
    }
  });
});

describe("generateChartProgram: every type", () => {
  it.each(DIRECT_CHART_IDS)("%s gives a program, valid clean code and valid names", (chart) => {
    const result = generateChartProgram(input(chart, FIELDS[chart]));
    expect(result.kind).toBe("program");
    if (result.kind !== "program") return;
    expect(result.chart).toBe(chart);
    const names = result.program.sections.flatMap((sec) => sec.statements.map((st) => st.name));
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(/^[a-z][A-Za-z]*$/);
      expect((HELPER_NAMES as readonly string[]).includes(name)).toBe(false);
    }
    const code = codeOf(chart, FIELDS[chart]);
    expectClean(code);
    // The frame compiles code with const lines as a body; one expression is a body too.
    expect(() => new Function("Plot", "d3", "datos", "width", "height", code)).not.toThrow();
  });

  it.each(DIRECT_CHART_IDS)("%s has no header by default and starts with Plot.plot or a const line", (chart) => {
    const code = codeOf(chart, FIELDS[chart]);
    expect(code.startsWith("Plot.plot({\n") || code.startsWith("const ")).toBe(true);
    expect(code).not.toContain("//");
  });

  it.each(DIRECT_CHART_IDS)("%s names every column it reads in the code, never a constant", (chart) => {
    const code = codeOf(chart, FIELDS[chart]);
    for (const [role, constName] of Object.entries(FIELD_NAMES[chart])) {
      const column = FIELDS[chart][ROLE_CONFIG_KEY[role as keyof typeof ROLE_CONFIG_KEY]];
      if (!column) continue;
      // The barcode reads its colour only at run time, and may not need every constant.
      if (chart === "barcode-strip-plot" && role === "color") continue;
      expect(code.includes(JSON.stringify(column)) || code.includes(`d.${column}`)).toBe(true);
      expect(code).not.toContain(`const ${constName} =`);
    }
  });

  it.each(DIRECT_CHART_IDS)("%s never passes undefined as an option, except the stacked log type", (chart) => {
    const result = generateChartProgram(input(chart, FIELDS[chart]));
    if (result.kind !== "program") throw new Error("no program");
    const visit = (expr: Expr, parent: Expr | null) => {
      if (expr.kind === "lit" && expr.value === undefined) {
        expect(chart).toBe("stacked-bar");
        expect(parent?.kind).toBe("cond");
      }
    };
    result.program.sections.forEach((sec) => sec.statements.forEach((st) => walk(st.value, visit)));
    walk(result.program.plot, visit);
  });

  it.each(DIRECT_CHART_IDS)("%s puts the Plot.plot keys of the program in a fixed order", (chart) => {
    const result = generateChartProgram(input(chart, FIELDS[chart]));
    if (result.kind !== "program") throw new Error("no program");
    const plot = result.program.plot;
    if (plot.kind !== "call") throw new Error("not a call");
    const options = plot.args[0];
    if (options.kind !== "obj") throw new Error("not an object");
    const keys = options.entries.map((entry) => ("key" in entry ? entry.key : "..."));
    const order = ["width", "height", "marginLeft", "marginBottom", "marginTop", "marginRight", "grid", "style", "fx", "x", "y", "color", "marks"];
    const positions = keys.map((key) => order.indexOf(key));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(keys.slice(0, 2)).toEqual(["width", "height"]);
    expect(keys[keys.length - 1]).toBe("marks");
  });

  it.each(DIRECT_CHART_IDS)("%s prints the Plot.plot keys in a fixed order", (chart) => {
    const code = codeOf(chart, FIELDS[chart]);
    const body = code.slice(code.indexOf("Plot.plot({\n"));
    const keys = [...body.matchAll(/^  ([A-Za-z]+)[:,]/gm)].map((match) => match[1]);
    const order = ["width", "height", "margin", "marginTop", "marginRight", "marginBottom", "marginLeft", "style", "grid", "fx", "x", "y", "color", "marks"];
    const positions = keys.map((key) => order.indexOf(key));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(keys.slice(0, 2)).toEqual(["width", "height"]);
    expect(keys[keys.length - 1]).toBe("marks");
    expect(body.startsWith("Plot.plot({\n  width,\n  height,\n")).toBe(true);
  });

  it("the text does not change between two generations of the same input", () => {
    for (const chart of DIRECT_CHART_IDS) {
      expect(codeOf(chart, FIELDS[chart])).toBe(codeOf(chart, FIELDS[chart]));
    }
  });

  it("unrelated config keys (title, caption, other fields) never change the text", () => {
    const base = codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" });
    expect(codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas", title: "Hola", caption: "Pie", sizeColumn: "lat", facetColumn: "region" })).toBe(base);
  });
});

describe("generateChartCode: result kinds, header and rows", () => {
  it("passes on the kinds that have no program", () => {
    const rows = rowsFor(ROWS, COLUMNS);
    expect(generateChartCode({ ...input("vertical-bar", { xColumn: "estado" }), rows }).kind).toBe("not-ready");
    expect(generateChartCode({ ...input("treemap", { xColumn: "estado", yColumn: "ventas" }), rows }).kind).toBe("not-convertible");
    expect(generateChartCode({ config: { chartType: "dot", chartCatalogId: "unknown", xColumn: "estado" }, columns: COLUMNS, settings: {}, rows }).kind).toBe("empty");
  });

  it("a setup error on these rows is a message, the same text the page shows", () => {
    const noCell = ROWS.map((row) => ({ ...row, ventas: "sin dato" }));
    const result = resultOf("grid-cartogram", FIELDS["grid-cartogram"], COLUMNS, {}, noCell);
    expect(result).toEqual({ kind: "setup", message: new ChartSetupError("grid-columns-invalid").message });
  });

  it("a cartogram with no rows yet gives its generic text, not the page's error", () => {
    const result = resultOf("grid-cartogram", FIELDS["grid-cartogram"], COLUMNS, {}, []);
    if (result.kind !== "code") throw new Error(result.kind);
    expect(result.code).not.toContain("const celdas");
    expect(result.code).toContain('scheme: "blues"');
  });

  it("a header becomes comment lines on top, without line breaks inside", () => {
    const header = [t("charts.codeStep.starterLine1"), `${t("charts.codeStep.starterLine2")}\nPlot.plot()`];
    const result = generateChartCode({ ...input("vertical-bar", FIELDS["vertical-bar"]), rows: rowsFor(ROWS, COLUMNS), header });
    if (result.kind !== "code") throw new Error(result.kind);
    const lines = result.code.split("\n");
    expect(lines[0]).toBe(`// ${t("charts.codeStep.starterLine1")}`);
    expect(lines[1]).toBe(`// ${t("charts.codeStep.starterLine2")}Plot.plot()`);
    expect(lines.slice(2).join("\n")).toBe(codeOf("vertical-bar", FIELDS["vertical-bar"]));
  });

  it("without rows the text is the generic one: default margins, no rotation, no formats, no lines", () => {
    const code = codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" }, COLUMNS, {}, []);
    expect(code.startsWith("Plot.plot({\n  width,\n  height,\n  marginBottom: 36,\n  marginLeft: 36,\n")).toBe(true);
    expect(code).not.toContain("tickRotate");
    expect(code).not.toContain("tickFormat");
    expect(code).not.toContain("ticks:");
  });

  it("the numbers are computed on the canonical rows and the rows are never changed", () => {
    const rows = rowsFor(ROWS, COLUMNS);
    const before = JSON.stringify(rows);
    const code = generateChartCode({ ...input("vertical-bar", { xColumn: "estado", yColumn: "ventas" }), rows });
    expect(JSON.stringify(rows)).toBe(before);
    // Values of 10,000 and more widen the left margin of the same chart.
    const big = generateChartCode({
      ...input("vertical-bar", { xColumn: "estado", yColumn: "ventas" }),
      rows: rowsFor(ROWS.map((row) => ({ ...row, ventas: Number(row.ventas) * 1000 })), COLUMNS),
    });
    expect(code.kind === "code" && big.kind === "code" && code.code !== big.code).toBe(true);
  });
});

describe("generateChartProgram: size and scale columns", () => {
  it("reads a chart type alias whose catalog id has no entry", () => {
    const result = generateChartProgram({ config: { chartType: "bar", chartCatalogId: "unknown", xColumn: "estado", yColumn: "ventas" }, columns: COLUMNS, settings: {} });
    if (result.kind !== "program") throw new Error("no program");
    expect(result.chart).toBe("vertical-bar");
  });

  it("prints the size as width and height, with no minimum", () => {
    const code = codeOf("vertical-bar", FIELDS["vertical-bar"]);
    expect(code).toContain("Plot.plot({\n  width,\n  height,\n");
    expect(code).not.toContain("Math.max");
  });

  it("computes scaleColumns as ChartNode does", () => {
    const grouped = generateChartProgram(input("grouped-bar", FIELDS["grouped-bar"]));
    const faceted = generateChartProgram(input("faceted-dodge", FIELDS["faceted-dodge"]));
    const bubble = generateChartProgram(input("bubble-chart", FIELDS["bubble-chart"]));
    if (grouped.kind !== "program" || faceted.kind !== "program" || bubble.kind !== "program") throw new Error("no program");
    expect(grouped.scaleColumns).toEqual({ x: "region", y: "ventas", fx: "estado", color: "region", r: undefined });
    expect(faceted.scaleColumns).toEqual({ x: "ventas", y: "ventas", fx: "estado", color: "region", r: undefined });
    expect(bubble.scaleColumns).toMatchObject({ x: "anio", y: "ventas", color: "region", r: "lat" });
  });
});

describe("generateChartCode: data lines", () => {
  const line = { xColumn: "fecha", yColumn: "ventas" };
  const textColumns = [col("fecha", "VARCHAR"), col("ventas", "DOUBLE")];

  it("a numeric temporal X needs nothing", () => {
    expect(codeOf("line-chart", { xColumn: "anio", yColumn: "ventas" })).not.toContain("filas");
  });

  it("a DATE or TIMESTAMP X needs no line: the frame already reads the server's text as dates", () => {
    const dated = codeOf("line-chart", line);
    expect(dated).not.toContain("filas");
    expect(dated).toContain('Plot.line(datos, { x: "fecha", y: "ventas", stroke: "#14b8a6" })');
    expect(codeOf("line-chart", { xColumn: "marca", yColumn: "ventas" })).not.toContain("filas");
  });

  it("a text or unknown temporal X is converted in filas, guarded, and every mark reads filas", () => {
    for (const columns of [textColumns, [col("ventas", "DOUBLE")]]) {
      const code = codeOf("line-chart", line, columns, {}, TEXT_DATES);
      const filas = 'const filas = datos.map((d) => ({ ...d, fecha: d.fecha == null ? d.fecha : new Date(d.fecha + "Z") }));';
      expect(code.startsWith(`${filas}\nPlot.plot({`)).toBe(true);
      expect(code.split(filas)[1].includes("datos")).toBe(false);
      expect(code).toContain('Plot.line(filas, { x: "fecha", y: "ventas", stroke: "#14b8a6" })');
    }
  });

  it("the parse form follows the text: with a zone, date only, or with a space", () => {
    const zoned = codeOf("line-chart", line, textColumns, {}, ROWS);
    expect(zoned).toContain("fecha: d.fecha == null ? d.fecha : new Date(d.fecha) }));");
    const dateOnly = codeOf("line-chart", line, textColumns, {}, ROWS.map((row) => ({ ...row, fecha: String(row.fecha).slice(0, 10) })));
    expect(dateOnly).toContain("fecha: d.fecha == null ? d.fecha : new Date(d.fecha) }));");
    const spaced = codeOf("line-chart", line, textColumns, {}, TEXT_DATES.map((row) => ({ ...row, fecha: String(row.fecha).replace("T", " ") })));
    expect(spaced).toContain('fecha: d.fecha == null ? d.fecha : new Date(d.fecha.replace(" ", "T") + "Z") }));');
  });

  it("a DATE column used as a category becomes text, guarded", () => {
    const code = codeOf("vertical-bar", { xColumn: "fecha", yColumn: "ventas" });
    expect(code).toContain("const filas = datos.map((d) => ({ ...d, fecha: d.fecha instanceof Date ? d.fecha.toISOString() : d.fecha }));");
    expect(code).toContain("Plot.barY(filas,");
  });

  it("every used DATE column except the temporal X becomes text", () => {
    const code = codeOf("line-chart", { xColumn: "fecha", yColumn: "ventas", colorColumn: "marca" });
    expect(code).toContain("const filas = datos.map((d) => ({ ...d, marca: d.marca instanceof Date ? d.marca.toISOString() : d.marca }));");
    expect(code).toContain('Plot.line(filas, { x: "fecha", y: "ventas", stroke: "marca" })');
  });

  it("needing both makes one line: text first, then the parse", () => {
    const columns = [col("marca", "VARCHAR"), col("ventas", "DOUBLE"), col("fecha", "DATE")];
    const code = codeOf("line-chart", { xColumn: "marca", yColumn: "ventas", colorColumn: "fecha" }, columns, {}, TEXT_DATES.map((row) => ({ ...row, fecha: ROWS[0].fecha })));
    expect(code).toContain(
      'const filas = datos.map((d) => ({ ...d, fecha: d.fecha instanceof Date ? d.fecha.toISOString() : d.fecha, marca: d.marca == null ? d.marca : new Date(d.marca + "Z") }));',
    );
  });

  it("a column missing from the columns counts as unknown: never text, parsed as X", () => {
    expect(codeOf("vertical-bar", { xColumn: "fecha", yColumn: "ventas" }, [col("ventas", "DOUBLE")])).not.toContain("filas");
    const scatter = codeOf("scatterplot", { xColumn: "fecha", yColumn: "ventas" }, [col("ventas", "DOUBLE")], {}, TEXT_DATES);
    expect(scatter).toContain('const filas = datos.map((d) => ({ ...d, fecha: d.fecha == null ? d.fecha : new Date(d.fecha + "Z") }));');
    expect(scatter).toContain("Plot.dot(filas,");
  });

  it("the types that are not temporal never parse dates", () => {
    expect(codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" }, [col("estado", "VARCHAR"), col("ventas", "DOUBLE")])).not.toContain("filas");
    expect(codeOf("histogram", { xColumn: "estado" }, [col("estado", "VARCHAR")])).not.toContain("filas");
  });
});

describe("generateChartCode: settings", () => {
  it("passes the resolved settings to the emitters", () => {
    const code = codeOf("vertical-bar", { xColumn: "estado", yColumn: "ventas" }, COLUMNS, { xLabels: "vertical", grid: "off", aggregate: "mean" });
    expect(code).toContain("tickRotate: -90");
    expect(code).not.toContain("grid:");
    expect(code).toContain('groupX({ y: "mean" }');
  });

  it("ignores the settings that do not apply to the type", () => {
    const base = codeOf("line-chart", FIELDS["line-chart"]);
    expect(codeOf("line-chart", FIELDS["line-chart"], COLUMNS, { xLabels: "vertical", order: "desc", aggregate: "min", showValues: true })).toBe(base);
  });
});
