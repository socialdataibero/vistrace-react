/** Identity color of each step type (header badge, ports, accent bar of the intro header). */
export const NODE_HEADER_COLORS: Record<string, string> = {
  from: "#1e3a5f",
  sql: "#5b21b6",
  chart: "#0f766e",
  join: "#b45309",
  group: "#be185d",
  table: "#1d4ed8",
  distinct: "#0e7490",
  javascript: "#c2410c",
  controls: "#0369a1",
};

export const DEFAULT_NODE_HEADER_COLOR = "#374151";

export function getNodeHeaderColor(nodeType: string): string {
  return NODE_HEADER_COLORS[nodeType] || DEFAULT_NODE_HEADER_COLOR;
}
