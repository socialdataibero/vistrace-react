"use client";

import React from "react";
import { LuCopyMinus, LuPlay } from "react-icons/lu";
import { t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { DistinctConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";
import NodeIntroHeader from "./shared/NodeIntroHeader";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function DistinctNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as DistinctConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const executeDirty = useDagStore((s) => s.executeDirty);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((s) => upstreamIds[0] ? s.nodes[upstreamIds[0]] : undefined);
  const availableColumns = upstreamNode?.result?.columns || [];

  const handleColumnToggle = (col: string, checked: boolean) => {
    const newCols = checked
      ? [...(config.columns || []), col]
      : (config.columns || []).filter((c) => c !== col);
    updateNodeConfig(node.id, { columns: newCols } as Partial<DistinctConfig>);
  };

  if (availableColumns.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-xs text-ink-muted">
        <LuCopyMinus className="h-7 w-7" />
        {t("nodes.empty.connectInput")}
      </div>
    );
  }

  return (
    <div className={`flex min-h-0 flex-col gap-3 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <NodeIntroHeader nodeType="distinct" title={t("nodes.distinct.title")} description={t("nodes.distinct.description")}>
        <div role="group" aria-label={t("nodes.distinct.columnsGroup")} className="mt-2 flex flex-wrap gap-1">
          {availableColumns.map((col) => (
            <label key={col.name} className="flex items-center gap-1 rounded bg-white px-2 py-1 text-xs cursor-pointer border border-slate-200 hover:bg-slate-100">
              <input
                type="checkbox"
                checked={(config.columns || []).includes(col.name)}
                onChange={(e) => handleColumnToggle(col.name, e.target.checked)}
                className="accent-accent-strong"
              />
              {col.name}
            </label>
          ))}
        </div>
      </NodeIntroHeader>

      <button
        type="button"
        onClick={() => void executeDirty(node.id)}
        className="inline-flex w-full flex-shrink-0 items-center justify-center gap-1 rounded-md bg-accent-strong px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-strong-hover"
      >
        <LuPlay className="h-3 w-3" />
        {t("nodes.distinct.run")}
      </button>

      {node.result && (
        <TablePreview
          result={node.result}
          maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
          fillAvailableHeight={expandTablePreview}
        />
      )}
    </div>
  );
}
