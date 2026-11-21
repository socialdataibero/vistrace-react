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
import { CODE_CHART_ICON, getNodeTypeIcon } from "@/lib/iconography";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import { t } from "@/i18n";

export interface NodePaletteItem {
  /** Unique among the palette items; equals `type` for the plain steps. */
  key: string;
  type: NodeType;
  icon: IconType;
  label: string;
  /** One sentence: what the step does (menus, help). */
  description: string;
  shortcut?: string;
  /** Merged over `getDefaultNodeConfig(type)` when the step is created from this item. */
  config?: Partial<NodeConfig>;
}

export interface NodePaletteGroup {
  id: string;
  label: string;
  items: NodePaletteItem[];
}

/** Adds a step; `config` is merged over the default config of the type in the same write. */
export type AddNodeHandler = (
  type: NodeType,
  position?: { x: number; y: number },
  config?: Partial<NodeConfig>
) => string;

function plainItem(type: NodeType, shortcut?: string): NodePaletteItem {
  return {
    key: type,
    type,
    icon: getNodeTypeIcon(type),
    label: t(`nodeTypes.types.${type}.label`),
    description: t(`nodeTypes.types.${type}.description`),
    ...(shortcut ? { shortcut } : {}),
  };
}

const NODE_PALETTE_ITEMS: Record<NodeType, NodePaletteItem> = {
  from: plainItem("from", "F"),
  sql: plainItem("sql", "S"),
  table: plainItem("table", "T"),
  group: plainItem("group", "G"),
  join: plainItem("join", "J"),
  chart: plainItem("chart", "C"),
  distinct: plainItem("distinct", "D"),
  controls: plainItem("controls"),
  javascript: plainItem("javascript"),
};

/** «Crear gráfica desde código»: a chart step created with `variant: "code"` (see src/lib/nodeKinds.ts). */
export const CODE_CHART_PALETTE_ITEM: NodePaletteItem = {
  key: "chart-code",
  type: "chart",
  config: CODE_CHART_CONFIG,
  icon: CODE_CHART_ICON,
  label: t("nodeTypes.variants.chartCode.label"),
  description: t("nodeTypes.variants.chartCode.description"),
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
    items: [NODE_PALETTE_ITEMS.sql, NODE_PALETTE_ITEMS.javascript, CODE_CHART_PALETTE_ITEM],
  },
];

export const TOOLBAR_NODE_TYPES: NodePaletteItem[] = Object.values(NODE_PALETTE_ITEMS);

export const CONTEXT_MENU_NODE_GROUPS: NodePaletteGroup[] = TOOLBAR_NODE_GROUPS;

export const CONTEXT_MENU_NODE_TYPES: NodeType[] = [
  ...new Set(CONTEXT_MENU_NODE_GROUPS.flatMap((group) => group.items.map((item) => item.type))),
];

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
