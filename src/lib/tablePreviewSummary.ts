import { t, tp } from "@/i18n";

/** "1 columna", "7 columnas". */
export function formatColumnCount(count: number): string {
  return tp("common.counts.columns", count);
}

/** "16 filas" when everything is shown, "Mostrando 8 de 16 filas" when the preview is partial. */
export function formatRowsSummary(shown: number, total: number): string {
  if (shown < total) {
    return t("nodes.preview.rowsPartial", { shown, total: tp("common.counts.rows", total) });
  }
  return tp("common.counts.rows", total);
}
