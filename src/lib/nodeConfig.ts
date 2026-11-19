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
import { t } from "@/i18n";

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

const NODE_PALETTE_ITEMS: Record<NodeType, NodePaletteItem> = {
  from: { type: "from", icon: getNodeTypeIcon("from"), label: t("nodeTypes.types.from.label"), shortcut: "F" },
  sql: { type: "sql", icon: getNodeTypeIcon("sql"), label: t("nodeTypes.types.sql.label"), shortcut: "S" },
  table: { type: "table", icon: getNodeTypeIcon("table"), label: t("nodeTypes.types.table.label"), shortcut: "T" },
  group: { type: "group", icon: getNodeTypeIcon("group"), label: t("nodeTypes.types.group.label"), shortcut: "G" },
  join: { type: "join", icon: getNodeTypeIcon("join"), label: t("nodeTypes.types.join.label"), shortcut: "J" },
  chart: { type: "chart", icon: getNodeTypeIcon("chart"), label: t("nodeTypes.types.chart.label"), shortcut: "C" },
  distinct: { type: "distinct", icon: getNodeTypeIcon("distinct"), label: t("nodeTypes.types.distinct.label"), shortcut: "D" },
  controls: { type: "controls", icon: getNodeTypeIcon("controls"), label: t("nodeTypes.types.controls.label") },
  javascript: { type: "javascript", icon: getNodeTypeIcon("javascript"), label: t("nodeTypes.types.javascript.label") },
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
    label: t("nodeTypes.groups.data"),
    items: [NODE_PALETTE_ITEMS.from, NODE_PALETTE_ITEMS.join],
  },
  {
    id: "prepare",
    label: t("nodeTypes.groups.prepare"),
    items: [NODE_PALETTE_ITEMS.group, NODE_PALETTE_ITEMS.distinct, NODE_PALETTE_ITEMS.controls],
  },
  {
    id: "explore",
    label: t("nodeTypes.groups.explore"),
    items: [NODE_PALETTE_ITEMS.table, NODE_PALETTE_ITEMS.chart],
  },
  {
    id: "advanced",
    label: t("nodeTypes.groups.advanced"),
    items: [NODE_PALETTE_ITEMS.sql, NODE_PALETTE_ITEMS.javascript],
  },
];

export const TOOLBAR_NODE_TYPES: NodePaletteItem[] = Object.values(NODE_PALETTE_ITEMS);

export const CONTEXT_MENU_NODE_GROUPS: NodePaletteGroup[] = TOOLBAR_NODE_GROUPS;

export const CONTEXT_MENU_NODE_TYPES: NodeType[] = CONTEXT_MENU_NODE_GROUPS.flatMap((group) =>
  group.items.map((item) => item.type)
);

export function getNodePaletteItem(type: NodeType): NodePaletteItem {
  return NODE_PALETTE_ITEMS[type];
}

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
