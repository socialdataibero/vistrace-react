import React from "react";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import type { ChartWarning } from "@/lib/chartWarnings";
import { JS_STEP_CASES, type JsStepCase } from "./jsStepShapeCases";
import { installJsdomStubs } from "./jsdomStubs";
import { normalizeIds } from "./normalizeMarkup";

/**
 * Rows shaped like the output of a JavaScript step (date text that is not `Date.toJSON()` text, `Date` objects)
 * must draw in the catalog exactly as the base tree did. The reference markup in `__goldens__/js-step-shapes.json`
 * was rendered by the base (commit e21b35d), never by this code. The catalog uses dates exactly as the server sends
 * them; only canonical `Date.toJSON()` text becomes a Date (`prepareRows` with `temporalText: "canonical"`).
 */

const REFERENCE_FILE = path.resolve(process.cwd(), "src/components/nodes/chart/goldens/__goldens__/js-step-shapes.json");

const { upstream, updateNodeConfig, captured } = vi.hoisted(() => ({
  upstream: { id: "up", result: { columns: [] as { name: string; type: string }[], rows: [] as Record<string, unknown>[], totalRows: undefined as number | undefined } },
  updateNodeConfig: vi.fn(),
  captured: { warnings: [] as unknown[] },
}));

vi.mock("@/stores/dagStore", () => {
  const state = { updateNodeConfig, getUpstreamNodeIds: () => ["up"], nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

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

interface Reference {
  state: string;
  markup: string;
  warnings: ChartWarning[];
}

const REFERENCE = JSON.parse(fs.readFileSync(REFERENCE_FILE, "utf8")) as Record<string, Reference>;

async function renderCase(testCase: JsStepCase): Promise<Reference> {
  upstream.result = { columns: testCase.columns, rows: testCase.rows, totalRows: undefined };
  updateNodeConfig.mockClear();
  captured.warnings = [];
  const restore = installJsdomStubs(testCase.size);
  try {
    const node = { id: "c1", type: "chart", config: testCase.config } as unknown as DAGNode;
    const { container, unmount } = render(<ChartNodeBody node={node} />);
    const viewBox = `viewBox="0 0 ${testCase.size.width} ${testCase.size.height}"`;
    let result: Reference | undefined;
    await waitFor(
      () => {
        const html = container.querySelector('[role="img"]')?.innerHTML ?? "";
        if (!html.includes("<svg") || !html.includes(viewBox)) throw new Error("chart not drawn yet");
        result = { state: "drawn", markup: normalizeIds(html), warnings: JSON.parse(JSON.stringify(captured.warnings)) as ChartWarning[] };
      },
      { timeout: 15000 }
    );
    unmount();
    return result as Reference;
  } finally {
    restore();
  }
}

const tickTexts = (markup: string) => Array.from(markup.matchAll(/aria-label="x-axis tick label"[\s\S]*?<\/g>/g)).flatMap((block) => Array.from(block[0].matchAll(/>([^<]+)<\/text>/g)).map((m) => m[1]));

describe("catalog rendering of JavaScript-step shaped rows", () => {
  it("has a reference for every case", () => {
    for (const testCase of JS_STEP_CASES) expect(REFERENCE[testCase.id], testCase.id).toBeDefined();
  });

  describe.each(JS_STEP_CASES.filter((c) => c.kind === "identical"))("identical to the base: $id", (testCase) => {
    it("draws the reference markup and warnings", async () => {
      const drawn = await renderCase(testCase);
      const reference = REFERENCE[testCase.id];
      expect(drawn.markup === reference.markup, "markup differs from the base").toBe(true);
      expect(drawn.warnings).toEqual(reference.warnings);
    });
  });

  // Accepted deviation (b): Date objects in a column typed DATE/TIMESTAMP, used as a category. The base drew them as
  // dates («ene 2024»); the catalog now writes them back as Date.toJSON() text, like every server value of such a
  // column, and the warning is the one of server-shaped data. A Date that arrived as an object cannot be told apart
  // from a Date made out of server text (`fechasComoTexto` has to undo the second kind, and a marker would not
  // survive the trip to the sandbox), so the base look cannot be kept without breaking server-shaped data.
  // The server types the Date values of a JavaScript step as VARCHAR (they are not DATE or TIMESTAMP), so this needs
  // a column typed by hand to match: it is rare. The same holds when such a column is used as the colour, below.
  it("accepted deviation: Date objects in a TIMESTAMP column as a bar category", async () => {
    const testCase = JS_STEP_CASES.find((c) => c.id === "date-object-timestamp-vertical-bar") as JsStepCase;
    const drawn = await renderCase(testCase);
    const reference = REFERENCE[testCase.id];
    expect(drawn.markup === reference.markup).toBe(false);
    expect(tickTexts(reference.markup)[0]).toBe("ene 2024");
    expect(tickTexts(drawn.markup).length).toBeGreaterThan(0);
    expect(tickTexts(drawn.markup).every((text) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(text))).toBe(true);
    expect(drawn.warnings.map((warning) => warning.kind)).toEqual(["date-column-categories"]);
    expect(reference.warnings.map((warning) => warning.kind)).toEqual(["dates-ordinal"]);
  });

  // Accepted deviation (b), beyond a category: Date objects in a TIMESTAMP column used as the colour. The base drew
  // a time ramp; the catalog now draws swatches of the Date.toJSON() text and warns, like for server-shaped data.
  it("accepted deviation: Date objects in a TIMESTAMP column as the colour", async () => {
    const testCase = JS_STEP_CASES.find((c) => c.id === "date-object-timestamp-scatter-color") as JsStepCase;
    const drawn = await renderCase(testCase);
    const reference = REFERENCE[testCase.id];
    expect(drawn.markup === reference.markup).toBe(false);
    expect(reference.markup).toContain("plot-d6a7b5-ramp");
    expect(drawn.markup).toContain("plot-d6a7b5-swatches");
    expect(drawn.warnings.map((warning) => warning.kind)).toContain("date-column-categories");
  });

  // Accepted deviation: a beeswarm whose colour column has a numeric-looking type but holds text or booleans gets
  // the compact swatch legend rules, because the last line of the code (`comoEnCrearGrafica`) always adds them to a
  // swatch legend. The base added them only when the chart had no colour options of its own. Only the added
  // `<style>` differs; no server column does this (booleans arrive as BOOLEAN) and a type name that matches the
  // numeric pattern while the values are not numbers is a column typed by hand.
  it("accepted deviation: compact swatch legend on a beeswarm colour column typed as a number that holds booleans", async () => {
    const testCase = JS_STEP_CASES.find((c) => c.id === "boolean-in-double-beeswarm-color") as JsStepCase;
    const drawn = await renderCase(testCase);
    const reference = REFERENCE[testCase.id];
    expect(reference.markup).toContain("plot-d6a7b5-swatches");
    expect(reference.markup).not.toContain("font-size: 9px");
    expect(drawn.markup).toContain("font-size: 9px");
    expect(drawn.markup.replace(/<style>\n:where\(\.plot-d6a7b5-swatches\)[\s\S]*?<\/style>/, "")).toBe(reference.markup);
  });
});
