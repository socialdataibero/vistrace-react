import { describe, expect, it } from "vitest";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import { ChartSetupError } from "../../chartUtils";
import { readChartSettings, type ChartSettings } from "../../chartSettings";
import { getGoldenDataset } from "../../goldens/datasets";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import type { ChartProgram, Expr } from "../ast";
import { call, lit, ref, sub } from "../build";
import { generateChartProgram } from "../generate";
import { HELPER_NAMES } from "../helpers/catalog";
import { EQUIVALENCE_CASES, type EquivalenceCase } from "../equivalence/matrix";
import type { CleanChart, CleanExpr } from "./cleanAst";
import { printCleanChart } from "./printClean";
import { resolveChartProgram, resolveChartProgramWithChecks } from "./resolve";
import { tidyChart } from "./tidy";

type Row = Record<string, unknown>;
const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

function configFor(type: string, fields: Record<string, string>, settings?: Record<string, unknown>): ChartConfig {
  const entry = CHART_CATALOG.find((c) => c.id === type);
  return { chartType: entry?.chartType, chartCatalogId: type, ...fields, ...(settings ? { chartSettings: settings } : {}) } as unknown as ChartConfig;
}

function programOf(config: ChartConfig, columns: ColumnInfo[]): ChartProgram {
  const settings = ((config as { chartSettings?: ChartSettings }).chartSettings ?? {}) as ChartSettings;
  const result = generateChartProgram({ config, columns, settings });
  if (result.kind !== "program") throw new Error(`no program: ${result.kind}`);
  return result.program;
}

function envOf(columns: ColumnInfo[], rows: Row[]) {
  return { datos: prepareRows(rows, columns, { temporalText: "canonical" }), lenient: prepareRows(rows, columns) };
}

function resolve(config: ChartConfig, columns: ColumnInfo[], rows: Row[]) {
  return resolveChartProgramWithChecks(programOf(config, columns), envOf(columns, rows));
}

function text(config: ChartConfig, columns: ColumnInfo[], rows: Row[]): string {
  return printCleanChart(tidyChart(resolve(config, columns, rows).chart));
}

/** Every node of a clean tree. */
function* nodes(e: CleanExpr): Generator<CleanExpr> {
  yield e;
  if (e.kind === "arr") for (const item of e.items) yield* nodes(item);
  if (e.kind === "obj") for (const en of e.entries) yield* nodes("spread" in en ? en.spread : en.value);
  if (e.kind === "call") for (const a of e.args) yield* nodes(a);
}

function codeTexts(chart: CleanChart): string[] {
  const all = [...chart.prep.map((p) => p.value), chart.plot].flatMap((e) => [...nodes(e)]);
  return all.flatMap((n) => (n.kind === "code" ? [n.text] : []));
}

const PRODUCTS = ["Laptop", "Monitor", "Teclado", "Mouse", "Audífonos", "Cámara web", "Bocina", "Micrófono", "Router", "Disco SSD", "Memoria USB", "Tableta", "Impresora", "Escáner", "Proyector", "Cargador"];
const products = {
  columns: [col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")],
  rows: PRODUCTS.flatMap((product, i) =>
    [0, 1, 2].map((k) => ({ product, price: Math.round((40 + ((i * 53 + k * 31) % 900)) * 100) / 100, region: ["Norte", "Centro", "Sur"][(i + k) % 3] })),
  ),
};

describe("the acceptance example", () => {
  const config = configFor("vertical-bar", { xColumn: "product", yColumn: "price" });

  it("default settings", () => {
    expect(text(config, products.columns, products.rows)).toBe(
      [
        "Plot.plot({",
        "  width,",
        "  height,",
        "  marginBottom: 59,",
        "  marginLeft: 44,",
        '  style: { fontSize: "10px" },',
        "  grid: true,",
        "  x: { tickRotate: -45, label: null },",
        '  y: { label: "price" },',
        "  marks: [",
        '    Plot.barY(datos, Plot.groupX({ y: "mean" }, {',
        '      x: "product",',
        '      y: "price",',
        '      fill: "#14b8a6"',
        "    })),",
        '    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {',
        '      x: "product",',
        '      y: "price"',
        "    }))),",
        '    Plot.ruleY([0], { stroke: "#94a3b8" })',
        "  ]",
        "})",
      ].join("\n"),
    );
  });

  it("order desc and values", () => {
    const withSettings = configFor("vertical-bar", { xColumn: "product", yColumn: "price" }, { order: "desc", showValues: true });
    const result = resolve(withSettings, products.columns, products.rows);
    expect(result.checks).toEqual({ orderMatches: true, datesExact: null });
    const code = printCleanChart(tidyChart(result.chart));
    expect(code.split("\n")[0]).toBe('const orden = d3.groupSort(datos, (g) => -d3.mean(g, (d) => d.price), (d) => d.product);');
    expect(code).toContain("  x: { domain: orden, tickRotate: -45, label: null },");
    expect(code).toContain('text: (v) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(d3.mean(v))');
  });

  it("is pure: the same program and rows give the same tree", () => {
    const program = programOf(config, products.columns);
    const env = envOf(products.columns, products.rows);
    expect(resolveChartProgram(program, env)).toEqual(resolveChartProgram(program, env));
  });
});

describe("preparation lines", () => {
  it("a DATE category gets a guarded text conversion (fechaCat)", () => {
    const ds = getGoldenDataset("fechaCat");
    const { chart } = resolve(configFor("vertical-bar", { xColumn: "fecha", yColumn: "ingresos" }), ds.columns, ds.rows);
    expect(chart.prep.map((p) => p.name)).toEqual(["filas"]);
    expect(chart.prep[0].value).toEqual({
      kind: "code",
      text: "datos.map((d) => ({ ...d, fecha: d.fecha instanceof Date ? d.fecha.toISOString() : d.fecha }))",
    });
  });

  it("text dates get a guarded parse, and the check says it is exact (isoTxt)", () => {
    const ds = getGoldenDataset("isoTxt");
    const { chart, checks } = resolve(configFor("line-chart", { xColumn: "marca", yColumn: "carga" }), ds.columns, ds.rows);
    expect(checks.datesExact).toBe(true);
    expect(chart.prep).toEqual([
      { name: "filas", value: { kind: "code", text: 'datos.map((d) => ({ ...d, marca: d.marca == null ? d.marca : new Date(d.marca + "Z") }))' } },
    ]);
  });

  const dates = {
    columns: [col("fecha", "DATE"), col("val", "DOUBLE"), col("grupo", "VARCHAR")],
    rows: Array.from({ length: 30 }, (_, i) => ({ fecha: new Date(Date.UTC(2024, 0, 1 + (i % 10))).toJSON(), val: (i * 37) % 91, grupo: ["A", "B", "C"][i % 3] })),
  };

  it("dot comparison on a DATE category with order folds filas into puntos (two lines)", () => {
    const { chart, checks } = resolve(
      configFor("dot-comparison", { xColumn: "fecha", yColumn: "val", colorColumn: "grupo" }, { order: "desc" }),
      dates.columns,
      dates.rows,
    );
    expect(chart.prep.map((p) => p.name)).toEqual(["puntos", "orden"]);
    expect(checks.orderMatches).toBe(true);
    const puntos = chart.prep[0].value as { text: string };
    expect(puntos.text.split("\n")[1]).toBe("  datos,");
    expect(puntos.text).toContain("categoria: v[0].fecha instanceof Date ? v[0].fecha.toISOString() : v[0].fecha");
  });

  it("without order the ticks read filas, so the line stays (filas and puntos)", () => {
    const { chart } = resolve(configFor("dot-comparison", { xColumn: "fecha", yColumn: "val", colorColumn: "grupo" }), dates.columns, dates.rows);
    expect(chart.prep.map((p) => p.name)).toEqual(["filas", "puntos"]);
    expect((chart.prep[1].value as { text: string }).text.split("\n")[1]).toBe("  filas,");
  });

  it("an order on rows with a null category has a null tail and the ticks drop it", () => {
    const ds = getGoldenDataset("cats16");
    const { chart, checks } = resolve(configFor("vertical-bar", { xColumn: "categoria", yColumn: "valor" }, { order: "desc" }), ds.columns, ds.rows);
    expect(checks.orderMatches).toBe(true);
    expect((chart.prep[0].value as { text: string }).text).toMatch(/^\[\.\.\.d3\.groupSort\(datos\.filter\(\(d\) => d\.categoria != null\)/);
  });

  it("the cartogram renames instead of a celdas line when the rows are clean", () => {
    const columns = [col("columna", "INTEGER"), col("fila", "INTEGER"), col("indice", "DOUBLE"), col("nombre", "VARCHAR")];
    const rows = Array.from({ length: 12 }, (_, i) => ({ columna: i % 4, fila: Math.floor(i / 4), indice: 0.5 + i * 0.1, nombre: `P${i}` }));
    const config = configFor("grid-cartogram", { xColumn: "columna", yColumn: "fila", colorColumn: "indice", labelColumn: "nombre" });
    const clean = resolve(config, columns, rows).chart;
    expect(clean.prep).toEqual([]);
    const code = printCleanChart(tidyChart(clean));
    expect(code).toContain('x: "columna"');
    expect(code).toContain('text: "nombre"');
    expect(code).toContain("title: (d) => d.nombre + \": \" + ");
    const withNull = resolve(config, columns, rows.map((r, i) => (i === 3 ? { ...r, nombre: null } : r))).chart;
    expect(withNull.prep.map((p) => p.name)).toEqual(["celdas"]);
  });

  it("a cartogram without valid cells throws the page's ChartSetupError", () => {
    const ds = getGoldenDataset("cartInvalid");
    expect(() =>
      resolve(configFor("grid-cartogram", { xColumn: "columna", yColumn: "fila", colorColumn: "indice", labelColumn: "nombre" }), ds.columns, ds.rows),
    ).toThrow(ChartSetupError);
  });

  it("without rows the text is the generic one", () => {
    const config = configFor("vertical-bar", { xColumn: "categoria", yColumn: "valor" });
    const code = text(config, [], []);
    expect(code).toContain("  marginBottom: 36,\n  marginLeft: 36,");
    expect(code).not.toContain("ticks");
    expect(code).not.toContain("const ");
  });
});

describe("rules of the resolver", () => {
  const ds = getGoldenDataset("ventas5");
  const program = programOf(configFor("vertical-bar", { xColumn: "producto", yColumn: "ventas" }), ds.columns);
  const env = envOf(ds.columns, ds.rows);

  function withPlotKey(p: ChartProgram, key: string, value: Expr): ChartProgram {
    const plot = p.plot as Extract<Expr, { kind: "call" }>;
    const options = plot.args[0] as Extract<Expr, { kind: "obj" }>;
    return { ...p, plot: { ...plot, args: [{ kind: "obj", entries: options.entries.map((en) => ("key" in en && en.key === key ? { key, value } : en)) }] } };
  }

  it("Math is evaluated only in the size statements", () => {
    expect(() => resolveChartProgram(withPlotKey(program, "marginLeft", call.math("max", lit(1), lit(2))), env)).toThrow(/Math/);
    const sections = program.sections.map((section) => ({
      ...section,
      statements: section.statements.map((st) => (st.name === "margenIzquierdo" ? { ...st, value: call.math("max", lit(36), ref("width")) } : st)),
    }));
    expect(() => resolveChartProgram({ ...program, sections }, env)).toThrow(/size statements/);
  });

  it("never prints a subtraction (it would depend on the size)", () => {
    expect(() => resolveChartProgram(withPlotKey(program, "marginLeft", sub(ref("anchoGrafica"), lit(36))), env)).toThrow(/subtraction/);
  });

  it("width and height become references, not numbers", () => {
    const options = (resolveChartProgram(program, env).plot as { args: CleanExpr[] }).args[0] as Extract<CleanExpr, { kind: "obj" }>;
    expect(options.entries.slice(0, 2)).toEqual([
      { key: "width", value: { kind: "ref", name: "width" } },
      { key: "height", value: { kind: "ref", name: "height" } },
    ]);
  });
});

describe("over the whole equivalence matrix", () => {
  function configOf(c: EquivalenceCase): ChartConfig {
    const { base, chartSettings } = c;
    return {
      chartType: base.chartType,
      ...(base.chartCatalogId ? { chartCatalogId: base.chartCatalogId } : {}),
      ...base.fields,
      ...(base.beeswarmAnchor ? { beeswarmAnchor: base.beeswarmAnchor } : {}),
      ...(chartSettings ? { chartSettings } : {}),
    } as unknown as ChartConfig;
  }

  it("at most two prep lines in order, no helper or forbidden text, every check true, one text per case without size", () => {
    const helperCall = new RegExp(`\\b(${HELPER_NAMES.join("|")})\\(`);
    const textsByCase = new Map<string, Set<string>>();
    let resolved = 0;
    for (const c of EQUIVALENCE_CASES) {
      const ds = getGoldenDataset(c.base.datasetId);
      const config = configOf(c);
      const result = generateChartProgram({ config, columns: ds.columns, settings: readChartSettings(config) });
      if (result.kind !== "program") throw new Error(c.id);
      let out: ReturnType<typeof resolveChartProgramWithChecks>;
      try {
        out = resolveChartProgramWithChecks(result.program, envOf(ds.columns, ds.rows));
      } catch (error) {
        expect(error, c.id).toBeInstanceOf(ChartSetupError);
        expect(c.base.datasetId).toBe("cartInvalid");
        continue;
      }
      resolved++;
      const { chart, checks } = out;
      expect(chart.prep.length, c.id).toBeLessThanOrEqual(2);
      const order = ["filas", "puntos", "celdas", "orden"];
      expect(chart.prep.map((p) => order.indexOf(p.name)), c.id).toEqual([...chart.prep.map((p) => order.indexOf(p.name))].sort());
      expect(checks.orderMatches, c.id).not.toBe(false);
      expect(checks.datesExact, c.id).not.toBe(false);
      for (const t of codeTexts(chart)) {
        expect(t, c.id).not.toMatch(/function|return|=> \{|Math\.max\(|anchoGrafica|altoGrafica|background/);
        expect(t, c.id).not.toMatch(helperCall);
      }
      const key = c.id.replace(/\.\d+x\d+/, "");
      const code = printCleanChart(tidyChart(chart));
      textsByCase.set(key, (textsByCase.get(key) ?? new Set()).add(code));
    }
    expect(resolved).toBe(EQUIVALENCE_CASES.length - 1);
    for (const [key, texts] of textsByCase) expect(texts.size, key).toBe(1);
  });
});
