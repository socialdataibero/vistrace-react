import fs from "node:fs";
import path from "node:path";
import * as Plot from "@observablehq/plot";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import { installChartSandbox, type ChartSandbox } from "@/test/chartSandboxRuntime";
import type { ChartWarning } from "@/lib/chartWarnings";
import { GOLDEN_CASES, goldenFileOf, type GoldenCase, type GoldenTypeId } from "../../goldens/goldenCases";
import { getGoldenDataset } from "../../goldens/datasets";
import { JS_STEP_CASES } from "../../goldens/jsStepShapeCases";
import { installJsdomStubs } from "../../goldens/jsdomStubs";
import { normalizeCleanPair, normalizeIds } from "../../goldens/normalizeMarkup";
import type { ChartSettings } from "../../chartSettings";
import { readChartSettings } from "../../chartSettings";
import { ChartSetupError } from "../../chartUtils";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import { HELPER_NAMES } from "../helpers/catalog";
import { generateChartCode, generateChartProgram, type ChartCodeResult } from "../generate";
import { renderDirectChart } from "../renderDirectChart";

/**
 * Equivalence of the clean code. The clean text printed for the «Código» tab, run by the frame runtime with the rows
 * the frame gives every code chart (lenient preparation), must draw what the page draws from the same program on its
 * own rows (canonical preparation). Before comparing, the page's compact legend style is removed (it is the accepted
 * difference «tamaño de la leyenda») and `background: transparent`, which draws nothing, is removed from svg styles.
 * The roots' styles are compared as drawn: the frame's paper and ink sit on its container, not on the chart.
 *
 * Every golden case runs at default settings; on top of that, every applicable value of every setting runs on one or two
 * base cases per type, plus the eight named combinations. This module also holds the extra cases, the data stress
 * matrix and the form check, so that the forbidden-content test can regenerate every text without running the
 * frame.
 */
export type Row = Record<string, unknown>;
export type Size = { width: number; height: number };

export interface EquivalenceCase {
  id: string;
  /** The golden file (type) the case belongs to. */
  file: GoldenTypeId;
  base: GoldenCase;
  /** Absent for the default cases, which are also compared with the golden. */
  chartSettings?: ChartSettings;
}

const goldenFile = (goldenCase: GoldenCase) => goldenFileOf(goldenCase) as GoldenTypeId;

// ── settings: applicable values per type ──
type Plan = {
  xLabels?: ChartSettings["xLabels"][];
  order?: ChartSettings["order"][];
  aggregate?: ChartSettings["aggregate"][];
  grid?: ChartSettings["grid"][];
  showValues?: boolean[];
};
const LABELS = ["horizontal", "diagonal", "vertical"] as const;
const ORDER = ["desc", "asc"] as const;
const AGG = ["sum", "mean", "median", "min", "max"] as const;
const GRID = ["on", "off"] as const;
const BOOL = [true, false] as const;
const PLAN: Record<GoldenTypeId, Plan> = {
  "vertical-bar": { xLabels: [...LABELS], order: [...ORDER], aggregate: [...AGG], grid: [...GRID], showValues: [...BOOL] },
  "horizontal-bar": { order: [...ORDER], aggregate: [...AGG], grid: [...GRID], showValues: [...BOOL] },
  "grouped-bar": { xLabels: [...LABELS], aggregate: [...AGG], grid: [...GRID], showValues: [...BOOL] },
  "stacked-bar": { xLabels: [...LABELS], order: [...ORDER], aggregate: [...AGG], grid: [...GRID] },
  histogram: { grid: [...GRID] },
  "temporal-histogram": { grid: [...GRID] },
  "line-chart": { grid: [...GRID] },
  "multi-series-line": { grid: [...GRID] },
  "area-chart": { grid: [...GRID] },
  scatterplot: { grid: [...GRID] },
  "bubble-chart": { grid: [...GRID] },
  "dot-comparison": { xLabels: [...LABELS], order: [...ORDER], aggregate: [...AGG], grid: [...GRID], showValues: [...BOOL] },
  beeswarm: { grid: [...GRID] },
  "box-plot": { xLabels: [...LABELS], grid: [...GRID] },
  "faceted-dodge": { xLabels: [...LABELS], grid: [...GRID] },
  "barcode-strip-plot": { grid: [...GRID] },
  heatmap: { xLabels: [...LABELS], aggregate: [...AGG], grid: [...GRID] },
  "grid-cartogram": { showValues: [...BOOL] },
  "link-chart": { grid: [...GRID] },
};

const sized = (type: GoldenTypeId) => GOLDEN_CASES.filter((c) => c.chartCatalogId === type && c.size.width === 400);
const hasColor = (c: GoldenCase) => Boolean(c.fields.colorColumn);

/** One or two base cases per type: the first plain one and the first with a colour column (when they exist). */
function baseCases(type: GoldenTypeId): GoldenCase[] {
  const all = sized(type).filter((c) => c.datasetId !== "cartInvalid");
  const picked: GoldenCase[] = [];
  const plain = all.find((c) => !hasColor(c));
  const colored = all.find(hasColor);
  if (plain) picked.push(plain);
  if (colored && colored !== plain) picked.push(colored);
  if (picked.length === 0 && all[0]) picked.push(all[0]);
  return picked;
}

/** Whether a setting value applies to the base case (the conditional cells of the plan). */
function applies(type: GoldenTypeId, key: keyof Plan, base: GoldenCase): boolean {
  if (key === "showValues" && (type === "vertical-bar" || type === "horizontal-bar")) return !hasColor(base);
  if (key === "aggregate" && type === "heatmap") return hasColor(base);
  return true;
}

function build(): EquivalenceCase[] {
  const out: EquivalenceCase[] = [];
  for (const goldenCase of GOLDEN_CASES) {
    out.push({ id: `default:${goldenCase.id}`, file: goldenFile(goldenCase), base: goldenCase });
  }
  for (const type of Object.keys(PLAN) as GoldenTypeId[]) {
    for (const base of baseCases(type)) {
      for (const key of Object.keys(PLAN[type]) as (keyof Plan)[]) {
        if (!applies(type, key, base)) continue;
        for (const value of PLAN[type][key] as (string | boolean)[]) {
          out.push({ id: `setting:${base.id}:${key}=${String(value)}`, file: type, base, chartSettings: { [key]: value } as ChartSettings });
        }
      }
    }
  }
  const verticalBase = baseCases("vertical-bar")[0];
  const named: [GoldenTypeId, GoldenCase | undefined, string, ChartSettings][] = [
    ["vertical-bar", verticalBase, "desc+values", { order: "desc", showValues: true }],
    ["vertical-bar", verticalBase, "asc+vertical", { order: "asc", xLabels: "vertical" }],
    ["vertical-bar", verticalBase, "diagonal+median", { xLabels: "diagonal", aggregate: "median" }],
    ["vertical-bar", verticalBase, "off-grid+values", { grid: "off", showValues: true }],
    ["horizontal-bar", baseCases("horizontal-bar")[0], "desc", { order: "desc" }],
    ["stacked-bar", baseCases("stacked-bar")[0], "desc", { order: "desc" }],
    ["dot-comparison", baseCases("dot-comparison")[0], "desc", { order: "desc" }],
    ["grid-cartogram", baseCases("grid-cartogram")[0], "values-off", { showValues: false }],
  ];
  for (const [type, base, label, chartSettings] of named) {
    if (base) out.push({ id: `combo:${base.id}:${label}`, file: type, base, chartSettings });
  }
  if (new Set(out.map((c) => c.id)).size !== out.length) throw new Error("Duplicate equivalence case ids");
  return out;
}

export const EQUIVALENCE_CASES: readonly EquivalenceCase[] = build();

export function configOf(equivalenceCase: EquivalenceCase): ChartConfig {
  const { base, chartSettings } = equivalenceCase;
  return {
    chartType: base.chartType,
    ...(base.chartCatalogId ? { chartCatalogId: base.chartCatalogId } : {}),
    ...base.fields,
    ...(base.beeswarmAnchor ? { beeswarmAnchor: base.beeswarmAnchor } : {}),
    ...(chartSettings ? { chartSettings } : {}),
  } as unknown as ChartConfig;
}

/** A catalog chart's config from its catalog id, its fields and its settings. */
export function configFor(type: string, fields: Record<string, string>, settings?: Record<string, unknown>): ChartConfig {
  const entry = CHART_CATALOG.find((c) => c.id === type);
  if (!entry) throw new Error(`unknown catalog type ${type}`);
  return { chartType: entry.chartType, chartCatalogId: type, ...fields, ...(settings ? { chartSettings: settings } : {}) } as unknown as ChartConfig;
}

// ── generation and comparison ──

/** The two row preparations: as the page draws them, and as the frame receives them. */
export function prepareBoth(rows: Row[], columns: ColumnInfo[]): { canonical: Row[]; lenient: Row[] } {
  return { canonical: prepareRows(rows, columns, { temporalText: "canonical" }), lenient: prepareRows(rows, columns) };
}

/** The clean code of a chart over rows, with jsdom stubs at `size` installed (the text must not depend on it). */
export function cleanCodeOf(config: ChartConfig, columns: ColumnInfo[], rows: Row[], size: Size = { width: 400, height: 220 }): ChartCodeResult {
  const restore = installJsdomStubs(size);
  try {
    return generateChartCode({ config, columns, settings: readChartSettings(config), rows: prepareBoth(rows, columns) });
  } finally {
    restore();
  }
}

export type CleanComparison =
  | { status: "equal"; code: string; warningsEqual: boolean }
  | { status: "differs"; code: string; warningsEqual: boolean; page: string; frame: string }
  | { status: "both-refuse"; message: string }
  | { status: "failed"; reason: string; code?: string };

/** Where two normalised markups part, for a readable failure message. */
export function firstDifference(page: string, frame: string): string {
  let i = 0;
  while (i < page.length && page[i] === frame[i]) i++;
  return `PAGE  …${page.slice(Math.max(0, i - 160), i + 240)}\nFRAME …${frame.slice(Math.max(0, i - 160), i + 240)}`;
}

/**
 * Draws `code` in the frame on `rows` (lenient preparation) and the page's chart for `config` on the same rows
 * (canonical preparation), both at `size`, and compares the normalised markup. With no `code`, the clean code is
 * generated on the same rows. A generation result of `setup` must match a `ChartSetupError` of the page, with the
 * same message; the frame is then not run.
 */
export async function compareCleanWithPage(
  sandbox: ChartSandbox,
  input: { config: ChartConfig; columns: ColumnInfo[]; rows: Row[]; size: Size; code?: string },
): Promise<CleanComparison> {
  const { config, columns, rows, size } = input;
  const settings = readChartSettings(config);
  const prepared = prepareBoth(rows, columns);
  const restore = installJsdomStubs(size);
  try {
    const program = generateChartProgram({ config, columns, settings });
    if (program.kind !== "program") return { status: "failed", reason: `no program: ${program.kind}` };
    let code = input.code;
    let setupMessage: string | undefined;
    if (code === undefined) {
      const generated = generateChartCode({ config, columns, settings, rows: prepared });
      if (generated.kind === "setup") setupMessage = generated.message;
      else if (generated.kind !== "code") return { status: "failed", reason: `generator returned ${generated.kind}` };
      else code = generated.code;
    }
    let page: ReturnType<typeof renderDirectChart> | undefined;
    let pageError: unknown;
    try {
      page = renderDirectChart({ Plot, program: program.program, datos: prepared.canonical, columns, plotSize: size, scaleColumns: program.scaleColumns });
    } catch (error) {
      pageError = error;
    }
    if (setupMessage !== undefined) {
      if (!(pageError instanceof ChartSetupError)) return { status: "failed", reason: `generator refused (${setupMessage}) but the page drew` };
      if (pageError.message !== setupMessage) return { status: "failed", reason: `setup messages differ: "${setupMessage}" / "${pageError.message}"` };
      return { status: "both-refuse", message: setupMessage };
    }
    if (code === undefined) return { status: "failed", reason: "no code" };
    if (!page) return { status: "failed", reason: `the page threw: ${String(pageError)}`, code };
    const drawn = await sandbox.draw({ codigo: code, datos: prepared.lenient, columnas: columns, totalFilas: rows.length, size });
    if (drawn.answer?.tipo !== "dibujada") return { status: "failed", reason: `the frame answered ${JSON.stringify(drawn.answer)}`, code };
    const pair = normalizeCleanPair(drawn.html, page.markup);
    const warningsEqual = JSON.stringify(drawn.answer.avisos ?? []) === JSON.stringify(page.rawWarnings);
    if (pair.frame === pair.page) return { status: "equal", code, warningsEqual };
    return { status: "differs", code, warningsEqual, page: pair.page, frame: pair.frame };
  } finally {
    restore();
  }
}

/** Asserts a comparison is equal (markup and warnings), with the code and the first difference on failure. */
export function expectEqual(result: CleanComparison, label: string): void {
  if (result.status === "differs") {
    expect.fail(`${label}: frame differs from page\n${result.code}\n${firstDifference(result.page, result.frame)}`);
  }
  if (result.status === "failed") expect.fail(`${label}: ${result.reason}\n${result.code ?? ""}`);
  expect(result.status, label).toBe("equal");
  if (result.status === "equal") expect(result.warningsEqual, `${label}: warnings differ`).toBe(true);
}

// ── the matrix check ──
const GOLDEN_DIR = `${path.resolve(process.cwd(), "src/components/nodes/chart/goldens/__goldens__")}/`;
interface StoredGolden {
  state: string;
  markup: string;
  warnings: ChartWarning[];
}
const goldenCache = new Map<string, Record<string, StoredGolden>>();
function storedGolden(goldenCase: GoldenCase): StoredGolden | undefined {
  const file = goldenFile(goldenCase);
  if (!goldenCache.has(file)) goldenCache.set(file, JSON.parse(fs.readFileSync(`${GOLDEN_DIR}${file}.json`, "utf8")) as Record<string, StoredGolden>);
  return goldenCache.get(file)?.[goldenCase.id];
}

/** Runs one matrix case: generation, frame side (lenient rows), page side (canonical rows), golden. */
export async function checkEquivalence(sandbox: ChartSandbox, equivalenceCase: EquivalenceCase): Promise<void> {
  const { base } = equivalenceCase;
  const dataset = getGoldenDataset(base.datasetId);
  const config = configOf(equivalenceCase);
  const result = await compareCleanWithPage(sandbox, { config, columns: dataset.columns, rows: dataset.rows, size: base.size });
  if (base.datasetId === "cartInvalid") {
    expect(result.status, JSON.stringify(result)).toBe("both-refuse");
    return;
  }
  expectEqual(result, equivalenceCase.id);
  if (!equivalenceCase.chartSettings) {
    const golden = storedGolden(base);
    expect(golden, `missing golden for ${base.id}`).toBeDefined();
    const program = generateChartProgram({ config, columns: dataset.columns, settings: readChartSettings(config) });
    if (program.kind !== "program") throw new Error("no program");
    const restore = installJsdomStubs(base.size);
    try {
      const page = renderDirectChart({
        Plot,
        program: program.program,
        datos: prepareRows(dataset.rows, dataset.columns, { temporalText: "canonical" }),
        columns: dataset.columns,
        plotSize: base.size,
        scaleColumns: program.scaleColumns,
      });
      expect(normalizeIds(page.markup) === golden?.markup, "page markup differs from the golden").toBe(true);
      expect(page.warnings).toEqual(golden?.warnings);
    } finally {
      restore();
    }
  }
}

// ── size invariance ──

/** The matrix cases grouped by everything but the size: the same chart on the same data at 340, 400 and 900 px. */
export function sizeGroups(cases: readonly EquivalenceCase[]): EquivalenceCase[][] {
  const groups = new Map<string, EquivalenceCase[]>();
  for (const c of cases) {
    const key = c.id.replace(/\.\d+x\d+/, "");
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/** The 60-label dataset of the resize check: one text drawn at every width. */
export const CATS60_LABELS = {
  columns: [{ name: "departamento", type: "VARCHAR", nullable: true }, { name: "presupuesto", type: "DOUBLE", nullable: true }] as ColumnInfo[],
  rows: Array.from({ length: 60 }, (_, i) => ({ departamento: `Departamento de Operaciones ${String(i + 1).padStart(2, "0")}`, presupuesto: 1000 + i * 731 })) as Row[],
};
export const RESIZE_WIDTHS = [340, 400, 600, 900, 1600] as const;

/** 60 long labels over 120 rows, every seventh category blank: the thinning keeps the blank out only when it thins. */
export const BLANK60_LABELS = {
  columns: [{ name: "dep", type: "VARCHAR", nullable: true }, { name: "monto", type: "DOUBLE", nullable: true }] as ColumnInfo[],
  rows: Array.from({ length: 120 }, (_, i) => ({
    dep: i % 7 === 3 ? null : `Departamento de Operaciones ${String((i % 60) + 1).padStart(2, "0")}`,
    monto: 1000 + ((i * 731) % 5000),
  })) as Row[],
};

/**
 * The widths at which one thinning text is drawn: the resize widths, plus the width where every label starts to fit
 * (margin + spacing × labels) and one pixel either side of it, read from the text's own `ticks` expression.
 */
export function thinningWidths(code: string, labels: number): number[] {
  const widths = new Set<number>(RESIZE_WIDTHS);
  const capacity = /Math\.floor\(\(width - (\d+)\) \/ (\d+)\)/.exec(code);
  if (capacity) {
    const threshold = Number(capacity[1]) + Number(capacity[2]) * labels;
    for (const d of [-1, 0, 1]) widths.add(threshold + d);
  }
  return [...widths];
}

// ── extra cases ──
const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

export interface ExtraCase {
  id: string;
  /** The suite that runs it. */
  file: GoldenTypeId;
  config: ChartConfig;
  columns: ColumnInfo[];
  rows: Row[];
  size: Size;
}

const SIZE_NORMAL: Size = { width: 400, height: 220 };

/** The acceptance dataset: 16 products, 48 rows. */
export const PRODUCTS = ["Laptop", "Monitor", "Teclado", "Mouse", "Audífonos", "Cámara web", "Bocina", "Micrófono", "Router", "Disco SSD", "Memoria USB", "Tableta", "Impresora", "Escáner", "Proyector", "Cargador"];
export const ACCEPTANCE = {
  columns: [col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")],
  rows: PRODUCTS.flatMap((product, i) => [0, 1, 2].map((k) => ({ product, price: Math.round((40 + ((i * 53 + k * 31) % 900)) * 100) / 100, region: ["Norte", "Centro", "Sur"][(i + k) % 3] }))) as Row[],
};

/** Seven rows built to break Plot's sort: ties, a negative value and a category split across groups. */
const ORDER_ROWS = {
  columns: [col("cat", "VARCHAR"), col("val", "DOUBLE"), col("grp", "VARCHAR")],
  rows: [
    { cat: "B", val: 15, grp: "g1" }, { cat: "A", val: 10, grp: "g1" }, { cat: "A", val: 10, grp: "g2" },
    { cat: "D", val: 7, grp: "g1" }, { cat: "C", val: 7, grp: "g2" }, { cat: "E", val: -5, grp: "g1" }, { cat: "E", val: 9, grp: "g2" },
  ] as Row[],
};

/** A floating-point near-tie (the long `orden` form), and its plain counterpart. */
export const NEAR_TIE = {
  columns: [col("cat", "VARCHAR"), col("val", "DOUBLE"), col("grp", "VARCHAR")],
  rows: [
    { cat: "A", val: 0.1, grp: "x" }, { cat: "A", val: 0.2, grp: "y" }, { cat: "A", val: 0.3, grp: "x" },
    { cat: "B", val: 0.3, grp: "x" }, { cat: "B", val: 0.3, grp: "y" },
    { cat: "C", val: 5, grp: "x" },
    { cat: "D", val: 1e16, grp: "x" }, { cat: "D", val: 1, grp: "y" }, { cat: "D", val: -1e16, grp: "x" },
    { cat: "E", val: 0.5, grp: "x" },
  ] as Row[],
};

/** A category without values and the mean reducer (chosen by the name `price`; the `??` guard), and a null category. */
export const GUARD = {
  columns: [col("cat", "VARCHAR"), col("price", "DOUBLE")],
  rows: [{ cat: "A", price: 3 }, { cat: "B", price: null }, { cat: "C", price: 9 }, { cat: "D", price: null }, { cat: null, price: 2 }] as Row[],
};

/** DATE category (and DATE group) for the dot comparison, with and without blanks. */
const DATE_CAT_COLUMNS = [col("fecha", "DATE"), col("val", "DOUBLE"), col("grupo", "VARCHAR"), col("dia", "DATE")];
const DATE_CAT_ROWS: Row[] = Array.from({ length: 30 }, (_, i) => ({
  fecha: new Date(Date.UTC(2024, 0, 1 + (i % 10))).toJSON(),
  val: (i * 37) % 91,
  grupo: ["A", "B", "C"][i % 3],
  dia: new Date(Date.UTC(2024, 5, 1 + (i % 4))).toJSON(),
}));
const DATE_CAT_WITH_NULLS: Row[] = [...DATE_CAT_ROWS, { fecha: null, val: 4, grupo: "A", dia: null }, { fecha: DATE_CAT_ROWS[0].fecha, val: null, grupo: null, dia: DATE_CAT_ROWS[1].dia }];

/** Cartogram cells that only rename, a null label, a number sent as text. */
const CART_COLUMNS = [col("columna", "INTEGER"), col("fila", "INTEGER"), col("indice", "DOUBLE"), col("nombre", "VARCHAR")];
const CART_ROWS: Row[] = Array.from({ length: 12 }, (_, i) => ({ columna: i % 4, fila: Math.floor(i / 4), indice: 0.5 + i * 0.1, nombre: `P${i}` }));
export const CARTOGRAM = {
  columns: CART_COLUMNS,
  rows: CART_ROWS,
  nullLabel: CART_ROWS.map((r, i) => (i === 3 ? { ...r, nombre: null } : r)),
  textNumber: CART_ROWS.map((r, i) => (i === 3 ? { ...r, indice: "1.25" } : r)),
};

/** Value column names that Plot reads as a colour constant when they are given as a fill. */
export const COLOUR_LIKE_NAMES = ["red", "steelblue", "none", "currentColor", "#abc", "transparent", "rgb(1,2,3)", "Gold", "Silver", "orange"];

function cartogramNamed(value: string): { columns: ColumnInfo[]; rows: Row[] } {
  return {
    columns: [col("gx", "INTEGER"), col("gy", "INTEGER"), col(value, "DOUBLE"), col("nombre", "VARCHAR")],
    rows: Array.from({ length: 24 }, (_, i) => ({ gx: i % 6, gy: Math.floor(i / 6), [value]: 3 + ((i * 37) % 101), nombre: `E${i}` })),
  };
}

/** Cartogram cells at the edges of the value text: exactly 1000 (compact from there) and exactly 10 (no decimals from there). */
function cartogramCells(values: number[]): { columns: ColumnInfo[]; rows: Row[] } {
  return {
    columns: [col("cx", "INTEGER"), col("cy", "INTEGER"), col("v", "DOUBLE")],
    rows: values.map((v, i) => ({ cx: i % 3, cy: Math.floor(i / 3), v })),
  };
}

/** Rows from a JavaScript step where one row has no category key at all. */
const MISSING_CATEGORY = {
  columns: [col("cat", "VARCHAR"), col("val", "DOUBLE")],
  rows: [{ cat: "A", val: 3 }, { cat: "B", val: 5 }, { val: 9 }, { cat: "C", val: 1 }] as Row[],
};

/** A DATE column named `__proto__`: as an own property of every row, never as its [[Prototype]]. */
export const PROTO_DATE = {
  columns: [col("__proto__", "DATE"), col("val", "DOUBLE")],
  rows: [0, 1, 2].map((i) => {
    const row: Row = { val: i + 1 };
    Object.defineProperty(row, "__proto__", { value: new Date(Date.UTC(2024, 0, 1 + i)).toJSON(), enumerable: true, writable: true, configurable: true });
    return row;
  }),
};

/** Colour, a reducer other than the sum and an order: the order sums the reduced value of each colour. */
export const COLOUR_MEAN_ORDER = {
  columns: [col("cat", "VARCHAR"), col("val", "DOUBLE"), col("grp", "VARCHAR")],
  rows: [{ cat: "A", val: 1, grp: "x" }, { cat: "A", val: 9, grp: "y" }, { cat: "B", val: 4, grp: "x" }] as Row[],
};

function golden(datasetId: string): { columns: ColumnInfo[]; rows: Row[] } {
  const dataset = getGoldenDataset(datasetId);
  return { columns: dataset.columns, rows: dataset.rows };
}

function buildExtras(): ExtraCase[] {
  const out: ExtraCase[] = [];
  const add = (id: string, file: GoldenTypeId, config: ChartConfig, data: { columns: ColumnInfo[]; rows: Row[] }, size = SIZE_NORMAL) =>
    out.push({ id, file, config, columns: data.columns, rows: data.rows, size });

  // Order, values, colour and labels on the golden datasets, where the page's own choices are hardest to copy.
  const onGoldenData: [GoldenTypeId, Record<string, string>, string, Record<string, unknown>?][] = [
    ["vertical-bar", { xColumn: "categoria", yColumn: "valor" }, "cats16", { order: "desc" }],
    ["vertical-bar", { xColumn: "categoria", yColumn: "valor", colorColumn: "grupo" }, "cats16", { order: "asc" }],
    ["vertical-bar", { xColumn: "departamento", yColumn: "presupuesto" }, "cats60", { order: "desc", showValues: true }],
    ["dot-comparison", { xColumn: "categoria", yColumn: "valor", colorColumn: "grupo" }, "cats16", { order: "desc", showValues: true }],
    ["dot-comparison", { xColumn: "departamento", yColumn: "presupuesto" }, "cats60", { order: "asc" }],
    ["barcode-strip-plot", { xColumn: "presupuesto", yColumn: "departamento", colorColumn: "grupo12" }, "cats60"],
    ["barcode-strip-plot", { xColumn: "ventas", yColumn: "producto", colorColumn: "region" }, "ventas5"],
    ["horizontal-bar", { xColumn: "valor", yColumn: "categoria" }, "cats16", { order: "desc", showValues: true }],
    ["stacked-bar", { xColumn: "categoria", yColumn: "valor", colorColumn: "grupo" }, "cats16", { order: "desc" }],
    ["heatmap", { xColumn: "departamento", yColumn: "grupo12" }, "cats60", { xLabels: "vertical" }],
    ["grid-cartogram", { xColumn: "columna", yColumn: "fila", colorColumn: "indice" }, "cartRatioSin", { showValues: false }],
  ];
  for (const [type, fields, datasetId, settings] of onGoldenData) {
    add(`golden data ${type} ${datasetId} ${JSON.stringify(fields)} ${JSON.stringify(settings ?? {})}`, type, configFor(type, fields, settings), golden(datasetId));
  }

  // The seven order rows, for the four types with order, desc and asc, with and without colour.
  for (const type of ["vertical-bar", "horizontal-bar", "stacked-bar", "dot-comparison"] as const) {
    for (const order of ["desc", "asc"] as const) {
      for (const colour of [false, true]) {
        if (type === "stacked-bar" && !colour) continue; // a stacked bar needs its colour column
        const fields = type === "horizontal-bar" ? { yColumn: "cat", xColumn: "val" } : { xColumn: "cat", yColumn: "val" };
        add(`order rows ${type} ${order} colour=${colour}`, type, configFor(type, { ...fields, ...(colour ? { colorColumn: "grp" } : {}) }, { order }), ORDER_ROWS);
      }
    }
  }

  // Near-tie and plain rows with colour and sum; the guard with the mean reducer.
  for (const type of ["vertical-bar", "stacked-bar", "horizontal-bar"] as const) {
    const fields = type === "horizontal-bar" ? { yColumn: "cat", xColumn: "val", colorColumn: "grp" } : { xColumn: "cat", yColumn: "val", colorColumn: "grp" };
    add(`near tie ${type}`, type, configFor(type, fields, { order: "desc" }), NEAR_TIE);
    add(`near tie plain counterpart ${type}`, type, configFor(type, fields, { order: "desc" }), { columns: NEAR_TIE.columns, rows: NEAR_TIE.rows.map((r, i) => ({ ...r, val: i + 1 })) });
  }
  for (const order of ["desc", "asc"] as const) {
    add(`mean order guard ${order}`, "vertical-bar", configFor("vertical-bar", { xColumn: "cat", yColumn: "price" }, { order }), GUARD);
    add(`mean order guard ${order} dots`, "dot-comparison", configFor("dot-comparison", { xColumn: "cat", yColumn: "price" }, { order }), GUARD);
  }

  // DATE category in the dot comparison: its text conversion must fit in at most two const lines.
  const dates = { columns: DATE_CAT_COLUMNS, rows: DATE_CAT_ROWS };
  const datesWithNulls = { columns: DATE_CAT_COLUMNS, rows: DATE_CAT_WITH_NULLS };
  const dot = (fields: Record<string, string>, settings?: Record<string, unknown>) => configFor("dot-comparison", fields, settings);
  add("date category colour desc", "dot-comparison", dot({ xColumn: "fecha", yColumn: "val", colorColumn: "grupo" }, { order: "desc" }), dates);
  add("date category colour desc values", "dot-comparison", dot({ xColumn: "fecha", yColumn: "val", colorColumn: "grupo" }, { order: "desc", showValues: true }), dates);
  add("date category and date group asc", "dot-comparison", dot({ xColumn: "fecha", yColumn: "val", colorColumn: "dia" }, { order: "asc" }), dates);
  add("date category colour desc nulls", "dot-comparison", dot({ xColumn: "fecha", yColumn: "val", colorColumn: "grupo" }, { order: "desc" }), datesWithNulls);
  add("date category no order", "dot-comparison", dot({ xColumn: "fecha", yColumn: "val", colorColumn: "grupo" }), dates);
  add("bar date category order", "vertical-bar", configFor("vertical-bar", { xColumn: "fecha", yColumn: "val" }, { order: "desc" }), datesWithNulls);

  // Cartogram cells.
  const cart = (fields: Record<string, string>) => configFor("grid-cartogram", fields);
  add("cartogram rename", "grid-cartogram", cart({ xColumn: "columna", yColumn: "fila", colorColumn: "indice", labelColumn: "nombre" }), CARTOGRAM);
  add("cartogram null label", "grid-cartogram", cart({ xColumn: "columna", yColumn: "fila", colorColumn: "indice", labelColumn: "nombre" }), { columns: CART_COLUMNS, rows: CARTOGRAM.nullLabel });
  add("cartogram text number", "grid-cartogram", cart({ xColumn: "columna", yColumn: "fila", colorColumn: "indice" }), { columns: CART_COLUMNS, rows: CARTOGRAM.textNumber });

  // A value column named like a colour: the marks must keep reading the cells, or Plot fills every cell with it.
  for (const name of COLOUR_LIKE_NAMES) {
    for (const withLabel of [false, true]) {
      const fields = { xColumn: "gx", yColumn: "gy", colorColumn: name, ...(withLabel ? { labelColumn: "nombre" } : {}) };
      add(`cartogram value column ${JSON.stringify(name)}${withLabel ? " with labels" : ""}`, "grid-cartogram", cart(fields), cartogramNamed(name));
    }
  }

  // Cell values at the edges of the value text.
  const cells = (fields: Record<string, string>) => configFor("grid-cartogram", fields, { showValues: true });
  add("cartogram cell of exactly 1000", "grid-cartogram", cells({ xColumn: "cx", yColumn: "cy", colorColumn: "v" }), cartogramCells([1000, 5, 20, 300, 7, 80]));
  add("cartogram cell of exactly 10", "grid-cartogram", cells({ xColumn: "cx", yColumn: "cy", colorColumn: "v" }), cartogramCells([1000, 10, 20, 300, 70, 80]));

  // A row without the category key is left out of the points and of the order.
  add("dot comparison over a row without the category key", "dot-comparison", dot({ xColumn: "cat", yColumn: "val" }), MISSING_CATEGORY);
  add("ordered bar over a row without the category key", "vertical-bar", configFor("vertical-bar", { xColumn: "cat", yColumn: "val" }, { order: "desc" }), MISSING_CATEGORY);

  // A DATE category named `__proto__`.
  add("bar over a DATE column named __proto__", "vertical-bar", configFor("vertical-bar", { xColumn: "__proto__", yColumn: "val" }), PROTO_DATE);

  // Colour, mean and order.
  add("bar with colour, mean and order", "vertical-bar", configFor("vertical-bar", { xColumn: "cat", yColumn: "val", colorColumn: "grp" }, { order: "desc", aggregate: "mean" }), COLOUR_MEAN_ORDER);

  // The acceptance dataset: default, colour, desc + values.
  const bar = { xColumn: "product", yColumn: "price" };
  add("acceptance default", "vertical-bar", configFor("vertical-bar", bar), ACCEPTANCE);
  add("acceptance default 600x300", "vertical-bar", configFor("vertical-bar", bar), ACCEPTANCE, { width: 600, height: 300 });
  add("acceptance colour", "vertical-bar", configFor("vertical-bar", { ...bar, colorColumn: "region" }), ACCEPTANCE);
  add("acceptance desc+values", "vertical-bar", configFor("vertical-bar", bar, { order: "desc", showValues: true }), ACCEPTANCE);

  if (new Set(out.map((c) => c.id)).size !== out.length) throw new Error("Duplicate extra case ids");
  return out;
}

export const EXTRA_CASES: readonly ExtraCase[] = buildExtras();

// ── JavaScript-step shaped rows ──

/**
 * The JavaScript-step cases where the frame's lenient preparation reads the rows differently from the page's canonical
 * one (the accepted difference «filas que no son como las del servidor»): non-`Date.toJSON()` text in DATE/TIMESTAMP
 * columns used as categories (3), and numbers stored as text in numeric-typed columns (11). Every other case must be
 * equal.
 */
export const JS_STEP_EXPECTED_DIFFERENCES: readonly string[] = [
  "date-text-vertical-bar",
  "date-text-heatmap",
  "timestamp-text-box-plot",
  "numeric-text-integer-scatter",
  "union-integer-text-x-line-chart",
  "union-integer-text-x-area-chart",
  "union-integer-text-x-scatterplot",
  "union-integer-text-x-heatmap",
  "union-integer-text-x-temporal-histogram",
  "union-decimal-text-x-line-chart",
  "union-decimal-text-x-area-chart",
  "union-decimal-text-x-scatterplot",
  "union-decimal-text-x-heatmap",
  "union-decimal-text-x-temporal-histogram",
];

export const JS_STEP_INPUTS = JS_STEP_CASES.map((c) => ({
  id: c.id,
  config: c.config as unknown as ChartConfig,
  columns: c.columns as ColumnInfo[],
  rows: c.rows,
  size: c.size,
}));

// ── the data stress matrix: blanks, one or two rows, many categories, extreme values, date spans, awkward names ──
type StressDataset = { id: string; columns: ColumnInfo[]; rows: Row[]; roles: Record<string, string> };

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toJSON();
const T0 = Date.UTC(2023, 0, 1);

function stressBase(n: number, opts: { cats?: number; catName?: (i: number) => string; groups?: number; val?: (i: number) => unknown; spanDays?: number } = {}): Row[] {
  const cats = opts.cats ?? 8;
  const groups = opts.groups ?? 3;
  return Array.from({ length: n }, (_, i) => ({
    cat: opts.catName ? opts.catName(i % cats) : `Cat ${String.fromCharCode(65 + (i % cats) % 26)}${Math.floor((i % cats) / 26) || ""}`,
    val: opts.val ? opts.val(i) : ((i * 37) % 101) + 3,
    val2: ((i * 53) % 89) - 20,
    grp: `G${(i * 7) % groups}`,
    numc: (i * 13) % 50,
    sz: 1 + ((i * 11) % 9),
    fecha: iso(T0 + Math.floor((i * (opts.spanDays ?? 90) * DAY) / Math.max(1, n - 1) / DAY) * DAY),
    gx: i % 6,
    gy: Math.floor(i / 6) % 6,
    ratio: 0.5 + ((i * 17) % 20) / 10,
  }));
}
const COLS = [col("cat", "VARCHAR"), col("val", "DOUBLE"), col("val2", "DOUBLE"), col("grp", "VARCHAR"), col("numc", "DOUBLE"), col("sz", "DOUBLE"), col("fecha", "DATE"), col("gx", "INTEGER"), col("gy", "INTEGER"), col("ratio", "DOUBLE")];
const R = { cat: "cat", val: "val", val2: "val2", grp: "grp", numc: "numc", sz: "sz", date: "fecha", gx: "gx", gy: "gy", ratio: "ratio" };

export const STRESS_DATASETS: StressDataset[] = [
  { id: "nulls", columns: COLS, roles: R, rows: stressBase(42).map((r, i) => ({ ...r, cat: i % 7 === 0 ? null : i % 5 === 0 ? "" : r.cat, val: i % 6 === 0 ? null : r.val, grp: i % 4 === 0 ? null : i % 9 === 0 ? "" : r.grp, fecha: i % 8 === 0 ? null : r.fecha, numc: i % 10 === 0 ? null : r.numc })) },
  { id: "one", columns: COLS, roles: R, rows: stressBase(1) },
  { id: "two", columns: COLS, roles: R, rows: stressBase(2) },
  { id: "r250", columns: COLS, roles: R, rows: stressBase(250, { cats: 25, groups: 5 }) },
  { id: "long60", columns: COLS, roles: R, rows: stressBase(120, { cats: 60, catName: (k) => `Subdirección General de Planeación y Seguimiento Regional ${String(k).padStart(2, "0")}` }) },
  { id: "huge", columns: COLS, roles: R, rows: stressBase(40, { val: (i) => (i % 3 === 0 ? -5e9 : 3e12) * ((i % 7) + 1) / 7 }) },
  { id: "neg", columns: COLS, roles: R, rows: stressBase(40, { val: (i) => ((i * 37) % 101) - 60 }) },
  { id: "tiny", columns: COLS, roles: R, rows: stressBase(40, { val: (i) => ((i * 37) % 101) / 10000 }) },
  { id: "g12", columns: COLS, roles: R, rows: stressBase(96, { groups: 12, cats: 8 }) },
  ...[1, 3, 45, 400, 1200, 4000].map((span): StressDataset => ({ id: `span${span}`, columns: COLS, roles: R, rows: stressBase(40, { spanDays: span }) })),
  { id: "hours", columns: [...COLS.filter((c) => c.name !== "fecha"), col("fecha", "TIMESTAMP")], roles: R, rows: stressBase(40).map((r, i) => ({ ...r, fecha: iso(T0 + i * 3_600_000 * 0.5) })) },
  { id: "txtdate", columns: [...COLS.filter((c) => c.name !== "fecha"), col("fecha", "VARCHAR")], roles: R, rows: stressBase(40).map((r, i) => ({ ...r, fecha: new Date(T0 + i * 3 * DAY).toJSON().slice(0, 10) })) },
  { id: "txtstamp", columns: [...COLS.filter((c) => c.name !== "fecha"), col("fecha", "VARCHAR")], roles: R, rows: stressBase(40).map((r, i) => ({ ...r, fecha: new Date(T0 + i * 7_200_000).toJSON().slice(0, 19).replace("T", " ") })) },
  { id: "datecat", columns: COLS, roles: { ...R, cat: "fecha" }, rows: stressBase(40, { spanDays: 6 }) },
  { id: "pct01", columns: [...COLS, col("porcentaje", "DOUBLE")], roles: { ...R, val: "porcentaje" }, rows: stressBase(40).map((r, i) => ({ ...r, porcentaje: ((i * 37) % 101) / 100 })) },
  { id: "pctMix", columns: [...COLS, col("pct_cambio", "DOUBLE")], roles: { ...R, val: "pct_cambio" }, rows: stressBase(40).map((r, i) => ({ ...r, pct_cambio: ((i * 37) % 101) / 33 - 0.6 })) },
  { id: "pct100", columns: [...COLS, col("tasa_exito", "DOUBLE")], roles: { ...R, val: "tasa_exito" }, rows: stressBase(40).map((r, i) => ({ ...r, tasa_exito: (i * 37) % 101 })) },
  { id: "weird", columns: [col("tasa éxito", "DOUBLE"), col("class", "VARCHAR"), ...COLS.filter((c) => c.name !== "cat" && c.name !== "val")], roles: { ...R, cat: "class", val: "tasa éxito" }, rows: stressBase(40).map(({ cat, val, ...r }) => ({ ...r, class: cat, "tasa éxito": (val as number) / 100 })) },
  { id: "awkward", columns: [col('precio "neto"', "DOUBLE"), col("cat\nlínea", "VARCHAR"), col("`${x}`", "VARCHAR"), col("fecha-alta", "DATE"), col("constructor", "DOUBLE"), col("sz", "DOUBLE"), col("gx", "INTEGER"), col("gy", "INTEGER"), col("ratio", "DOUBLE")],
    roles: { cat: "cat\nlínea", val: 'precio "neto"', val2: "constructor", grp: "`${x}`", numc: "constructor", sz: "sz", date: "fecha-alta", gx: "gx", gy: "gy", ratio: "ratio" },
    rows: stressBase(40).map((r) => ({ 'precio "neto"': r.val, "cat\nlínea": r.cat, "`${x}`": r.grp, "fecha-alta": r.fecha, constructor: r.val2, sz: r.sz, gx: r.gx, gy: r.gy, ratio: r.ratio })) },
  { id: "awkwardDateCat", columns: [col("fecha-alta", "DATE"), col('precio "neto"', "DOUBLE"), col("g", "VARCHAR")], roles: { cat: "fecha-alta", val: 'precio "neto"', grp: "g", val2: 'precio "neto"', numc: 'precio "neto"', sz: 'precio "neto"', date: "fecha-alta", gx: "x", gy: "y", ratio: "r" },
    rows: stressBase(30, { spanDays: 5 }).map((r) => ({ "fecha-alta": r.fecha, 'precio "neto"': r.val, g: r.grp })) },
];

type StressType = [string, (r: Record<string, string>) => Record<string, string>];
export const STRESS_TYPES: StressType[] = [
  ["vertical-bar", (r) => ({ xColumn: r.cat, yColumn: r.val })],
  ["vertical-bar", (r) => ({ xColumn: r.cat, yColumn: r.val, colorColumn: r.grp })],
  ["horizontal-bar", (r) => ({ xColumn: r.val, yColumn: r.cat })],
  ["grouped-bar", (r) => ({ yColumn: r.val, colorColumn: r.grp, facetColumn: r.cat })],
  ["stacked-bar", (r) => ({ xColumn: r.cat, yColumn: r.val, colorColumn: r.grp })],
  ["histogram", (r) => ({ xColumn: r.val })],
  ["temporal-histogram", (r) => ({ xColumn: r.date })],
  ["line-chart", (r) => ({ xColumn: r.date, yColumn: r.val })],
  ["line-chart", (r) => ({ xColumn: r.cat, yColumn: r.val })],
  ["multi-series-line", (r) => ({ xColumn: r.date, yColumn: r.val, colorColumn: r.grp })],
  ["area-chart", (r) => ({ xColumn: r.date, yColumn: r.val })],
  ["scatterplot", (r) => ({ xColumn: r.val, yColumn: r.val2, colorColumn: r.grp })],
  ["scatterplot", (r) => ({ xColumn: r.date, yColumn: r.val, colorColumn: r.numc })],
  ["bubble-chart", (r) => ({ xColumn: r.val, yColumn: r.val2, sizeColumn: r.sz })],
  ["dot-comparison", (r) => ({ xColumn: r.cat, yColumn: r.val })],
  ["dot-comparison", (r) => ({ xColumn: r.cat, yColumn: r.val, colorColumn: r.grp })],
  ["beeswarm", (r) => ({ xColumn: r.val, colorColumn: r.grp })],
  ["beeswarm", (r) => ({ xColumn: r.val, colorColumn: r.numc })],
  ["box-plot", (r) => ({ xColumn: r.cat, yColumn: r.val })],
  ["faceted-dodge", (r) => ({ xColumn: r.val, facetColumn: r.grp })],
  ["barcode-strip-plot", (r) => ({ xColumn: r.val, yColumn: r.cat, colorColumn: r.grp })],
  ["heatmap", (r) => ({ xColumn: r.cat, yColumn: r.grp, colorColumn: r.val })],
  ["grid-cartogram", (r) => ({ xColumn: r.gx, yColumn: r.gy, colorColumn: r.ratio })],
  ["grid-cartogram", (r) => ({ xColumn: r.gx, yColumn: r.gy, colorColumn: r.val })],
  ["link-chart", (r) => ({ xColumn: r.val, yColumn: r.val2, x2Column: r.val2, y2Column: r.val, colorColumn: r.grp })],
];
const STRESS_SETTINGS: (Record<string, unknown> | undefined)[] = [undefined, { order: "desc", showValues: true }];
const ORDERABLE = new Set(["vertical-bar", "horizontal-bar", "stacked-bar", "dot-comparison"]);
const STRESS_SIZES: Size[] = [{ width: 340, height: 220 }, { width: 400, height: 220 }, { width: 900, height: 420 }];

export interface StressCase {
  key: string;
  config: ChartConfig;
  size: Size;
}

/** Every configuration of one stress dataset, at the three sizes. */
export function stressCasesOf(dataset: StressDataset): StressCase[] {
  const out: StressCase[] = [];
  for (const [type, fieldsOf] of STRESS_TYPES) {
    for (const settings of STRESS_SETTINGS) {
      if (settings && !ORDERABLE.has(type)) continue;
      for (const size of STRESS_SIZES) {
        const fields = fieldsOf(dataset.roles);
        out.push({ key: `${dataset.id} | ${type} ${JSON.stringify(fields)} ${JSON.stringify(settings ?? {})} ${size.width}x${size.height}`, config: configFor(type, fields, settings), size });
      }
    }
  }
  return out;
}

/** The stress cases that both sides refuse with the same ChartSetupError: cartograms over columns that do not exist. */
export const STRESS_EXPECTED_REFUSALS = 6;

// ── the form of every text ──
const FORBIDDEN_TEXT = ["function", "return", "=> {", "background", "Math.max(", "comoEnCrearGrafica", "anchoGrafica", "altoGrafica"];
const PREP_STATEMENT = /^const (filas|puntos|celdas|orden) = /;
// A helper's name as a word of the code: not a field read with a dot, and not an object key (a column may take the name).
const HELPER_WORD = new RegExp(`(?<![.\\w$])(?:${HELPER_NAMES.join("|")})(?![\\w$:])`);
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FORBIDDEN_PATTERNS = FORBIDDEN_TEXT.map((word) => ({
  word,
  // Words are matched whole and not after a dot, so that a column read as `d.background` is not taken for the style.
  pattern: /^\w+$/.test(word) ? new RegExp(`(?<![.\\w$])${word}(?![\\w$])`) : new RegExp(escapeRegExp(word)),
}));

/** The code with the inside of every string literal emptied (the quotes stay), so that column names are not read as code. */
function withoutStrings(code: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (quote === null) {
      out += ch;
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    } else if (ch === "\\") {
      i++;
    } else if (ch === quote) {
      out += ch;
      quote = null;
    }
  }
  return out;
}

/** The statements of the code at the top level (split at `;` outside brackets), trimmed, without empty ones. */
function topLevelStatements(code: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === ";" && depth === 0) {
      out.push(code.slice(start, i));
      start = i + 1;
    }
  }
  out.push(code.slice(start));
  return out.map((s) => s.trim()).filter((s) => s.length > 0);
}

/** The index just after the bracket that closes the one at `open`, or -1. */
function closingOf(code: string, open: number): number {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    const ch = code[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** The form rules that a printed text breaks (empty when it follows them all). */
export function cleanFormProblems(text: string): string[] {
  const problems: string[] = [];
  const lines = text.split("\n");
  const first = lines[0] ?? "";
  if (!(first === "Plot.plot({" || first.startsWith("const ") || first.startsWith("// "))) problems.push(`starts with ${JSON.stringify(first.slice(0, 30))}`);
  if (lines[lines.length - 1] !== "})") problems.push("does not end with a line })");
  // Comment lines are allowed only on top; the rest is code, read without the inside of its strings.
  const header = lines.findIndex((line) => !line.startsWith("// "));
  const code = withoutStrings(lines.slice(header < 0 ? lines.length : header).join("\n"));
  if (code.includes("//") || code.includes("/*")) problems.push("has a comment inside the code");
  for (const { word, pattern } of FORBIDDEN_PATTERNS) if (pattern.test(code)) problems.push(`contains ${JSON.stringify(word)}`);
  const helper = HELPER_WORD.exec(code);
  if (helper) problems.push(`names the helper ${helper[0]}`);
  const plots = code.split("Plot.plot(").length - 1;
  if (plots !== 1) problems.push(`has ${plots} Plot.plot( instead of one`);
  const statements = topLevelStatements(code);
  const plot = statements[statements.length - 1] ?? "";
  const before = statements.slice(0, -1);
  for (const statement of before) {
    if (!PREP_STATEMENT.test(statement)) problems.push(`has a statement other than a const filas, puntos, celdas or orden: ${statement.slice(0, 40)}`);
  }
  if (before.length > 2) problems.push(`has ${before.length} const lines`);
  if (!plot.startsWith("Plot.plot(")) problems.push("does not end with the Plot.plot( expression");
  else if (closingOf(plot, "Plot.plot".length) !== plot.length) problems.push("has something after the closing of Plot.plot(");
  if (/;\s*$/.test(code)) problems.push("ends with a semicolon");
  return problems;
}

// ── suites ──

/** Registers one test file's suite: the matrix cases, the size invariance and the extra cases of the given golden files. */
export function registerEquivalenceSuite(name: string, files: readonly GoldenTypeId[]): void {
  const cases = EQUIVALENCE_CASES.filter((c) => files.includes(c.file));
  const extras = EXTRA_CASES.filter((c) => files.includes(c.file));
  describe(`equivalence: ${name}`, () => {
    let sandbox: ChartSandbox;
    beforeAll(() => {
      sandbox = installChartSandbox();
    });
    afterAll(() => sandbox.dispose());
    it("has cases", () => {
      expect(cases.length).toBeGreaterThan(0);
    });
    it.each(cases.map((c) => [c.id, c] as const))("%s", async (_id, equivalenceCase) => {
      await checkEquivalence(sandbox, equivalenceCase);
    }, 30000);

    it("prints the same text at 340, 400 and 900 px", () => {
      const groups = sizeGroups(cases);
      expect(groups.length).toBeGreaterThan(0);
      for (const group of groups) {
        const texts = group.map((c) => {
          const dataset = getGoldenDataset(c.base.datasetId);
          const result = cleanCodeOf(configOf(c), dataset.columns, dataset.rows, c.base.size);
          return result.kind === "code" ? result.code : `${result.kind}`;
        });
        for (let i = 1; i < texts.length; i++) expect(texts[i], `${group[i].id} against ${group[0].id}`).toBe(texts[0]);
      }
    });

    if (extras.length > 0) {
      it.each(extras.map((c) => [c.id, c] as const))("extra: %s", async (_id, extra) => {
        const result = await compareCleanWithPage(sandbox, extra);
        expectEqual(result, extra.id);
      }, 30000);
    }

    if (files.includes("vertical-bar")) {
      it("draws one 60-label text at 340, 400, 600, 900 and 1600 px as the page does", async () => {
        const config = configFor("vertical-bar", { xColumn: "departamento", yColumn: "presupuesto" });
        const generated = cleanCodeOf(config, CATS60_LABELS.columns, CATS60_LABELS.rows);
        expect(generated.kind).toBe("code");
        if (generated.kind !== "code") return;
        expect(generated.code).toContain("ticks: ");
        for (const width of RESIZE_WIDTHS) {
          const result = await compareCleanWithPage(sandbox, { config, ...CATS60_LABELS, size: { width, height: 300 }, code: generated.code });
          expectEqual(result, `60 labels at ${width} px`);
        }
      }, 60000);

      it.each([
        ["without order", undefined],
        ["with order", { order: "desc" }],
      ] as const)("draws one text over 60 long labels with blanks, %s, at every width and at the fitting width ±1", async (_label, settings) => {
        const config = configFor("vertical-bar", { xColumn: "dep", yColumn: "monto" }, settings);
        const generated = cleanCodeOf(config, BLANK60_LABELS.columns, BLANK60_LABELS.rows);
        expect(generated.kind).toBe("code");
        if (generated.kind !== "code") return;
        expect(generated.code).toContain("ticks: ");
        const widths = thinningWidths(generated.code, 60);
        expect(widths.length).toBe(RESIZE_WIDTHS.length + 3);
        for (const width of widths) {
          const result = await compareCleanWithPage(sandbox, { config, ...BLANK60_LABELS, size: { width, height: 300 }, code: generated.code });
          expectEqual(result, `60 labels with blanks at ${width} px`);
        }
      }, 120000);
    }
  });
}

/** Registers the JavaScript-step suite: every case runs; exactly the 14 known cases of rows unlike the
 * server's differ. */
export function registerJsStepSuite(): void {
  describe("equivalence: JavaScript-step shaped rows", () => {
    let sandbox: ChartSandbox;
    beforeAll(() => {
      sandbox = installChartSandbox();
    });
    afterAll(() => sandbox.dispose());
    it("differs from the page exactly in the 14 known cases of rows unlike the server's", async () => {
      expect(JS_STEP_INPUTS.length).toBe(43);
      const differing: string[] = [];
      const failures: string[] = [];
      for (const input of JS_STEP_INPUTS) {
        const result = await compareCleanWithPage(sandbox, input);
        if (result.status === "differs") differing.push(input.id);
        else if (result.status === "failed" || result.status === "both-refuse") failures.push(`${input.id}: ${JSON.stringify(result)}`);
        else if (!result.warningsEqual) failures.push(`${input.id}: warnings differ`);
      }
      expect(failures).toEqual([]);
      expect(differing).toEqual([...JS_STEP_EXPECTED_DIFFERENCES]);
    }, 300000);
  });
}
