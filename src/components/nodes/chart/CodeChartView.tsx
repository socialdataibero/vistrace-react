"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ColumnInfo } from "@/types/nodes";
import { t } from "@/i18n";
import type { PrepareRowsOptions } from "./sandbox/sandboxProtocol";
import CodeChartSurface, { type CodeChartError, type CodeChartState } from "./sandbox/CodeChartSurface";
import { useSyntaxErrorLine } from "./syntaxErrorLine";

// One view of a chart drawn by the sandbox, shared by the «Código» tab of «Crear gráfica» and by the step
// «Crear gráfica desde código». The parent owns `runToken`; the view reports every state through `onState`.

interface Props {
  nodeId: string;
  code: string;
  rows: Record<string, unknown>[];
  columns: ColumnInfo[];
  /** Ver PrepareRowsOptions: el paso del catálogo pide "canonical" solo para el código guardado en la forma larga de antes (temporalTextForSavedCode); el código limpio de hoy y el paso de código usan el valor por defecto. */
  temporalText?: PrepareRowsOptions["temporalText"];
  totalRows: number;
  /** Accessible name of the chart. */
  title: string;
  /** Classes of the iframe. */
  surfaceClassName: string;
  /** "editor" shows the engine's message and the line of an error; "presentation" shows only its title. */
  variant: "editor" | "presentation";
  runToken: number;
  /** Asks the parent for a clean sandbox («Intentar de nuevo», «Dibujar la gráfica»). */
  onRerun: () => void;
  onState?: (state: CodeChartState) => void;
  /** A syntax error leaves the previous drawing on screen and shows no block: the parent shows the error. */
  keepDrawingOnSyntaxError?: boolean;
}

/** `message` is the engine's own text (syntax and runtime errors only); the editor shows it, presentation does not. */
export type CodeChartFailure = { title: string; message?: string; line?: number; retry?: boolean };

/**
 * Spanish texts for an error reported by the sandbox. Syntax and runtime errors carry the engine's message (the
 * person writing the code needs it); the other kinds show only their title, never the sandbox's internal text.
 */
export function describeCodeChartError(error: CodeChartError): CodeChartFailure {
  const message = error.message || undefined;
  switch (error.kind) {
    case "syntax":
      return { title: t("charts.errors.codeSyntax"), message, line: error.line };
    case "runtime":
      return { title: t("charts.errors.codeRuntime"), message, line: error.line };
    case "no-element":
      return { title: t("charts.errors.customBadReturn") };
    case "retired-helper":
      return { title: t("charts.errors.codeRetiredHelper", { name: error.name ?? "" }) };
    case "environment":
      return { title: t("charts.errors.codeEnvironment"), retry: true };
    case "timeout":
      return { title: t("charts.errors.codeTimeout"), retry: true };
    case "data":
      return { title: t("charts.errors.codeData") };
  }
}

/** True when the sandbox shows a drawing that should stay visible in this state. */
export function isDrawingVisible(state: CodeChartState, keepDrawingOnSyntaxError = false): boolean {
  if (state.phase === "drawn") return true;
  if (state.phase === "loading") return state.hasDrawing;
  if (state.phase === "error") return keepDrawingOnSyntaxError && state.error.kind === "syntax" && state.hasDrawing;
  return false;
}

/** The empty state of a chart in presentation mode (same look as the catalog step's). */
export function PresentationEmptyState({ title, description, tone = "neutral", action }: { title: string; description: string; tone?: "neutral" | "error"; action?: React.ReactNode }) {
  return (
    <div className={`flex h-full min-h-[220px] items-center justify-center rounded-2xl px-6 text-center ${tone === "error" ? "border border-red-100 bg-red-50/80" : "border border-slate-100 bg-slate-50/70"}`}>
      <div className="max-w-xs space-y-2">
        <div className={`text-sm font-semibold ${tone === "error" ? "text-danger-ink" : "text-ink-secondary"}`}>{title}</div>
        <div className={`text-xs leading-relaxed ${tone === "error" ? "text-danger-ink" : "text-ink-muted"}`}>{description}</div>
        {action}
      </div>
    </div>
  );
}

export default function CodeChartView({
  nodeId,
  code,
  rows,
  columns,
  temporalText,
  totalRows,
  title,
  surfaceClassName,
  variant,
  runToken,
  onRerun,
  onState,
  keepDrawingOnSyntaxError = false,
}: Props) {
  const [state, setState] = useState<CodeChartState>({ phase: "loading", hasDrawing: false });
  const onStateRef = useRef(onState);
  useEffect(() => {
    onStateRef.current = onState;
  });
  const handleState = (next: CodeChartState) => {
    setState(next);
    onStateRef.current?.(next);
  };

  const visible = isDrawingVisible(state, keepDrawingOnSyntaxError);
  const failure = state.phase === "error" && !visible ? describeCodeChartError(state.error) : null;
  // A syntax error from the frame has no line: the editor shows the one the page finds near it in the text.
  const nearSyntaxLine = useSyntaxErrorLine(
    variant === "editor" && failure !== null && state.phase === "error" && state.error.kind === "syntax" && failure.line === undefined,
    code,
  );
  const secondaryButtonClass = "rounded-md border border-border-strong bg-white px-3 py-1 text-[11px] font-medium text-ink hover:bg-gray-50";
  const retryButton = failure?.retry ? (
    <button type="button" onClick={onRerun} className={secondaryButtonClass}>{t("charts.code.retry")}</button>
  ) : null;

  return (
    <div className="relative h-full min-h-40">
      <CodeChartSurface
        nodeId={nodeId}
        code={code}
        rows={rows}
        columns={columns}
        temporalText={temporalText}
        totalRows={totalRows}
        title={title}
        className={`${surfaceClassName} ${visible ? "" : "invisible"}`}
        runToken={runToken}
        onState={handleState}
      />
      {state.phase === "loading" && !state.hasDrawing && (
        <div aria-busy="true" className="absolute inset-0 flex items-center justify-center text-[11px] text-ink-muted">{t("charts.chart.drawing")}</div>
      )}
      {state.phase === "restarting" && (
        <div aria-busy="true" className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] text-ink-muted">{t("charts.code.restarting")}</div>
      )}
      {state.phase === "paused" && (
        <div className="absolute inset-0">
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-gray-50/60 px-4 py-3 text-center text-xs text-ink-secondary">
            <p>{t("charts.code.paused")}</p>
            <button type="button" onClick={onRerun} className={secondaryButtonClass}>{t("charts.code.drawAgain")}</button>
          </div>
        </div>
      )}
      {failure && (
        <div className="absolute inset-0 overflow-auto">
          {variant === "presentation" ? (
            <PresentationEmptyState title={t("charts.states.presentationUnavailable")} description={failure.title} tone="error" action={retryButton} />
          ) : (
            <div role="alert" className="flex min-h-40 flex-col items-start justify-center gap-1 rounded-lg border border-dashed border-red-200 bg-red-50 px-4 py-3 text-xs text-danger-ink">
              <p className="font-semibold">{failure.title}</p>
              {/* The engine's message, as React text: whoever writes the code needs it. */}
              {failure.message && <p className="max-w-full whitespace-pre-wrap break-words font-mono text-[11px]">{failure.message}</p>}
              {failure.line !== undefined && <p>{t("charts.errors.codeLine", { line: failure.line })}</p>}
              {failure.line === undefined && nearSyntaxLine !== undefined && <p>{t("charts.errors.codeNearLine", { line: nearSyntaxLine })}</p>}
              {retryButton}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
