import { describe, expect, it } from "vitest";
import { formatColumnCount, formatRowsSummary } from "./tablePreviewSummary";

describe("tablePreviewSummary", () => {
  it("pluralizes columns in Spanish", () => {
    expect(formatColumnCount(1)).toBe("1 columna");
    expect(formatColumnCount(7)).toBe("7 columnas");
  });

  it("shows every row when the preview is complete", () => {
    expect(formatRowsSummary(16, 16)).toBe("16 filas");
    expect(formatRowsSummary(1, 1)).toBe("1 fila");
  });

  it("says how many rows are shown when the preview is partial", () => {
    expect(formatRowsSummary(8, 16)).toBe("Mostrando 8 de 16 filas");
  });

  it("formats big numbers with es-MX separators", () => {
    expect(formatRowsSummary(250, 12345)).toBe("Mostrando 250 de 12,345 filas");
    expect(formatRowsSummary(12345, 12345)).toBe("12,345 filas");
  });
});
