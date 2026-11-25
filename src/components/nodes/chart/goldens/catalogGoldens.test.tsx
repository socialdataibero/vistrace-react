import React from "react";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { t } from "@/i18n";
import type { DAGNode } from "@/engine/types";
import type { ChartWarning } from "@/lib/chartWarnings";
import { GOLDEN_CASES, GOLDEN_TYPE_IDS, goldenFileOf, type GoldenCase } from "./goldenCases";
import { getGoldenDataset } from "./datasets";
import { installJsdomStubs } from "./jsdomStubs";
import { normalizeIds } from "./normalizeMarkup";

/**
 * Goldens of the catalog rendering. They were recorded on the untouched tree (`VT_RECORD_GOLDENS=1`), and from then on
 * they only compare: a missing file or case fails, and the test never writes in compare mode.
 */

const RECORD = process.env.VT_RECORD_GOLDENS === "1";
const GOLDEN_DIR = `${path.resolve(process.cwd(), "src/components/nodes/chart/goldens/__goldens__")}/`;

const { upstream, updateNodeConfig, captured } = vi.hoisted(() => ({
  upstream: { id: "up", result: { columns: [] as { name: string; type: string }[], rows: [] as Record<string, unknown>[], totalRows: undefined as number | undefined } },
  updateNodeConfig: vi.fn(),
  captured: { warnings: [] as unknown[] },
}));

vi.mock("@/stores/dagStore", () => {
  const state = { updateNodeConfig, getUpstreamNodeIds: () => ["up"], nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

// Plot's warnings are stored as the page describes them: the mock only records what the page computed.
vi.mock("@/lib/chartWarnings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chartWarnings")>();
  return {
    ...actual,
    describePlotWarnings: (...args: Parameters<typeof actual.describePlotWarnings>) => {
      const described = actual.describePlotWarnings(...args);
      captured.warnings = described;
      return described;
    },
  };
});

import ChartNodeBody from "./../ChartNode";

type GoldenState = "drawn" | "empty" | `setup:${string}` | "error";
interface GoldenResult {
  state: GoldenState;
  markup: string;
  warnings: ChartWarning[];
}

const SETUP_MESSAGES: Record<string, string> = {
  "geometry-column-missing": "charts.errors.geometryColumnMissing",
  "no-valid-geometries": "charts.errors.noValidGeometries",
  "grid-columns-invalid": "charts.errors.gridColumnsInvalid",
  "sankey-same-columns": "charts.errors.sankeySameColumns",
};

function nodeFor(goldenCase: GoldenCase, extra: Record<string, unknown> = {}): DAGNode {
  const config = {
    chartType: goldenCase.chartType,
    ...(goldenCase.chartCatalogId ? { chartCatalogId: goldenCase.chartCatalogId } : {}),
    ...goldenCase.fields,
    ...(goldenCase.beeswarmAnchor ? { beeswarmAnchor: goldenCase.beeswarmAnchor } : {}),
    ...extra,
  };
  return { id: "c1", type: "chart", config } as unknown as DAGNode;
}

async function renderCase(goldenCase: GoldenCase, extra: Record<string, unknown> = {}): Promise<GoldenResult> {
  const dataset = getGoldenDataset(goldenCase.datasetId);
  upstream.result = { columns: dataset.columns, rows: dataset.rows, totalRows: undefined };
  updateNodeConfig.mockClear();
  captured.warnings = [];
  const restore = installJsdomStubs(goldenCase.size);
  try {
    const { container, unmount } = render(<ChartNodeBody node={nodeFor(goldenCase, extra)} />);
    const viewBox = `viewBox="0 0 ${goldenCase.size.width} ${goldenCase.size.height}"`;
    let result: GoldenResult | undefined;
    await waitFor(
      () => {
        const alert = container.querySelector('[role="alert"]');
        if (alert) {
          const text = alert.textContent ?? "";
          const code = Object.entries(SETUP_MESSAGES).find(([, key]) => text.includes(t(key as never)))?.[0];
          result = { state: code ? `setup:${code}` : "error", markup: "", warnings: [] };
          return;
        }
        if ((container.textContent ?? "").includes(t("charts.states.noMarks"))) {
          result = { state: "empty", markup: "", warnings: [] };
          return;
        }
        const surface = container.querySelector('[role="img"]');
        const html = surface?.innerHTML ?? "";
        if (!html.includes("<svg") || !html.includes(viewBox)) throw new Error("chart not drawn yet");
        result = { state: "drawn", markup: normalizeIds(html), warnings: JSON.parse(JSON.stringify(captured.warnings)) as ChartWarning[] };
      },
      { timeout: 15000 }
    );
    // The mount must not write the config: the cases are complete on purpose.
    expect(updateNodeConfig).not.toHaveBeenCalled();
    unmount();
    return result as GoldenResult;
  } finally {
    restore();
  }
}

function readGoldenFile(type: string): Record<string, GoldenResult> | null {
  const file = `${GOLDEN_DIR}${type}.json`;
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, GoldenResult>;
}

function serialize(entries: Record<string, GoldenResult>): string {
  const lines = Object.entries(entries).map(([id, value]) => `${JSON.stringify(id)}: ${JSON.stringify(value)}`);
  return `{\n${lines.join(",\n")}\n}\n`;
}

/** The type default for `showValues`, written explicitly as «automatic» in the second extra check. */
const SHOW_VALUES_DEFAULT: Record<string, boolean> = { "grid-cartogram": true };

describe.each(GOLDEN_TYPE_IDS)("catalog goldens: %s", (type) => {
  const cases = GOLDEN_CASES.filter((goldenCase) => goldenFileOf(goldenCase) === type);
  const results: Record<string, GoldenResult> = {};
  let stored: Record<string, GoldenResult> | null = null;

  beforeAll(() => {
    if (!RECORD) stored = readGoldenFile(type);
  });

  afterAll(() => {
    if (!RECORD) return;
    fs.mkdirSync(GOLDEN_DIR, { recursive: true });
    const ordered: Record<string, GoldenResult> = {};
    for (const goldenCase of cases) if (results[goldenCase.id]) ordered[goldenCase.id] = results[goldenCase.id];
    fs.writeFileSync(`${GOLDEN_DIR}${type}.json`, serialize(ordered));
  });

  it("has cases", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases.map((goldenCase) => [goldenCase.id, goldenCase] as const))("%s", async (_id, goldenCase) => {
    const result = await renderCase(goldenCase);
    if (RECORD) {
      results[goldenCase.id] = result;
      return;
    }
    expect(stored, `missing golden file ${type}.json`).not.toBeNull();
    const expected = stored?.[goldenCase.id];
    expect(expected, `missing golden for ${goldenCase.id}`).toBeDefined();
    expect(result.state).toBe(expected?.state);
    expect(result.warnings).toEqual(expected?.warnings);
    expect(result.markup === expected?.markup).toBe(true);
  }, 30000);

  const baseCase = cases.find((goldenCase) => goldenCase.chartCatalogId && goldenCase.size.width === 400 && goldenCase.datasetId !== "cartInvalid");
  const automatic = { xLabels: undefined, order: undefined, aggregate: undefined, grid: undefined, showValues: SHOW_VALUES_DEFAULT[type] ?? false };
  it.each([
    ["an empty chartSettings", {}],
    ["every setting explicitly automatic", automatic],
  ] as const)("%s draws the default golden", async (_label, chartSettings) => {
    expect(baseCase).toBeDefined();
    const goldenCase = baseCase as GoldenCase;
    const result = await renderCase(goldenCase, { chartSettings });
    const expected = RECORD ? (await renderCase(goldenCase)) : stored?.[goldenCase.id];
    expect(expected, `missing golden for ${goldenCase.id}`).toBeDefined();
    expect(result.state).toBe(expected?.state);
    expect(result.warnings).toEqual(expected?.warnings);
    expect(result.markup === expected?.markup).toBe(true);
  }, 30000);

  it("has no stale golden entries", () => {
    if (RECORD) return;
    expect(Object.keys(stored ?? {}).sort()).toEqual(cases.map((goldenCase) => goldenCase.id).sort());
  });
});
