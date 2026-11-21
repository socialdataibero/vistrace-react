/**
 * Optional extras of a chart step that travel inside the stored `ChartConfig`.
 *
 * `src/types/nodes.ts` is protected, so these fields are not part of `ChartConfig`: persistence copies configs as
 * they are, so they survive save, reload, versions, `.vistrace`, undo, copy/paste and sharing. The engine ignores
 * them. Same pattern as `src/lib/filterControls/types.ts`.
 *
 * Pure module: it imports nothing from the app except types.
 */
import type { ChartConfig } from "@/types/nodes";

/** «Automática» draws the legend Plot would draw; «Oculta» draws none. */
export type ChartLegendMode = "auto" | "hidden";

export interface ChartConfigExtras {
  /** Text under the title. Absent = none (or the one the code brings). */
  subtitle?: string;
  /** Absent = "auto". Only "hidden" is ever stored. */
  legend?: ChartLegendMode;
}

/** Reads the extras from a stored config, validating their shape. */
export function readChartExtras(config: unknown): { subtitle?: string; legend: ChartLegendMode } {
  const record = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
  const subtitle = typeof record.subtitle === "string" && record.subtitle.trim() ? record.subtitle : undefined;
  const legend: ChartLegendMode = record.legend === "hidden" ? "hidden" : "auto";
  return subtitle === undefined ? { legend } : { subtitle, legend };
}

/**
 * Typed bridge to `updateNodeConfig` (which takes `Partial<NodeConfig>`). Only the keys given are touched; a blank
 * subtitle and an automatic legend are written as `undefined`, which removes them.
 */
export function chartExtrasPatch(patch: ChartConfigExtras): Partial<ChartConfig> {
  const out: Record<string, unknown> = {};
  if ("subtitle" in patch) out.subtitle = patch.subtitle && patch.subtitle.trim() ? patch.subtitle : undefined;
  if ("legend" in patch) out.legend = patch.legend === "hidden" ? "hidden" : undefined;
  return out as Partial<ChartConfig>;
}
