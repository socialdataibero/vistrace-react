"use client";

import React, { useId, useState } from "react";
import { LuPlay } from "react-icons/lu";
import { t, tp } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { SQLConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";
import { useRunShortcutLabel } from "./shared/useRunShortcutLabel";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function SQLNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as SQLConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const queryId = useId();
  const runShortcut = useRunShortcutLabel();
  const [query, setQuery] = useState(config.query || "SELECT * FROM input");

  const handleRun = () => {
    updateNodeConfig(node.id, { query } as Partial<SQLConfig>);
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      {/* SQL Editor */}
      <div className="flex-shrink-0">
        <label htmlFor={queryId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.sql.query")}</label>
        <textarea
          id={queryId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleRun();
            }
          }}
          placeholder="SELECT * FROM input"
          rows={4}
          className="mt-0.5 w-full rounded-md border border-border-strong px-2 py-1.5 text-xs font-mono placeholder:text-ink-subtle resize-y"
          spellCheck={false}
        />
      </div>

      {/* Run button */}
      <div className="flex flex-shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handleRun}
          disabled={node.status === "running"}
          className="inline-flex items-center gap-1 rounded-md bg-accent-strong px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-strong-hover disabled:opacity-50"
        >
          {node.status === "running" ? t("nodes.sql.running") : (<><LuPlay className="h-3 w-3" />{t("nodes.sql.run")}</>)}
        </button>
        <span className="text-[10px] text-ink-muted">{runShortcut}</span>
      </div>

      {/* Results preview */}
      {node.result && (
        <TablePreview
          result={node.result}
          maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
          fillAvailableHeight={expandTablePreview}
        />
      )}

      {node.result && (
        <div className="flex-shrink-0 text-center text-[10px] text-ink-muted">
          {tp("common.counts.rows", node.result.totalRows)}
        </div>
      )}
    </div>
  );
}
