export function formatCount(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString("es-MX")} ${count === 1 ? singular : plural}`;
}
