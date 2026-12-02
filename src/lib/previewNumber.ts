/** Formats a number cell with the digits the query returned (ROUND(x, 3) stays 0.135) or its DECIMAL scale. */
export function formatPreviewNumber(value: number, columnType: string): string {
  const scale = /DECIMAL\(\d+,\s*(\d+)\)/i.exec(columnType)?.[1];
  if (scale !== undefined) return value.toLocaleString(undefined, { minimumFractionDigits: Number(scale), maximumFractionDigits: Number(scale) });
  return value.toLocaleString(undefined, { maximumFractionDigits: 6 });
}
