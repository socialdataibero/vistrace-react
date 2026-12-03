"use client";

import { formatCount } from "@/lib/formatCount";
import { useState } from "react";
import { DAGNode } from "@/engine/types";
import { SQLConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";
import SqlInputSummary from "./shared/SqlInputSummary";
import { modifierKey } from "@/lib/shortcutCatalog";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function SQLNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as SQLConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const savedQuery = config.query ?? "SELECT * FROM input";
  const [draft, setDraft] = useState<string | null>(null);
  const query = draft ?? savedQuery;

  // A saved draft now follows the config again, including on undo and redo.
  if (draft === savedQuery) setDraft(null);

  const running = node.status === "running";
  // The preview belongs to the saved query; a typed draft has not run yet.
  const draftChanged = query !== savedQuery;

  const handleRun = () => {
    if (running && !draftChanged) return;
    updateNodeConfig(node.id, { query } as Partial<SQLConfig>);
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      {/* SQL Editor */}
      <div className="flex-shrink-0">
        <SqlInputSummary node={node} />
        <label className="mt-1 block text-[10px] font-medium text-gray-500 uppercase">Consulta SQL</label>
        <textarea
          value={query}
          onChange={(e) => setDraft(e.target.value === savedQuery ? null : e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleRun();
            }
          }}
          placeholder="SELECT * FROM input"
          rows={4}
          className="mt-0.5 w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs font-mono outline-none focus:border-indigo-400 resize-y"
          spellCheck={false}
        />
      </div>

      {/* Run button */}
      <div className="flex flex-shrink-0 items-center gap-2">
        <button
          onClick={handleRun}
          disabled={running && !draftChanged}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {running && !draftChanged ? "Ejecutando…" : "▶ Ejecutar"}
        </button>
        <kbd className="text-[10px] text-gray-500">{modifierKey()}+Enter</kbd>
      </div>
      {draftChanged && (
        <p role="status" className="flex-shrink-0 border-l-4 border-[#A84A0A] bg-white px-2 py-1 text-[11px] text-[#A84A0A]">
          Consulta sin ejecutar. {node.result ? "La vista previa muestra el resultado de la consulta anterior." : "Pulsa Ejecutar para ver el resultado."}
        </p>
      )}

      {/* Results preview */}
      {node.result && (
        <div className={`flex min-h-0 flex-col ${expandTablePreview ? "flex-1" : ""} ${draftChanged ? "opacity-60" : ""}`}>
        <TablePreview
          result={node.result}
          maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
          fillAvailableHeight={expandTablePreview}
        />
        </div>
      )}

      {node.result && (
        <div className="flex-shrink-0 text-[10px] text-gray-500 text-center">
          {formatCount(node.result.totalRows, "fila", "filas")}
        </div>
      )}
    </div>
  );
}
