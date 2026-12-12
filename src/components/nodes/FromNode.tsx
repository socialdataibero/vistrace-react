"use client";

import React, { useId } from "react";
import { tp, t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { FromConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { useDataStore } from "@/stores/dataStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function FromNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as FromConfig;
  const tables = useDataStore((s) => s.tables);
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);

  const selectId = useId();

  const handleTableChange = (tableName: string) => {
    updateNodeConfig(node.id, { tableName, filters: [] } as Partial<FromConfig>);
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      {/* Table selector */}
      <div className="flex-shrink-0">
        <label htmlFor={selectId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.from.sourceTable")}</label>
        <select
          id={selectId}
          value={config.tableName || ""}
          onChange={(e) => handleTableChange(e.target.value)}
          className="mt-0.5 w-full rounded-md border border-border-strong bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{t("nodes.from.selectTable")}</option>
          {tables.map((t) => (
            <option key={t.name} value={t.name}>{t.name}</option>
          ))}
        </select>
      </div>

      {/* Filters summary */}
      {config.filters && config.filters.length > 0 && (
        <div className="flex-shrink-0 rounded bg-tag-4-soft px-2 py-1 text-[10px] text-tag-4-ink">
          {tp("nodes.from.filtersApplied", config.filters.length)}
        </div>
      )}

      {/* Results preview */}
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
