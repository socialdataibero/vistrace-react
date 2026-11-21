import type { DAGNode } from "@/engine/types";
import type { ControlsConfig, FromConfig } from "@/types/nodes";
import { t } from "@/i18n";

/**
 * Name a step shows on the canvas («tabla_1a2b3», or the table name of a source): what menus and
 * announcements call it. Display-only, never stored or compared.
 */
export function getStepDisplayName(node: Pick<DAGNode, "id" | "type" | "config"> | undefined): string {
  if (!node) return "";
  const suffix = node.id.slice(0, 5);
  switch (node.type) {
    case "from":
      return (node.config as FromConfig).tableName || `${t("nodes.defaultNames.from")}_${suffix}`;
    case "group":
      return `${t("nodes.defaultNames.group")}_${suffix}`;
    case "join":
      return `${t("nodes.defaultNames.join")}_${suffix}`;
    case "chart":
      return `${t("nodes.defaultNames.chart")}_${suffix}`;
    case "table":
      return `${t("nodes.defaultNames.table")}_${suffix}`;
    case "distinct":
      return `${t("nodes.defaultNames.distinct")}_${suffix}`;
    case "controls": {
      const filterCount = (node.config as ControlsConfig).controls?.length ?? 0;
      return `${t(filterCount > 0 ? "nodes.defaultNames.controlsMany" : "nodes.defaultNames.controls")}_${suffix}`;
    }
    case "sql":
      return `${t("nodes.defaultNames.sql")}_${suffix}`;
    case "javascript":
      return `${t("nodes.defaultNames.javascript")}_${suffix}`;
    default:
      return `${node.type}_${suffix}`;
  }
}
