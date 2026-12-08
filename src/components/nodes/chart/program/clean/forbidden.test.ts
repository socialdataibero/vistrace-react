import { describe, expect, it } from "vitest";
import { getGoldenDataset } from "../../goldens/datasets";
import {
  CATS60_LABELS,
  EQUIVALENCE_CASES,
  EXTRA_CASES,
  JS_STEP_INPUTS,
  STRESS_DATASETS,
  cleanCodeOf,
  cleanFormProblems,
  configFor,
  configOf,
  stressCasesOf,
} from "../equivalence/matrix";

/**
 * Forbidden content over every text the equivalence suites draw: the matrix, the extra cases, the JavaScript-step
 * rows, the 60-label resize case and the data stress matrix. The texts are regenerated here (no frame is run). The
 * exact-text snapshots in `examples.test.ts` check the same rules.
 */
function collect(): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const push = (label: string, result: ReturnType<typeof cleanCodeOf>) => {
    if (result.kind === "code") out.push({ label, text: result.code });
  };
  for (const c of EQUIVALENCE_CASES) {
    const dataset = getGoldenDataset(c.base.datasetId);
    push(c.id, cleanCodeOf(configOf(c), dataset.columns, dataset.rows, c.base.size));
  }
  for (const c of EXTRA_CASES) push(c.id, cleanCodeOf(c.config, c.columns, c.rows, c.size));
  for (const c of JS_STEP_INPUTS) push(`js-step ${c.id}`, cleanCodeOf(c.config, c.columns, c.rows, c.size));
  push("60 labels", cleanCodeOf(configFor("vertical-bar", { xColumn: "departamento", yColumn: "presupuesto" }), CATS60_LABELS.columns, CATS60_LABELS.rows));
  for (const dataset of STRESS_DATASETS) {
    for (const c of stressCasesOf(dataset)) push(c.key, cleanCodeOf(c.config, dataset.columns, dataset.rows, c.size));
  }
  return out;
}

describe("clean code: forbidden content", () => {
  it("the checker catches each rule", () => {
    const good = "const orden = d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.v), (d) => d.c);\nPlot.plot({\n  width,\n  marks: []\n})";
    expect(cleanFormProblems(good)).toEqual([]);
    expect(cleanFormProblems("// Usa datos.\nPlot.plot({\n  width\n})")).toEqual([]);
    const bad: string[] = [
      "Plot.plot({\n  x: function () {}\n})",
      "Plot.plot({\n  x: (d) => { return d; }\n})",
      "Plot.plot({\n  style: { background: \"transparent\" }\n})",
      "Plot.plot({\n  width: Math.max(340, width)\n})",
      "Plot.plot({\n  width: anchoGrafica\n})",
      "Plot.plot({\n  marks: [comoEnCrearGrafica(x)]\n})",
      "Plot.plot({\n  marginLeft: margenParaCifras(datos, \"v\")\n})",
      "const ancho = 3;\nPlot.plot({\n  width\n})",
      "const filas = datos;\nconst puntos = filas;\nconst orden = puntos;\nPlot.plot({\n  width\n})",
      "Plot.plot({\n  width\n})\nconst orden = 1;",
      "Plot.plot({\n  width\n});",
      "x;\nPlot.plot({\n  width\n})",
    ];
    for (const text of bad) expect(cleanFormProblems(text), text).not.toEqual([]);
  });

  it("the checker reads the code, not the inside of strings", () => {
    const quoted: string[] = [
      'Plot.plot({\n  marks: [Plot.dot(datos, { x: "a) => { globalThis.x = 1 }; ((b", y: "function return background" })]\n})',
      "Plot.plot({\n  marks: [Plot.dot(datos, { x: \"Plot.plot(\", y: 'margenParaCifras(1); const x = 2;' })]\n})",
      'const filas = datos.map((d) => ({ ...d, columna: d.columna == null ? d.columna : new Date(d.columna) }));\nPlot.plot({\n  marks: [Plot.dot(filas, { x: "columna", title: (d) => d.unicos + "\\" // " })]\n})',
      'const puntos = d3.rollups(\n  datos,\n  (v) => ({ categoria: v[0].c, valor: d3.sum(v, (d) => d.v) }),\n  (d) => d.c\n).map(([, punto]) => punto);\nPlot.plot({\n  width\n})',
    ];
    for (const text of quoted) expect(cleanFormProblems(text), text).toEqual([]);
  });

  it("the checker wants one Plot.plot, only const lines before it and helpers by no name", () => {
    const bad: string[] = [
      "const orden = 1;\nlet x = 2;\nPlot.plot({\n  width\n})",
      "Plot.plot({\n  marks: [Plot.dot(datos, { x: margenParaCifras })]\n})",
      "Plot.plot({\n  width\n})\nPlot.plot({\n  width\n})",
      "Plot.plot({\n  width\n}).foo({\n})",
      "const orden = d3.sort(datos);\nx = 1;\nPlot.plot({\n  width\n})",
      "Plot.plot({\n  width // ancho\n})",
    ];
    for (const text of bad) expect(cleanFormProblems(text), text).not.toEqual([]);
  });

  it("no generated text breaks a rule", () => {
    const texts = collect();
    expect(texts.length).toBeGreaterThan(2700);
    const broken = texts.map(({ label, text }) => ({ label, problems: cleanFormProblems(text) })).filter((entry) => entry.problems.length > 0);
    expect(broken.slice(0, 10)).toEqual([]);
    const constLines = Math.max(...texts.map(({ text }) => (text.match(/^const /gm) ?? []).length));
    expect(constLines).toBeLessThanOrEqual(2);
  }, 120000);

  it("no printed line is longer than 160 characters", () => {
    const linesOver = (texts: { label: string; text: string }[]) =>
      texts.flatMap(({ label, text }) => text.split("\n").filter((line) => line.length > 160).map((line) => ({ label, line })));
    const long = linesOver(collect());
    expect(long.slice(0, 10).map(({ label, line }) => `${label}: ${line.length}: ${line.slice(0, 60)}`)).toEqual([]);
    // Without rows a percentage value label keeps both of its scalings; deep in a grouped text its formatter is 161
    // characters, with no marked point left to break it at.
    const noRows: { label: string; text: string }[] = [];
    for (const dataset of STRESS_DATASETS) {
      for (const c of stressCasesOf(dataset)) {
        const result = cleanCodeOf(c.config, dataset.columns, [], c.size);
        if (result.kind === "code") noRows.push({ label: c.key, text: result.code });
      }
    }
    const longWithoutRows = linesOver(noRows);
    expect(longWithoutRows.length).toBeLessThanOrEqual(12);
    for (const { label, line } of longWithoutRows) {
      expect(line.length, label).toBe(161);
      expect(line.trim(), label).toBe(
        'text: (v) => new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(Math.abs(d3.mean(v)) <= 1 ? d3.mean(v) * 100 : d3.mean(v)) >= 10 ? 0 : 1 })',
      );
    }
  }, 120000);
});
