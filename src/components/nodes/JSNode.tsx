"use client";

import React, { useId, useMemo, useState } from "react";
import { LuPlay } from "react-icons/lu";
import { t } from "@/i18n";
import { humanizeError } from "@/lib/errorMessages";
import { DAGNode } from "@/engine/types";
import { JavaScriptConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { useRunShortcutLabel } from "./shared/useRunShortcutLabel";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function JSNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as JavaScriptConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const codeId = useId();
  const runShortcut = useRunShortcutLabel();
  const [code, setCode] = useState(config.code || "// input is available\nreturn input;");
  const maxPreviewChars = expandTablePreview ? 2000 : 500;
  const output = useMemo(() => {
    if (node.result) {
      const serialized = JSON.stringify(node.result.rows, null, 2);
      return serialized.length > maxPreviewChars
        ? `${serialized.slice(0, maxPreviewChars)}\n...`
        : serialized;
    }

    if (node.error) {
      return t("nodes.javascript.errorSummary", { title: humanizeError(node.error, { nodeType: "javascript" }).title });
    }

    return "";
  }, [maxPreviewChars, node.error, node.result]);

  const handleRun = () => {
    updateNodeConfig(node.id, { code } as Partial<JavaScriptConfig>);
  };

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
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

      <div className="flex flex-shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handleRun}
          className="inline-flex items-center gap-1 rounded-md bg-orange-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-800"
        >
          <LuPlay className="h-3 w-3" />
          {t("nodes.javascript.run")}
        </button>
        <span className="text-[10px] text-ink-muted">{runShortcut}</span>
      </div>

      {output && (
        <pre className={`subtle-scrollbar rounded-md p-2 text-xs font-mono text-ink-secondary overflow-auto whitespace-pre-wrap ${
          expandTablePreview ? "min-h-0 flex-1" : "max-h-[150px]"
        } ${node.error ? "border border-red-200 bg-red-50 text-danger-ink" : "bg-slate-50"}`}>
          {output}
        </pre>
      )}
    </div>
  );
}
