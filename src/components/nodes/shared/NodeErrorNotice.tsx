"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { humanizeError, joinSentences, type ErrorContext } from "@/lib/errorMessages";

interface Props {
  /** Raw error text stored on the step (the engine keeps emitting English). */
  error: string;
  context?: ErrorContext;
  /**
   * True when the error appeared (or changed) while the step was already on screen: only then is it
   * announced. A step that mounts already in error (page switch, load) is static content, not an event.
   */
  announce?: boolean;
}

/**
 * Plain-Spanish explanation of a failed step: what happened, how to fix it, and the technical text
 * collapsed under "Detalles técnicos". Key it by the error so it is announced again when it changes.
 */
export default function NodeErrorNotice({ error, context, announce = false }: Props) {
  const human = useMemo(() => humanizeError(error, context), [error, context]);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [liveText, setLiveText] = useState("");

  // The live region is filled after mount so assistive tech reads it; only title and hint are announced.
  useEffect(() => {
    if (!announce) return;
    setLiveText(joinSentences(human.title, human.hint));
  }, [announce, human.title, human.hint]);

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  const handleCopy = async () => {
    let next: "done" | "failed" = "done";
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(human.raw);
    } catch {
      next = "failed";
    }
    setCopied(next);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopied("idle"), 2000);
  };

  return (
    <div
      role="group"
      aria-label={t("nodes.errorNotice.groupLabel")}
      className="no-drag select-text border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-ink"
    >
      {announce && (
        <div role="alert" className="sr-only">
          {liveText}
        </div>
      )}
      <p className="font-semibold text-danger-ink">{human.title}</p>
      {human.detail && <p className="mt-0.5 text-ink-secondary">{human.detail}</p>}
      {human.hint && (
        <p className="mt-0.5 text-ink-secondary">
          <span className="font-medium text-ink">{t("common.errorDetails.howToFix")} </span>
          {human.hint}
        </p>
      )}
      <details className="mt-1.5">
        <summary className="cursor-pointer text-[11px] font-medium text-danger-ink underline-offset-2 hover:underline">
          {t("common.errorDetails.technicalDetails")}
        </summary>
        <pre
          onWheelCapture={(e) => e.stopPropagation()}
          className="subtle-scrollbar mt-1 max-h-32 select-text overflow-auto whitespace-pre-wrap break-words rounded border border-red-100 bg-white p-2 font-mono text-[10px] text-ink-secondary"
        >
          {human.technical}
        </pre>
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="rounded border border-border-strong bg-white px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-slate-50"
          >
            {t("common.errorDetails.copyDetails")}
          </button>
          <span role="status" className="text-[11px] text-ink-muted">
            {copied === "done" ? t("common.actions.copied") : copied === "failed" ? t("nodes.errorNotice.copyFailed") : ""}
          </span>
        </div>
      </details>
    </div>
  );
}
