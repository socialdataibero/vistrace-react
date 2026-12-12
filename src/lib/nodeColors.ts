/** Identity color of each step type (header badge, ports). */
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

/**
 * The same with the greyscale theme on: every type the slate of the bottom toolbar (white text 10.4:1); the badge
 * keeps its icon and name. src/styles/tokens.css sets --vt-step-<type> to these values under data-vt-theme="mono".
 */
export const NODE_HEADER_COLORS_MONO: Record<string, string> = {
  from: "#334155",
  sql: "#334155",
  chart: "#334155",
  join: "#334155",
  group: "#334155",
  table: "#334155",
  distinct: "#334155",
  javascript: "#334155",
  controls: "#334155",
};

export const DEFAULT_NODE_HEADER_COLOR = "#374151";

/**
 * CSS colour for a step type: `var(--vt-step-<type>, <hex>)`. Without the greyscale theme the variable is not
 * defined and the hex applies (today's look); under data-vt-theme="mono" src/styles/tokens.css defines it.
 */
export function getNodeHeaderColor(nodeType: string): string {
  const hex = NODE_HEADER_COLORS[nodeType];
  return hex ? `var(--vt-step-${nodeType}, ${hex})` : `var(--vt-step-default, ${DEFAULT_NODE_HEADER_COLOR})`;
}
