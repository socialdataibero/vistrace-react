/**
 * Kinds of step that share a NodeType but have their own name in the interface.
 *
 * «Crear gráfica desde código» is a `chart` node whose config carries `variant: "code"`: a new NodeType
 * would need the engine, the stores and the layout tables. The engine, persistence, sizes, copy and links
 * treat it as any chart; only the palette, the step header and the chart component tell it apart.
 */
import type { IconType } from "react-icons";
import { t } from "@/i18n";
import { CODE_CHART_ICON, getNodeTypeIcon } from "@/lib/iconography";
import { getNodeTypeLabel } from "@/lib/utils";
import type { ChartConfig } from "@/types/nodes";

export const CODE_CHART_VARIANT = "code";

/** Initial config of a «Crear gráfica desde código» step. */
export const CODE_CHART_CONFIG: Partial<ChartConfig> & { variant: typeof CODE_CHART_VARIANT } = {
  variant: CODE_CHART_VARIANT,
  customEnabled: true,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True for a config object with `variant: "code"`. */
export function isCodeChartConfig(config: unknown): boolean {
  return isPlainObject(config) && config.variant === CODE_CHART_VARIANT;
}

/** True for a chart node whose config is a code chart config. */
export function isCodeChartNode(node: { type: string; config?: unknown } | null | undefined): boolean {
  return node?.type === "chart" && isCodeChartConfig(node.config);
}

/** Spanish name of the step kind: the variant's name when it has one, else the type's. */
export function getNodeKindLabel(type: string, config?: unknown): string {
  if (isCodeChartNode({ type, config })) return t("nodeTypes.variants.chartCode.label");
  return getNodeTypeLabel(type);
}

/** Icon of the step kind: the variant's icon when it has one, else the type's. */
export function getNodeKindIcon(type: string, config?: unknown): IconType {
  if (isCodeChartNode({ type, config })) return CODE_CHART_ICON;
  return getNodeTypeIcon(type);
}
