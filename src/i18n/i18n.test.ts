import { describe, expect, it, vi } from "vitest";
import { es, t, tp, type MessageKey } from "./index";
import {
  displayCanvasTitle,
  displayFrameName,
  displayPageName,
  formatDocumentTitle,
  isPlaceholderCanvasTitle,
} from "./display";
import {
  formatCompact,
  formatDateTime,
  formatInteger,
  formatNumber,
  formatPercent,
  formatRelativeTime,
} from "./format";

function leaves(node: unknown, path: string[] = []): Array<[string, unknown]> {
  if (typeof node === "string" || node === null || typeof node !== "object") return [[path.join("."), node]];
  return Object.entries(node).flatMap(([key, value]) => leaves(value, [...path, key]));
}

/** Removes interpolation placeholders ("{rows}") so their names are not read as copy. */
function withoutPlaceholders(text: string): string {
  return text.replace(/\{[^{}]*\}/g, " ");
}

describe("t()", () => {
  it("returns catalog strings and fills named params", () => {
    expect(t("common.actions.cancel")).toBe("Cancelar");
    expect(t("errors.column.title", { column: "edad" })).toBe("No existe la columna «edad»");
  });

  it("formats numeric params for es-MX and leaves unknown placeholders visible", () => {
    expect(t("common.defaults.pageName", { n: 1234 })).toBe("Página 1,234");
    expect(t("common.defaults.pageName")).toBe("Página {n}");
  });

  it("returns the key and warns when a key is missing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(t("common.nope" as MessageKey)).toBe("common.nope");
    expect(warn).toHaveBeenCalled();
  });
});

describe("tp()", () => {
  it("picks one/other and fills {count}", () => {
    expect(tp("common.counts.rows", 1)).toBe("1 fila");
    expect(tp("common.counts.rows", 0)).toBe("0 filas");
    expect(tp("common.counts.tables", 2)).toBe("2 tablas");
    expect(tp("common.counts.rows", 12500)).toBe("12,500 filas");
    expect(tp("common.counts.rows", 1_000_000)).toBe("1,000,000 filas");
  });
});

describe("catalog", () => {
  const entries = leaves(es);

  it("has a non-empty string in every leaf", () => {
    for (const [key, value] of entries) {
      expect(typeof value, key).toBe("string");
      expect((value as string).trim(), key).not.toBe("");
    }
  });

  it("contains no common English UI words", () => {
    const english = /\b(the|and|Select|Connect|Choose|rows|Upload|Delete|Cancel|Close|Save|Untitled|Page|Node|Canvas|Source|Loading|Error:)\b/;
    for (const [key, value] of entries) {
      // Placeholder names ({rows}, {source}…) are code, not copy.
      expect(withoutPlaceholders(value as string), key).not.toMatch(english);
    }
  });

  it("ignores placeholder names but still catches English copy around them", () => {
    const english = /\b(rows|Source)\b/;
    expect(withoutPlaceholders("{rows} filas de {Source}")).not.toMatch(english);
    expect(withoutPlaceholders("{count} rows")).toMatch(english);
  });

  it("has Spanish copy for every node type", () => {
    expect(es.nodeTypes.types.from.label).toBe("Fuente de datos");
    expect(es.nodeTypes.types.chart.label).toBe("Crear gráfica");
    expect(Object.keys(es.nodeTypes.types)).toHaveLength(9);
  });
});

describe("display helpers", () => {
  it("maps persisted English defaults without touching custom names", () => {
    expect(displayCanvasTitle("Untitled Canvas")).toBe("Análisis sin título");
    expect(displayCanvasTitle("  ")).toBe("Análisis sin título");
    expect(displayCanvasTitle(undefined)).toBe("Análisis sin título");
    expect(displayCanvasTitle("Ventas 2024")).toBe("Ventas 2024");

    expect(displayPageName("Page 3")).toBe("Página 3");
    expect(displayPageName("Page 2 (copy)")).toBe("Página 2 (copia)");
    expect(displayPageName("Resumen (copy) (copy)")).toBe("Resumen (copia) (copia)");
    expect(displayPageName("Page one")).toBe("Page one");
    expect(displayPageName("My Page 3")).toBe("My Page 3");

    expect(displayFrameName("Frame 2")).toBe("Marco 2");
    expect(displayFrameName("Indicadores")).toBe("Indicadores");
  });

  it("detects placeholder titles", () => {
    expect(isPlaceholderCanvasTitle("Untitled Canvas")).toBe(true);
    expect(isPlaceholderCanvasTitle("Análisis sin título")).toBe(true);
    expect(isPlaceholderCanvasTitle("")).toBe(true);
    expect(isPlaceholderCanvasTitle("Ventas")).toBe(false);
  });

  it("treats the generated pipeline title as a placeholder only when it names a source table", () => {
    // Without the list of source tables the generated form counts as a chosen title.
    expect(isPlaceholderCanvasTitle("Análisis — ventas")).toBe(false);
    expect(isPlaceholderCanvasTitle("Análisis — ventas", [])).toBe(false);
    expect(isPlaceholderCanvasTitle("Análisis — ventas", ["ventas"])).toBe(true);
    expect(isPlaceholderCanvasTitle("  Análisis — ventas ", ["clientes", "ventas"])).toBe(true);
    // A renamed title that keeps the prefix is the person's choice.
    expect(isPlaceholderCanvasTitle("Análisis — ventas 2024 (final)", ["ventas"])).toBe(false);
    expect(isPlaceholderCanvasTitle("Análisis — Ventas", ["ventas"])).toBe(false);
    expect(isPlaceholderCanvasTitle("Análisis — ", [""])).toBe(false);
    // The other placeholders do not depend on the list.
    expect(isPlaceholderCanvasTitle("Untitled Canvas", ["ventas"])).toBe(true);
  });

  it("formats the document title", () => {
    expect(formatDocumentTitle("prueba 2")).toBe("prueba 2 — vistrace");
    expect(formatDocumentTitle("")).toBe("vistrace");
    expect(formatDocumentTitle(null)).toBe("vistrace");
  });
});

describe("format helpers (es-MX)", () => {
  it("formats numbers", () => {
    expect(formatNumber(1234.5)).toBe("1,234.5");
    expect(formatInteger(1234.6)).toBe("1,235");
    expect(formatCompact(1200)).toMatch(/^1\.2\s?(mil|k)$/);
    expect(formatPercent(0.25)).toMatch(/^25\s?%$/);
    expect(formatPercent(0.1234, 1)).toMatch(/^12\.3\s?%$/);
  });

  it("formats dates and relative times", () => {
    expect(formatDateTime(new Date(2024, 0, 15, 9, 30))).toMatch(/15 ene 2024/);
    const now = new Date(2024, 0, 15, 12, 0).getTime();
    expect(formatRelativeTime(now - 20_000, now)).toBe("hace un momento");
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe("hace 5 minutos");
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe("hace 3 horas");
    expect(formatRelativeTime(now - 24 * 3_600_000, now)).toBe("ayer");
  });

  it("switches to the next unit when rounding reaches it", () => {
    const now = new Date(2024, 0, 15, 12, 0).getTime();
    expect(formatRelativeTime(now - 59.7 * 60_000, now)).toBe("hace 1 hora");
    expect(formatRelativeTime(now - 23.6 * 3_600_000, now)).toBe("ayer");
    expect(formatRelativeTime(now - 6.6 * 86_400_000, now)).toBe("la semana pasada");
  });
});
