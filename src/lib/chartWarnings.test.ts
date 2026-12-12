import { describe, expect, it } from "vitest";
import * as Plot from "@observablehq/plot";
import { capturePlotWarnings, describePlotWarnings, stripPlotWarningGlyph } from "./chartWarnings";
import { coerceTemporalColumns } from "@/components/nodes/chart/chartUtils";
import { t } from "@/i18n";
import type { ColumnInfo } from "@/types/nodes";

describe("capturePlotWarnings", () => {
  it("collects warnings and restores console.warn", () => {
    const before = console.warn;
    const { value, warnings } = capturePlotWarnings(() => { console.warn("a"); return 7; });
    expect(value).toBe(7);
    expect(warnings).toEqual(["a"]);
    expect(console.warn).toBe(before);
  });

  it("restores console.warn even if rendering throws", () => {
    const before = console.warn;
    expect(() => capturePlotWarnings(() => { throw new Error("boom"); })).toThrow("boom");
    expect(console.warn).toBe(before);
  });
});

describe("stripPlotWarningGlyph", () => {
  const glyph = '<text x="400" y="20" dy="-1em" text-anchor="end">⚠️<title>1 warning. Please check the console.</title></text>';
  it("removes the glyph and keeps the rest", () => {
    const out = stripPlotWarningGlyph(`<svg><g><text>⚠ etiqueta</text></g><text>valor</text>${glyph}</svg>`);
    expect(out).not.toContain("warning");
    expect(out).toContain("valor");
    expect(out).toContain("⚠ etiqueta");
  });
  it("returns the same markup when there is no glyph", () => {
    const markup = "<svg><text>hola</text></svg>";
    expect(stripPlotWarningGlyph(markup)).toBe(markup);
  });
});

const rows = [{ fecha: "2020-01-01", v: 1 }, { fecha: "2020-01-02", v: 2 }, { fecha: "2020-01-03", v: 3 }];
const columns = [{ name: "fecha", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }] as ColumnInfo[];
const plotLine = (data: Record<string, unknown>[]) => Plot.plot({ marks: [Plot.line(data, { x: "fecha", y: "v" })] });

describe("describePlotWarnings with Plot's real messages", () => {
  it("explains dates stored as text (evidence scenario) and goes away after coercion", () => {
    const before = capturePlotWarnings(() => plotLine(rows));
    expect(before.warnings).toHaveLength(1);
    expect(before.value.outerHTML).toContain("⚠");
    const described = describePlotWarnings(before.warnings, { x: "fecha" });
    expect(described).toEqual([expect.objectContaining({ kind: "date-strings", column: "fecha" })]);
    expect(described[0].message).toContain("«fecha»");
    expect(described[0].message).toContain("CAST(fecha AS DATE)");

    const after = capturePlotWarnings(() => plotLine(coerceTemporalColumns(rows, columns, ["fecha"])));
    expect(after.warnings).toHaveLength(0);
    expect(after.value.outerHTML).not.toContain("⚠");
  });

  it("does not suggest CAST when the column is already a date type", () => {
    const before = capturePlotWarnings(() => Plot.plot({ marks: [Plot.barY(rows, { x: "fecha", y: "v" })] }));
    const described = describePlotWarnings(before.warnings, { x: "fecha" }, { fecha: "DATE" });
    expect(described[0].kind).toBe("date-column-categories");
    expect(described[0].message).not.toContain("CAST");
    expect(described[0].message).toContain("Línea");
  });

  it("explains dates on an ordinal scale and numbers stored as text", () => {
    const dates = capturePlotWarnings(() => Plot.plot({ marks: [Plot.barY([{ d: new Date(0), v: 1 }], { x: "d", y: "v" })] }));
    expect(describePlotWarnings(dates.warnings, { x: "d" })[0].kind).toBe("dates-ordinal");
    const nums = capturePlotWarnings(() => Plot.plot({ marks: [Plot.barY([{ d: "10", v: 1 }], { x: "d", y: "v" })] }));
    const described = describePlotWarnings(nums.warnings, { x: "d" });
    expect(described[0].kind).toBe("numeric-strings");
    expect(described[0].message).toContain("CAST(d AS DOUBLE)");
  });

  it("falls back to a generic notice that keeps the raw text", () => {
    const [warning] = describePlotWarnings(["Warning: something odd"]);
    expect(warning.kind).toBe("other");
    expect(warning.message).toBe(t("charts.warnings.other"));
    expect(warning.details).toBe("Warning: something odd");
  });

  it("does not repeat the same warning", () => {
    const raw = capturePlotWarnings(() => plotLine(rows)).warnings;
    expect(describePlotWarnings([...raw, ...raw], { x: "fecha" })).toHaveLength(1);
  });
});

describe("describePlotWarnings in a code step", () => {
  it("does not send to a Datos tab the step does not have", () => {
    const [warning] = describePlotWarnings(["something unexpected"], {}, {}, true);
    expect(warning.message).not.toMatch(/pestaña Datos/);
    const [chartWarning] = describePlotWarnings(["something unexpected"]);
    expect(chartWarning.message).toMatch(/pestaña Datos/);
  });
});
