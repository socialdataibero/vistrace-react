"use client";

import React, { useId, useState } from "react";
import { LuPlay } from "react-icons/lu";
import { t, tp } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import { DAGNode } from "@/engine/types";
import { JavaScriptConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";
import { useRunShortcutLabel } from "./shared/useRunShortcutLabel";

/** Starter code that src/lib/nodeConfig.ts and src/lib/aiGraph.ts still put in every new step. */
const LEGACY_STARTER_CODE = "// input is available\nreturn input;";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function JSNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as JavaScriptConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const codeId = useId();
  const runShortcut = useRunShortcutLabel();
  // New steps arrive with the untouched English starter from getDefaultNodeConfig / aiGraph;
  // treat it like "no code yet" and show the Spanish starter instead.
  const [code, setCode] = useState(
    config.code && config.code !== LEGACY_STARTER_CODE ? config.code : t("nodes.javascript.defaultCode"),
  );

  // The engine hands the code only the preview rows of the previous step.
  const upstreamId = useDagStore((s) => s.getUpstreamNodeIds(node.id)[0]);
  const upstreamShown = useDagStore((s) => (upstreamId ? s.nodes[upstreamId]?.result?.rows.length ?? 0 : 0));
  const upstreamTotal = useDagStore((s) => (upstreamId ? s.nodes[upstreamId]?.result?.totalRows ?? 0 : 0));
  const inputTruncated = upstreamTotal > upstreamShown;

  const handleRun = () => {
    updateNodeConfig(node.id, { code } as Partial<JavaScriptConfig>);
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      {/* Code editor */}
      <div className="flex-shrink-0">
        <label htmlFor={codeId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.javascript.code")}</label>
        <textarea
          id={codeId}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleRun();
            }
          }}
          rows={5}
          className="mt-0.5 w-full rounded-md border border-border-strong px-2 py-1.5 text-xs font-mono resize-y"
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
          {node.status === "running" ? t("nodes.javascript.running") : (<><LuPlay className="h-3 w-3" />{t("nodes.javascript.run")}</>)}
        </button>
        <span className="text-[10px] text-ink-muted">{runShortcut}</span>
      </div>

      {inputTruncated && (
        <p className="flex-shrink-0 text-[10px] text-warning-ink">
          {t("nodes.javascript.truncatedInput", { shown: formatInteger(upstreamShown), total: formatInteger(upstreamTotal) })}
        </p>
      )}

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
