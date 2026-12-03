export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function getNodeTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    from: "Fuente",
    sql: "SQL personalizado",
    group: "Agrupar y resumir",
    join: "Unir tablas",
    chart: "Crear gráfica",
    table: "Ver tabla",
    distinct: "Quitar duplicados",
    javascript: "JavaScript",
    controls: "Filtro interactivo",
  };
  return labels[type] || type;
}

export function deepClone<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}
