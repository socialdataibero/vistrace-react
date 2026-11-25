import fs from "node:fs";
import path from "node:path";
import * as Plot from "@observablehq/plot";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChartConfig } from "@/types/nodes";
import { installChartSandbox, type ChartSandbox } from "@/test/chartSandboxRuntime";
import type { ChartWarning } from "@/lib/chartWarnings";
import { GOLDEN_CASES, goldenFileOf, type GoldenCase, type GoldenTypeId } from "../../goldens/goldenCases";
import { getGoldenDataset } from "../../goldens/datasets";
import { installJsdomStubs } from "../../goldens/jsdomStubs";
import { normalizeForEquivalence, normalizeIds, restoreRootStyle } from "../../goldens/normalizeMarkup";
import type { ChartSettings } from "../../chartSettings";
import { readChartSettings } from "../../chartSettings";
import { ChartSetupError } from "../../chartUtils";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import { generateChartCode, generateChartProgram } from "../generate";
import { renderDirectChart } from "../renderDirectChart";

/**
 * Equivalence matrix: the code printed for the tab, run in the sandbox runtime, must draw exactly what the page draws
 * from the same program. Every golden case runs at default settings; on top of that, every applicable value of every
 * setting runs on one or two base cases per type, plus the eight named combinations of the contract.
 */
export interface EquivalenceCase {
  id: string;
  /** The golden file (type) the case belongs to. */
  file: GoldenTypeId;
  base: GoldenCase;
  /** Absent for the default cases, which are also compared with the golden. */
  chartSettings?: ChartSettings;
}

const goldenFile = (goldenCase: GoldenCase) => goldenFileOf(goldenCase) as GoldenTypeId;

// ── settings: applicable values per type (contract 3.2) ──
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

/** Whether a setting value applies to the base case (contract 3.2, the conditional cells). */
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

// ── the check ──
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

function configOf(equivalenceCase: EquivalenceCase): ChartConfig {
  const { base, chartSettings } = equivalenceCase;
  return {
    chartType: base.chartType,
    ...(base.chartCatalogId ? { chartCatalogId: base.chartCatalogId } : {}),
    ...base.fields,
    ...(base.beeswarmAnchor ? { beeswarmAnchor: base.beeswarmAnchor } : {}),
    ...(chartSettings ? { chartSettings } : {}),
  } as unknown as ChartConfig;
}

/** Runs one case: page side, sandbox side, normalisation, assertions. */
export async function checkEquivalence(sandbox: ChartSandbox, equivalenceCase: EquivalenceCase): Promise<void> {
  const { base } = equivalenceCase;
  const dataset = getGoldenDataset(base.datasetId);
  const config = configOf(equivalenceCase);
  const input = { config, columns: dataset.columns, settings: readChartSettings(config) };
  // The catalog path: only canonical Date.toJSON() text becomes a Date.
  const datos = prepareRows(dataset.rows, dataset.columns, { temporalText: "canonical" });
  const expectSetupError = base.datasetId === "cartInvalid";
  const restore = installJsdomStubs(base.size);
  try {
    const program = generateChartProgram(input);
    expect(program.kind).toBe("program");
    if (program.kind !== "program") return;
    const generated = generateChartCode(input);
    expect(generated.kind).toBe("code");
    if (generated.kind !== "code") return;

    // Sandbox side.
    const drawn = await sandbox.draw({ codigo: generated.code, datos, columnas: dataset.columns, totalFilas: dataset.rows.length, size: base.size });

    // Page side.
    let page: ReturnType<typeof renderDirectChart> | undefined;
    let pageError: unknown;
    try {
      page = renderDirectChart({ Plot, program: program.program, datos, columns: dataset.columns, plotSize: base.size, scaleColumns: program.scaleColumns });
    } catch (error) {
      pageError = error;
    }

    if (expectSetupError) {
      expect(pageError).toBeInstanceOf(ChartSetupError);
      expect(drawn.answer?.tipo, JSON.stringify(drawn.answer)).toBe("error");
      return;
    }
    expect(pageError, String(pageError)).toBeUndefined();
    expect(drawn.answer, JSON.stringify(drawn.answer)).toMatchObject({ canal: "vistrace-grafica", v: 1, tipo: "dibujada" });
    if (!page) return;

    const pageMarkup = normalizeForEquivalence(page.markup);
    const sandboxMarkup = normalizeForEquivalence(restoreRootStyle(drawn.html, page.markup));
    expect(sandboxMarkup === pageMarkup, "sandbox markup differs from page markup").toBe(true);
    expect(drawn.answer?.avisos).toEqual(page.rawWarnings);

    if (!equivalenceCase.chartSettings) {
      const golden = storedGolden(base);
      expect(golden, `missing golden for ${base.id}`).toBeDefined();
      expect(normalizeIds(page.markup) === golden?.markup, "page markup differs from the golden").toBe(true);
      expect(page.warnings).toEqual(golden?.warnings);
    }
  } finally {
    restore();
  }
}

/** Registers one test file's suite: the cases of the given golden files. */
export function registerEquivalenceSuite(name: string, files: readonly GoldenTypeId[]): void {
  const cases = EQUIVALENCE_CASES.filter((c) => files.includes(c.file));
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
  });
}
