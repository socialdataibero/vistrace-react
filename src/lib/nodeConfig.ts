import {
  ChartConfig,
  ControlsConfig,
  DistinctConfig,
  FromConfig,
  GroupConfig,
  JavaScriptConfig,
  JoinConfig,
  NodeConfig,
  NodeType,
  SQLConfig,
  TableDisplayConfig,
} from "@/types/nodes";
import type { IconType } from "react-icons";
import { getNodeTypeIcon } from "@/lib/iconography";

export interface NodePaletteItem {
  type: NodeType;
  icon: IconType;
  label: string;
  shortcut?: string;
}

export interface NodePaletteGroup {
  id: string;
  label: string;
  items: NodePaletteItem[];
}

export const NODE_PALETTE_ITEMS: Record<NodeType, NodePaletteItem> = {
  from: { type: "from", icon: getNodeTypeIcon("from"), label: "Fuente", shortcut: "F" },
  sql: { type: "sql", icon: getNodeTypeIcon("sql"), label: "SQL personalizado", shortcut: "S" },
  table: { type: "table", icon: getNodeTypeIcon("table"), label: "Ver tabla", shortcut: "T" },
  group: { type: "group", icon: getNodeTypeIcon("group"), label: "Agrupar y resumir", shortcut: "G" },
  join: { type: "join", icon: getNodeTypeIcon("join"), label: "Unir tablas", shortcut: "J" },
  chart: { type: "chart", icon: getNodeTypeIcon("chart"), label: "Crear gráfica", shortcut: "C" },
  distinct: { type: "distinct", icon: getNodeTypeIcon("distinct"), label: "Quitar duplicados", shortcut: "D" },
  controls: { type: "controls", icon: getNodeTypeIcon("controls"), label: "Filtro interactivo" },
  javascript: { type: "javascript", icon: getNodeTypeIcon("javascript"), label: "JavaScript" },
};

export const NODE_SHORTCUTS: Partial<Record<string, NodeType>> = {
  f: "from",
  s: "sql",
  t: "table",
  g: "group",
  j: "join",
  c: "chart",
  d: "distinct",
};

export const TOOLBAR_NODE_GROUPS: NodePaletteGroup[] = [
  {
    id: "data",
    label: "Datos",
    items: [NODE_PALETTE_ITEMS.from, NODE_PALETTE_ITEMS.join],
  },
  {
    id: "prepare",
    label: "Preparar",
    items: [NODE_PALETTE_ITEMS.group, NODE_PALETTE_ITEMS.distinct, NODE_PALETTE_ITEMS.controls],
  },
  {
    id: "explore",
    label: "Explorar",
    items: [NODE_PALETTE_ITEMS.table, NODE_PALETTE_ITEMS.chart],
  },
  {
    id: "advanced",
    label: "Avanzado",
    items: [NODE_PALETTE_ITEMS.sql, NODE_PALETTE_ITEMS.javascript],
  },
];

export const CONTEXT_MENU_NODE_GROUPS: NodePaletteGroup[] = TOOLBAR_NODE_GROUPS;

export function getDefaultNodeConfig(type: NodeType): NodeConfig {
  switch (type) {
    case "from":
      return { tableName: "", filters: [] } as FromConfig;
    case "sql":
      return { query: "SELECT * FROM input", autoRun: false } as SQLConfig;
    case "group":
      return { groupByColumns: [], aggregations: [], configVersion: 0, lastRunVersion: 0 } as GroupConfig;
    case "join":
      return { joinType: "INNER", leftColumn: "", rightColumn: "" } as JoinConfig;
    case "chart":
      return {} as ChartConfig;
    case "table":
      return { hiddenColumns: [] } as TableDisplayConfig;
    case "distinct":
      return { columns: [] } as DistinctConfig;
    case "javascript":
      return { code: "// input is available\nreturn input;" } as JavaScriptConfig;
    case "controls":
      return { controls: [] } as ControlsConfig;
  }
}
