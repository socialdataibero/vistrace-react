import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ColumnInfo } from "@/types/nodes";
import { installChartSandbox, type ChartSandbox } from "@/test/chartSandboxRuntime";
import { installJsdomStubs } from "../../goldens/jsdomStubs";
import { prepareRows } from "../../sandbox/sandboxProtocol";
import {
  STRESS_DATASETS,
  STRESS_EXPECTED_REFUSALS,
  STRESS_TYPES,
  cleanCodeOf,
  compareCleanWithPage,
  configFor,
  firstDifference,
  stressCasesOf,
  thinningWidths,
  type Row,
} from "./matrix";

/**
 * The data stress matrix (blanks, one or two rows, many categories, extreme values, date spans, awkward column names)
 * and the data refresh after «Ejecutar». The datasets and configurations live in `matrix.ts` so that the
 * forbidden-content test can regenerate the same texts.
 */
describe("equivalence: the data stress matrix", () => {
  let sandbox: ChartSandbox;
  let refusals = 0;
  let compared = 0;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  for (const dataset of STRESS_DATASETS) {
    it(dataset.id, async () => {
      const failures: string[] = [];
      for (const stressCase of stressCasesOf(dataset)) {
        const result = await compareCleanWithPage(sandbox, { config: stressCase.config, columns: dataset.columns, rows: dataset.rows, size: stressCase.size });
        compared++;
        if (result.status === "both-refuse") refusals++;
        else if (result.status === "failed") failures.push(`${stressCase.key}: ${result.reason}`);
        else if (result.status === "differs") failures.push(`${stressCase.key}: differs\n${result.code}\n${firstDifference(result.page, result.frame)}`);
        else if (!result.warningsEqual) failures.push(`${stressCase.key}: warnings differ`);
      }
      expect(failures, failures.slice(0, 3).join("\n\n")).toEqual([]);
    }, 300000);
  }

  it("refuses exactly the six cartograms over missing columns, on both sides", () => {
    expect(compared).toBeGreaterThan(2000);
    expect(refusals).toBe(STRESS_EXPECTED_REFUSALS);
  });
});

// ── data refresh after «Ejecutar»: generated on rows A, drawn on rows B ──
const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const SIZE = { width: 400, height: 220 };

function codeOn(config: ReturnType<typeof configFor>, columns: ColumnInfo[], rows: Row[]): string {
  const result = cleanCodeOf(config, columns, rows, SIZE);
  if (result.kind !== "code") throw new Error(`no code: ${result.kind}`);
  return result.code;
}

function texts(markup: string, selector: string): string[] {
  const holder = document.createElement("div");
  holder.innerHTML = markup;
  return [...holder.querySelectorAll(`${selector} text`)].map((t) => t.textContent ?? "");
}

describe("data refresh after «Ejecutar» without editing", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  it("orders categories that arrive later like the page", async () => {
    const columns = [col("cat", "VARCHAR"), col("val", "DOUBLE")];
    const before = [{ cat: "A", val: 5 }, { cat: "", val: 3 }, { cat: "B", val: 9 }, { cat: null, val: 1 }];
    const after = [...before, { cat: "C", val: 50 }, { cat: "D", val: 40 }];
    const config = configFor("vertical-bar", { xColumn: "cat", yColumn: "val" }, { order: "desc" });
    const code = codeOn(config, columns, before);
    expect(code).toMatch(/^const orden = /);
    const result = await compareCleanWithPage(sandbox, { config, columns, rows: after, size: SIZE, code });
    if (result.status === "differs") expect.fail(firstDifference(result.page, result.frame));
    expect(result.status).toBe("equal");
  });

  it("keeps drawing when blanks reach a converted DATE category or text dates", async () => {
    const columns = [col("fecha", "DATE"), col("val", "DOUBLE"), col("marca", "VARCHAR")];
    const make = (n: number) => Array.from({ length: n }, (_, i) => ({ fecha: new Date(Date.UTC(2024, 0, 1 + i)).toJSON(), val: 10 + i, marca: new Date(Date.UTC(2024, 0, 1 + i)).toJSON().slice(0, 10) }));
    const before = make(6);
    const after = [...make(6), { fecha: null, val: 3, marca: null }];
    for (const [name, config] of [
      ["bar on a DATE category", configFor("vertical-bar", { xColumn: "fecha", yColumn: "val" })],
      ["line on text dates", configFor("line-chart", { xColumn: "marca", yColumn: "val" })],
    ] as const) {
      const code = codeOn(config, columns, before);
      expect(code, name).toMatch(/^const filas = /);
      const result = await compareCleanWithPage(sandbox, { config, columns, rows: after, size: SIZE, code });
      expect(result.status, `${name}: ${JSON.stringify(result).slice(0, 300)}`).not.toBe("failed");
      // Equal markup has equal ticks; otherwise compare the tick labels themselves.
      if (result.status !== "differs") {
        expect(result.status, name).toBe("equal");
        continue;
      }
      expect(texts(result.frame, 'g[aria-label="x-axis tick label"]'), name).toEqual(texts(result.page, 'g[aria-label="x-axis tick label"]'));
    }
  });

  it("keeps the generated numbers when the values change scale (accepted difference: the edited text keeps its numbers)", async () => {
    const columns = [col("cat", "VARCHAR"), col("val", "DOUBLE")];
    const before = ["A", "B", "C"].map((cat, i) => ({ cat, val: 10 + i * 20 }));
    const after = ["A", "B", "C"].map((cat, i) => ({ cat, val: 2_000_000 + i * 1_500_000 }));
    const config = configFor("vertical-bar", { xColumn: "cat", yColumn: "val" });
    const code = codeOn(config, columns, before);
    expect(code).not.toContain("tickFormat");
    const result = await compareCleanWithPage(sandbox, { config, columns, rows: after, size: SIZE, code });
    // When this starts to pass as equal, the generated text follows the values: update the frontend guide
    // («el texto editado conserva sus cifras») and this test together.
    expect(result.status).toBe("differs");
    if (result.status !== "differs") return;
    const frameLabels = texts(result.frame, 'g[aria-label="y-axis tick label"]');
    const pageLabels = texts(result.page, 'g[aria-label="y-axis tick label"]');
    expect(pageLabels.some((label) => label.endsWith("M"))).toBe(true);
    expect(frameLabels.some((label) => /^\d{1,3}(,\d{3})+$/.test(label))).toBe(true);
  });
});

// ── thinning after a data refresh: it follows the data only when the text has a `ticks` line ──
const PRODUCT_COLUMNS = [col("producto", "VARCHAR"), col("ventas", "DOUBLE")];
const products = (categories: number, count: number, blanks = false, name = (k: number) => `Producto ${String(k).padStart(2, "0")}`): Row[] =>
  Array.from({ length: count }, (_, i) => ({ producto: blanks && i % 9 === 0 ? null : name(i % categories), ventas: ((i * 37) % 101) + 3 }));
const xLabels = (markup: string) => texts(markup, 'g[aria-label="x-axis tick label"]');

describe("thinning after a data refresh", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  it("a guard for blank categories counts the labels of the data it draws", async () => {
    const config = configFor("vertical-bar", { xColumn: "producto", yColumn: "ventas" }, { xLabels: "horizontal" });
    const size = { width: 900, height: 420 };
    const short = (k: number) => `P${String(k).padStart(2, "0")}`;
    const before = products(30, 90, true, short);
    const generated = cleanCodeOf(config, PRODUCT_COLUMNS, before, size);
    if (generated.kind !== "code") throw new Error(generated.kind);
    expect(generated.code).toContain("ticks: ");
    expect(generated.code).not.toMatch(/>= \d/);
    for (const width of thinningWidths(generated.code, 30)) {
      const same = await compareCleanWithPage(sandbox, { config, columns: PRODUCT_COLUMNS, rows: before, size: { width, height: 420 }, code: generated.code });
      if (same.status === "differs") expect.fail(`at ${width}: ${firstDifference(same.page, same.frame)}`);
      expect(same.status, `at ${width}`).toBe("equal");
    }
    const result = await compareCleanWithPage(sandbox, { config, columns: PRODUCT_COLUMNS, rows: products(80, 240, true, short), size, code: generated.code });
    if (result.status !== "differs" && result.status !== "equal") throw new Error(JSON.stringify(result));
    if (result.status === "differs") expect(xLabels(result.frame)).toEqual(xLabels(result.page));
  });

  // A text generated when every label fitted has no `ticks` line and stays as generated, like margins and rotation.
  it.each([
    ["5 categories, then 60", products(5, 20), products(60, 120)],
    ["20 categories with a blank, then 60 with a blank", products(20, 60, true), products(60, 180, true)],
  ] as const)("without a ticks line every label is drawn: %s", async (_label, before, after) => {
    const config = configFor("vertical-bar", { xColumn: "producto", yColumn: "ventas" });
    const generated = cleanCodeOf(config, PRODUCT_COLUMNS, [...before], SIZE);
    if (generated.kind !== "code") throw new Error(generated.kind);
    expect(generated.code).not.toContain("ticks:");
    const result = await compareCleanWithPage(sandbox, { config, columns: PRODUCT_COLUMNS, rows: [...after], size: SIZE, code: generated.code });
    if (result.status !== "differs") throw new Error(JSON.stringify(result).slice(0, 300));
    expect(xLabels(result.frame)).toHaveLength(60);
    expect(xLabels(result.page).length).toBeLessThan(60);
  });
});

// ── no rows yet: the generic text ──
describe("without rows", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());
  const dataset = STRESS_DATASETS[0];

  it("every stress configuration gives a text", () => {
    const kinds = STRESS_TYPES.map(([type, fieldsOf]) => `${type} ${cleanCodeOf(configFor(type, fieldsOf(dataset.roles)), dataset.columns, []).kind}`);
    expect(kinds).toHaveLength(25);
    expect(kinds.filter((kind) => !kind.endsWith(" code"))).toEqual([]);
  });

  it("the generic cartogram text draws on no rows and later on rows", async () => {
    const rows = STRESS_DATASETS.find((d) => d.id === "r250")?.rows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    for (const [type, fieldsOf] of STRESS_TYPES.filter(([type]) => type === "grid-cartogram")) {
      const config = configFor(type, fieldsOf(dataset.roles));
      const generated = cleanCodeOf(config, dataset.columns, []);
      if (generated.kind !== "code") throw new Error(generated.kind);
      expect(generated.code).not.toContain("const celdas");
      expect(generated.code).not.toContain("diverging-log");
      for (const drawnRows of [[], rows]) {
        const restore = installJsdomStubs(SIZE);
        try {
          const drawn = await sandbox.draw({ codigo: generated.code, datos: prepareRows(drawnRows, dataset.columns), columnas: dataset.columns, totalFilas: drawnRows.length, size: SIZE });
          expect(drawn.answer?.tipo, `${generated.code}\n${JSON.stringify(drawn.answer)}`).toBe("dibujada");
        } finally {
          restore();
        }
      }
    }
  });
});

// ── the comparison itself ──
describe("the comparison of frame and page", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  it("sees a different root style on a chart without a legend", async () => {
    const config = configFor("vertical-bar", { xColumn: "producto", yColumn: "ventas" });
    const rows = products(5, 20);
    const code = codeOn(config, PRODUCT_COLUMNS, rows);
    expect(code).toContain('style: { fontSize: "10px" }');
    expect(code).not.toContain("legend");
    const result = await compareCleanWithPage(sandbox, { config, columns: PRODUCT_COLUMNS, rows, size: SIZE, code: code.replace('fontSize: "10px"', 'fontSize: "13px"') });
    expect(result.status).toBe("differs");
  });
});
