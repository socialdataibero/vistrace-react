"use client";

import { LuTableProperties } from "react-icons/lu";
import { DAGNode } from "@/engine/types";
import { TableDisplayConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";
import { nextSortDirection } from "@/lib/tableSort";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function TableNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as TableDisplayConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const hasInput = useDagStore((state) => state.edges.some((edge) => edge.toNodeId === node.id));
  const upstreamStatus = useDagStore((state) => {
    const upstreamId = state.edges.find((edge) => edge.toNodeId === node.id)?.fromNodeId;
    return upstreamId ? state.nodes[upstreamId]?.status : undefined;
  });

  const handleSort = (column: string, direction?: "asc" | "desc") => {
    const newDir = direction ?? nextSortDirection(config.sortColumn, config.sortDirection, column);
    updateNodeConfig(node.id, {
      sortColumn: column,
      sortDirection: newDir,
    } as Partial<TableDisplayConfig>, { keepResultWhileRunning: true });
  };

  if (!node.result) {
    return (
      <div role="status" className="flex flex-col items-center gap-2 py-4 text-xs text-[#5A6164]">
        <LuTableProperties className="h-7 w-7" />
        {node.status === "running" || upstreamStatus === "running"
          ? "Cargando resultados…"
          : hasInput
            ? "Aún no hay resultados. Revisa el nodo conectado."
            : "Conecta una entrada para ver los datos."}
      </div>
    );
  }

  return (
    <div className={`flex min-h-0 flex-col no-drag ${expandTablePreview ? "h-full" : ""}`} aria-busy={node.status === "running"}>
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
