import fs from "node:fs";
import path from "node:path";
import * as Plot from "@observablehq/plot";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChartConfig } from "@/types/nodes";
import { installChartSandbox, type ChartSandbox } from "@/test/chartSandboxRuntime";
import { getGoldenDataset } from "../../goldens/datasets";
import { installJsdomStubs } from "../../goldens/jsdomStubs";
import { normalizeForEquivalence, restoreRootStyle } from "../../goldens/normalizeMarkup";
import { readChartSettings, type ChartSettings } from "../../chartSettings";
import { prepareRows, temporalTextForSavedCode } from "../../sandbox/sandboxProtocol";
import { generateChartProgram } from "../generate";
import { renderDirectChart } from "../renderDirectChart";

/**
 * Code saved in the old long form must keep drawing exactly what the page draws. The texts in `__fixtures__/legacy`
 * were recorded with the long-form generator before it was replaced; this test reads them and never calls
 * `generateChartCode` or any printer (it builds the page's program only to draw the page side), so it keeps passing
 * after the text changes. The full normalisation of the matrix applies, with no
 * exemption for the compact legend or the root colours: the long code is exact. The one exception is the Spanish
 * label the page now gives the counts (the fixtures were recorded with the English words Plot supplies).
 */
const COUNT_LABELS_NOW_IN_SPANISH: Record<string, [RegExp, string]> = {
  histogram: [/>↑ Frecuencia</g, ">↑ Frequency<"],
  heatmap: [/>Conteo</g, ">count<"],
};

/** The page's markup with its Spanish count label turned back into the English one the recorded code draws, only for the chart type that has it. */
const withRecordedCountLabels = (markup: string, chartType: string): string => {
  const swap = COUNT_LABELS_NOW_IN_SPANISH[chartType];
  return swap ? markup.replace(swap[0], swap[1]) : markup;
};

interface LegacyEntry {
  fixture: string;
  goldenCaseId: string;
  datasetId: string;
  chartType: string;
  chartCatalogId: string | null;
  fields: Record<string, string>;
  beeswarmAnchor: "top" | "middle" | "bottom" | null;
  chartSettings: ChartSettings | null;
  size: { width: number; height: number };
}

const DIR = path.resolve(__dirname, "__fixtures__/legacy");
const INDEX = JSON.parse(fs.readFileSync(path.join(DIR, "index.json"), "utf8")) as LegacyEntry[];

function configOf(entry: LegacyEntry): ChartConfig {
  return {
    chartType: entry.chartType,
    ...(entry.chartCatalogId ? { chartCatalogId: entry.chartCatalogId } : {}),
    ...entry.fields,
    ...(entry.beeswarmAnchor ? { beeswarmAnchor: entry.beeswarmAnchor } : {}),
    ...(entry.chartSettings ? { chartSettings: entry.chartSettings } : {}),
  } as unknown as ChartConfig;
}

describe("legacy long-form code still draws what the page draws", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  it("has the fixtures", () => {
    expect(INDEX.length).toBeGreaterThanOrEqual(20);
    for (const entry of INDEX) expect(fs.existsSync(path.join(DIR, entry.fixture)), entry.fixture).toBe(true);
    for (const name of ["fechaCat.js", "isoTxt.js", "cats16-order-desc.js"]) expect(INDEX.some((e) => e.fixture === name)).toBe(true);
  });

  it.each(INDEX.map((entry) => [entry.fixture, entry] as const))("%s", async (_name, entry) => {
    const code = fs.readFileSync(path.join(DIR, entry.fixture), "utf8");
    expect(code).toMatch(/\bcomoEnCrearGrafica\s*\(/);
    const dataset = getGoldenDataset(entry.datasetId);
    const config = configOf(entry);
    const program = generateChartProgram({ config, columns: dataset.columns, settings: readChartSettings(config) });
    expect(program.kind).toBe("program");
    if (program.kind !== "program") return;
    const canonical = prepareRows(dataset.rows, dataset.columns, { temporalText: "canonical" });
    const frameRows = prepareRows(dataset.rows, dataset.columns, { temporalText: temporalTextForSavedCode(code) });
    const restore = installJsdomStubs(entry.size);
    try {
      const drawn = await sandbox.draw({ codigo: code, datos: frameRows, columnas: dataset.columns, totalFilas: dataset.rows.length, size: entry.size });
      const page = renderDirectChart({ Plot, program: program.program, datos: canonical, columns: dataset.columns, plotSize: entry.size, scaleColumns: program.scaleColumns });
      expect(drawn.answer, JSON.stringify(drawn.answer)).toMatchObject({ canal: "vistrace-grafica", v: 1, tipo: "dibujada" });
      const pageMarkup = normalizeForEquivalence(withRecordedCountLabels(page.markup, entry.chartType));
      const sandboxMarkup = normalizeForEquivalence(restoreRootStyle(drawn.html, page.markup));
      expect(sandboxMarkup === pageMarkup, "sandbox markup differs from page markup").toBe(true);
      expect(drawn.answer?.avisos).toEqual(page.rawWarnings);
    } finally {
      restore();
    }
  }, 30000);
});
