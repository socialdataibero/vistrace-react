"use client";

import React from "react";
import { LuTableProperties } from "react-icons/lu";
import { t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { TableDisplayConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function TableNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as TableDisplayConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);

  const handleSort = (column: string, direction?: "asc" | "desc") => {
    const newDir =
      direction ??
      (config.sortColumn === column && config.sortDirection === "asc" ? "desc" : "asc");
    updateNodeConfig(node.id, {
      sortColumn: column,
      sortDirection: newDir,
    } as Partial<TableDisplayConfig>);
  };

  if (!node.result) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-xs text-ink-muted">
        <LuTableProperties className="h-7 w-7" />
        {t("nodes.table.connectInput")}
      </div>
    );
  }

  return (
    <div className={`flex min-h-0 flex-col no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <TablePreview
        result={node.result}
        maxRows={expandTablePreview ? 50 : INITIAL_TABLE_VISIBLE_ROWS}
        fillAvailableHeight={expandTablePreview}
        onSort={handleSort}
        sortColumn={config.sortColumn}
        sortDirection={config.sortDirection}
      />
    </div>
  );
}
