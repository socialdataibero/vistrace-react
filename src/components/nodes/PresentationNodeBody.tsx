"use client";

import React from "react";
import { t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { useDagStore } from "@/stores/dagStore";
import { ControlsConfig, DistinctConfig, FromConfig, GroupConfig, QueryResult } from "@/types/nodes";
import TablePreview from "./shared/TablePreview";
import { describeActiveFilters } from "./controls/describeText";

interface Props {
  node: DAGNode;
}

function getPresentationSummary(node: DAGNode): string | null {
  switch (node.type) {
    case "from": {
      const tableName = (node.config as FromConfig).tableName?.trim();
      return tableName ? t("nodes.presentation.sourceNamed", { table: tableName }) : t("nodes.presentation.sourcePreview");
    }
    case "group": {
      const config = node.config as GroupConfig;
      const groups = config.groupByColumns ?? [];
      const metrics = (config.aggregations ?? [])
        .filter((aggregation) => aggregation.function && aggregation.column)
        .map((aggregation) => `${aggregation.function}(${aggregation.column})`);

      if (groups.length === 0 && metrics.length === 0) {
        return t("nodes.presentation.groupedResult");
      }

      const parts: string[] = [];
      if (groups.length > 0) {
        parts.push(t("nodes.presentation.groupedBy", { columns: groups.join(", ") }));
      }
      if (metrics.length > 0) {
        parts.push(metrics.join(" · "));
      }
      return parts.join(" • ");
    }
    case "controls":
      // Shown as the list of active filters instead (ActiveFiltersSummary).
      return null;
    case "distinct": {
      const columns = (node.config as DistinctConfig).columns ?? [];
      return columns.length > 0 ? t("nodes.presentation.uniqueBy", { columns: columns.join(", ") }) : t("nodes.presentation.uniqueRows");
    }
    case "table":
      return t("nodes.presentation.tablePreview");
    case "join":
      return t("nodes.presentation.joinedResult");
    case "sql":
      return t("nodes.presentation.queryResult");
    case "javascript":
      return t("nodes.presentation.scriptResult");
    default:
      return null;
  }
}

/** Read-only list of the active filters of a `controls` step: «Etiqueta: valor», or «Sin filtros activos». */
function ActiveFiltersSummary({ node, columns }: { node: DAGNode; columns: QueryResult["columns"] | undefined }) {
  const texts = describeActiveFilters((node.config as ControlsConfig).controls, columns);
  if (texts.length === 0) {
    return <p className="m-0 px-1 text-[11px] font-medium text-ink-muted">{t("nodes.controls.summary.none")}</p>;
  }
  return (
    <ul aria-label={t("nodes.controls.summary.label")} className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 px-1 py-0 text-[11px] font-medium text-ink-secondary">
      {texts.map((text, index) => (
        <li key={index}>{text}</li>
      ))}
    </ul>
  );
}

export default function PresentationNodeBody({ node }: Props) {
  const upstreamIds = useDagStore((state) => state.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((state) => (upstreamIds[0] ? state.nodes[upstreamIds[0]] : undefined));
  const previewResult = node.result ?? upstreamNode?.result ?? null;
  const summary = getPresentationSummary(node);
  const filters = node.type === "controls" ? <ActiveFiltersSummary node={node} columns={upstreamNode?.result?.columns} /> : null;

  if (!previewResult) {
    const empty = (
      <div className="flex h-full min-h-[180px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-ink-muted">
        {t("nodes.empty.noResult")}
      </div>
    );
    return filters ? (
      <div className="flex h-full min-h-0 flex-col gap-3">
        {filters}
        {empty}
      </div>
    ) : (
      empty
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {filters}
      {summary && (
        <div className="px-1 text-[11px] font-medium text-ink-muted">
          {summary}
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-100 bg-white/95 shadow-sm">
        <TablePreview result={previewResult} maxRows={20} readOnly presentation fillAvailableHeight />
      </div>
    </div>
  );
}
