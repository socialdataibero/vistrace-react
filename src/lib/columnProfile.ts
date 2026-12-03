/** Header label for a column profile; says when the profile only covers the rows loaded so far. */
export function profileLabel(count: number, singular: string, plural: string, loadedRows: number, totalRows: number): string {
  const amount = new Intl.NumberFormat("en-US", {
    notation: count >= 1000 ? "compact" : "standard",
    maximumFractionDigits: count >= 1000 ? 1 : 0,
  }).format(count);
  const label = `${amount} ${count === 1 ? singular : plural}`;
  return loadedRows < totalRows ? `${label} en las primeras ${loadedRows.toLocaleString("en-US")} filas` : label;
}
