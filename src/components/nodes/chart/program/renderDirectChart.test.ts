import { describe, expect, it } from "vitest";
import * as Plot from "@observablehq/plot";
import type { ColumnInfo } from "@/types/nodes";
import { generateChartProgram } from "./generate";
import { renderDirectChart } from "./renderDirectChart";

const columns: ColumnInfo[] = [
  { name: "estado", type: "VARCHAR", nullable: true },
  { name: "ventas", type: "DOUBLE", nullable: true },
];
const datos = [
  { estado: "Norte", ventas: 10 },
  { estado: "Sur", ventas: 25 },
  { estado: "Este", ventas: 5 },
];

describe("renderDirectChart", () => {
  it("runs the program and returns the svg markup without warnings", () => {
    const result = generateChartProgram({
      config: { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "estado", yColumn: "ventas" },
      columns,
      settings: {},
    });
    if (result.kind !== "program") throw new Error("no program");
    const drawn = renderDirectChart({
      Plot,
      program: result.program,
      datos,
      columns,
      plotSize: { width: 400, height: 220 },
      scaleColumns: result.scaleColumns,
    });
    expect(drawn.markup).toContain("<svg");
    expect(drawn.markup).toContain("Norte");
    expect(drawn.rawWarnings).toEqual([]);
    expect(drawn.warnings).toEqual([]);
  });

  it("lets the setup error of the cartogram through", () => {
    const result = generateChartProgram({
      config: { chartType: "grid", chartCatalogId: "grid-cartogram", xColumn: "estado", yColumn: "estado", colorColumn: "estado" },
      columns,
      settings: {},
    });
    if (result.kind !== "program") throw new Error("no program");
    expect(() =>
      renderDirectChart({ Plot, program: result.program, datos, columns, plotSize: { width: 400, height: 220 }, scaleColumns: result.scaleColumns }),
    ).toThrow();
  });

  it("keeps the es-MX date ticks of Date objects in columns typed VARCHAR (JavaScript-step rows)", () => {
    const dateColumns: ColumnInfo[] = [
      { name: "mes", type: "VARCHAR", nullable: true },
      { name: "ventas", type: "DOUBLE", nullable: true },
    ];
    const rows = Array.from({ length: 12 }, (_, i) => ({ mes: new Date(Date.UTC(2022, i, 1)), ventas: i + 1 }));
    const result = generateChartProgram({
      config: { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "mes", yColumn: "ventas" },
      columns: dateColumns,
      settings: {},
    });
    if (result.kind !== "program") throw new Error("no program");
    const drawn = renderDirectChart({
      Plot,
      program: result.program,
      datos: rows,
      columns: dateColumns,
      plotSize: { width: 600, height: 240 },
      scaleColumns: result.scaleColumns,
    });
    expect(drawn.markup).not.toContain("1.6T");
    expect(drawn.markup).not.toContain("2022-01-01T00:00:00.000Z");
    expect(drawn.markup).toMatch(/ene/);
  });

  it("a legacy histogram without a catalog id keeps the label and margin of its stray Y", () => {
    const result = generateChartProgram({
      config: { chartType: "histogram", xColumn: "ventas", yColumn: "estado" },
      columns,
      settings: {},
    });
    if (result.kind !== "program") throw new Error("no program");
    const drawn = renderDirectChart({
      Plot,
      program: result.program,
      datos,
      columns,
      plotSize: { width: 400, height: 220 },
      scaleColumns: result.scaleColumns,
    });
    expect(drawn.markup).toContain("estado");
    expect(drawn.markup).not.toContain("Frequency");
  });
});
