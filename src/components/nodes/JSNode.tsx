"use client";

import { userErrorMessage } from "@/lib/userErrorMessage";
import { useId, useMemo, useState } from "react";
import { DAGNode } from "@/engine/types";
import { JavaScriptConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { MAX_QUERY_ROWS } from "@/lib/nodeRowLimits";
import RowLimitNotice from "./shared/RowLimitNotice";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function JSNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as JavaScriptConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const upstreamId = useDagStore((s) => s.getUpstreamNodeIds(node.id)[0]);
  const input = useDagStore((s) => s.nodes[upstreamId]?.result);
  const editorId = useId();
  const isRunning = node.status === "running";
  const [code, setCode] = useState(config.code || "// input is available\nreturn input;");
  const maxPreviewChars = expandTablePreview ? 2000 : 500;
  const output = useMemo(() => {
    if (node.result) {
      const serialized = JSON.stringify(node.result.rows.slice(0, maxPreviewChars), null, 2);
      return serialized.length > maxPreviewChars
        ? `${serialized.slice(0, maxPreviewChars)}\n...`
        : serialized;
    }

    if (node.error) {
      return userErrorMessage(node.error);
    }

    return "";
  }, [maxPreviewChars, node.error, node.result]);

  const handleRun = () => {
    // Pressing Run is the user accepting the code, including code that came from someone else.
    updateNodeConfig(node.id, { code, untrusted: false } as Partial<JavaScriptConfig>);
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <div className="flex-shrink-0">
        <label htmlFor={editorId} className="text-[10px] font-medium text-gray-500 uppercase">JavaScript (Experimental)</label>
        <textarea
          id={editorId}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isRunning) {
              e.preventDefault();
              handleRun();
            }
          }}
          rows={5}
          className="mt-0.5 w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs font-mono outline-none focus:border-orange-400 resize-y"
          spellCheck={false}
        />
      </div>

      <div className="flex flex-shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handleRun}
          disabled={isRunning}
          aria-busy={isRunning}
          className="min-h-11 min-w-11 bg-[#F2D600] px-3 text-xs font-semibold text-[#191C1D] [clip-path:polygon(0_0,calc(100%-7px)_0,100%_7px,100%_100%,0_100%)] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#191C1D] disabled:bg-[#E3E5E1]"
        >
          {isRunning ? "Ejecutando…" : "Ejecutar"}
        </button>
        <span className="text-[10px] text-gray-500">⌘+Enter</span>
      </div>

      <RowLimitNotice shown={Math.min(input?.rows.length ?? 0, MAX_QUERY_ROWS)} total={input?.totalRows ?? 0} />

      {output && (
        <pre className={`subtle-scrollbar rounded-md p-2 text-xs font-mono text-gray-700 overflow-auto whitespace-pre-wrap ${
          expandTablePreview ? "min-h-0 flex-1" : "max-h-[150px]"
        } ${node.error ? "border border-red-200 bg-red-50 text-red-600" : "bg-gray-50"}`}>
          {output}
        </pre>
      )}
    </div>
  );
}
