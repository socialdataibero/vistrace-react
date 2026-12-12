/**
 * Observable Plot dibuja un "⚠️" dentro del SVG cuando avisa de algo, y su única explicación es un
 * tooltip en inglés. Aquí se capturan los avisos que Plot emite durante `Plot.plot`, se quita el
 * glifo del marcado y se traducen a explicaciones en español que dicen qué pasa y qué hacer.
 */
import { t } from "@/i18n";

/** Ejecuta `render` (síncrono) y devuelve los mensajes que Plot mandó a `console.warn`. */
export function capturePlotWarnings<T>(render: () => T): { value: T; warnings: string[] } {
  const original = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(" "));
    original.apply(console, args);
  };
  try {
    const value = render();
    return { value, warnings };
  } finally {
    console.warn = original;
  }
}

/**
 * Quita del marcado el texto "⚠️" que Plot agrega al final del SVG (con su <title> "N warning(s)…").
 * Solo toca un <text> hijo directo del <svg> que empieza con ⚠ y cuyo <title> habla de "warning".
 */
export function stripPlotWarningGlyph(markup: string): string {
  if (!markup.includes("⚠") || typeof document === "undefined") return markup;
  const container = document.createElement("div");
  container.innerHTML = markup;
  let removed = false;
  container.querySelectorAll("svg > text").forEach((node) => {
    const title = node.querySelector("title")?.textContent ?? "";
    if ((node.textContent ?? "").trim().startsWith("⚠") && /warning/i.test(title)) {
      node.remove();
      removed = true;
    }
  });
  return removed ? container.innerHTML : markup;
}

export type ChartWarningKind = "date-strings" | "date-column-categories" | "dates-ordinal" | "numeric-strings" | "other";

export interface ChartWarning {
  kind: ChartWarningKind;
  /** Columna de la gráfica a la que se refiere, cuando se pudo saber. */
  column?: string;
  /** Explicación en español: qué pasa y qué hacer. */
  message: string;
  /** Texto original de Plot, solo para el tipo "other". */
  details?: string;
}

/** Columna que dibuja cada escala de Plot (`x`, `y`, `fx`…), para nombrarla en el aviso. */
export type PlotScaleColumns = Partial<Record<string, string | undefined>>;

/** Tipo SQL declarado de cada columna (por nombre). */
export type PlotColumnTypes = Record<string, string>;

const DATE_TYPE = /date|timestamp/i;

const SCALE_MESSAGE =
  /associated with the (\w+) scale are (dates|strings that appear to be dates|strings that appear to be numbers)/;

function describeSubject(scale: string, column: string | undefined) {
  if (column) return t("charts.warnings.subjectColumn", { column });
  if (scale === "x") return t("charts.warnings.subjectAxisX");
  if (scale === "y") return t("charts.warnings.subjectAxisY");
  return t("charts.warnings.subjectOther");
}

/** Convierte los mensajes de Plot en avisos en español, sin repetir el mismo aviso para la misma columna. `fromCode`: el paso de código no tiene pestaña Datos, así que el aviso genérico habla del código. */
export function describePlotWarnings(raw: string[], scaleColumns: PlotScaleColumns = {}, columnTypes: PlotColumnTypes = {}, fromCode = false): ChartWarning[] {
  const result: ChartWarning[] = [];
  const seen = new Set<string>();
  const unknown: string[] = [];

  for (const text of raw) {
    const match = SCALE_MESSAGE.exec(text);
    if (!match) {
      if (text.trim() && !unknown.includes(text)) unknown.push(text);
      continue;
    }
    const [, scale, what] = match;
    const column = scaleColumns[scale];
    // A DATE/TIMESTAMP column reaches the browser as ISO text; "convert it to a date" would be futile advice.
    const alreadyDate = column !== undefined && DATE_TYPE.test(columnTypes[column] ?? "");
    const kind: ChartWarningKind =
      what === "dates" ? "dates-ordinal"
      : what === "strings that appear to be dates" ? (alreadyDate ? "date-column-categories" : "date-strings")
      : "numeric-strings";
    const id = `${kind}:${column ?? scale}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const params = { subject: describeSubject(scale, column), sqlColumn: column ?? t("charts.warnings.sqlColumnFallback") };
    const message =
      kind === "date-strings"
        ? t("charts.warnings.dateStrings", params)
        : kind === "date-column-categories"
          ? t("charts.warnings.dateColumnCategories", params)
        : kind === "dates-ordinal"
          ? t("charts.warnings.datesOrdinal", params)
          : t("charts.warnings.numericStrings", params);
    result.push({ kind, ...(column ? { column } : {}), message });
  }

  if (unknown.length > 0) {
    result.push({ kind: "other", message: t(fromCode ? "charts.warnings.otherCode" : "charts.warnings.other"), details: unknown.join("\n") });
  }
  return result;
}
