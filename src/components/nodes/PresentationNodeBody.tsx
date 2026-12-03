"use client";

import { DAGNode } from "@/engine/types";
import { useDagStore } from "@/stores/dagStore";
import { ControlsConfig, DistinctConfig, FromConfig, GroupConfig } from "@/types/nodes";
import TablePreview from "./shared/TablePreview";

interface Props {
  node: DAGNode;
}

function getPresentationSummary(node: DAGNode): string | null {
  switch (node.type) {
    case "from": {
      const tableName = (node.config as FromConfig).tableName?.trim();
      return tableName ? `Fuente · ${tableName}` : "Vista previa de la fuente";
    }
    case "group": {
      const config = node.config as GroupConfig;
      const groups = config.groupByColumns ?? [];
      const metrics = (config.aggregations ?? [])
        .filter((aggregation) => aggregation.function && aggregation.column)
        .map((aggregation) => `${aggregation.function}(${aggregation.column})`);

      if (groups.length === 0 && metrics.length === 0) {
        return "Resultado agrupado";
      }

      const parts: string[] = [];
      if (groups.length > 0) {
        parts.push(`Por ${groups.join(", ")}`);
      }
      if (metrics.length > 0) {
        parts.push(metrics.join(" · "));
      }
      return parts.join(" • ");
    }
    case "controls": {
      const activeControls = (node.config as ControlsConfig).controls?.length ?? 0;
      return activeControls > 0 ? `${activeControls} ${activeControls === 1 ? "filtro interactivo" : "filtros interactivos"}` : "Resultado filtrado";
    }
    case "distinct": {
      const columns = (node.config as DistinctConfig).columns ?? [];
      return columns.length > 0 ? `Valores únicos por ${columns.join(", ")}` : "Filas únicas";
    }
    case "table":
      return "Vista previa de la tabla";
    case "join":
      return "Resultado de la unión";
    case "sql":
      return "Resultado de la consulta";
    case "javascript":
      return "Resultado del script";
    default:
      return null;
  }
}

export default function PresentationNodeBody({ node }: Props) {
  const upstreamIds = useDagStore((state) => state.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((state) => (upstreamIds[0] ? state.nodes[upstreamIds[0]] : undefined));
  const previewResult = node.result ?? upstreamNode?.result ?? null;
  const summary = getPresentationSummary(node);

  if (!previewResult) {
    return (
      <div className="flex h-full min-h-[180px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        Todavía no hay un resultado para mostrar.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {summary && (
        <div className="px-1 text-[11px] font-medium text-slate-500">
          {summary}
        </div>
      )}
      <div className="min-h-0 rounded-xl border border-slate-100 bg-white/95 shadow-sm">
        <TablePreview result={previewResult} maxRows={20} readOnly presentation />
      </div>
    </div>
  );
}
