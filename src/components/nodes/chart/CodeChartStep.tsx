"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { FiAlertTriangle, FiChevronsLeft, FiChevronsRight } from "react-icons/fi";
import { LuChartColumnBig, LuPlay } from "react-icons/lu";
import { DAGNode } from "@/engine/types";
import { ChartConfig, ColumnInfo } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { t } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import Tooltip from "@/components/ui/Tooltip";
import { describePlotWarnings } from "@/lib/chartWarnings";
import { isNumericType } from "./chartUtils";
import { chartTheme } from "./chartTheme";
import { clearChartRunMarker, type CodeChartState } from "./sandbox/CodeChartSurface";
import CodeChartView, { PresentationEmptyState } from "./CodeChartView";
import { useRunShortcutLabel } from "../shared/useRunShortcutLabel";

// «Crear gráfica desde código»: a chart node with `variant: "code"` (src/lib/nodeKinds.ts). The code is on the left,
// the chart on the right; the chart follows the code while the person writes. The code runs only in the sandbox.

interface Props {
  node: DAGNode;
  presentationMode?: boolean;
}

/** Pause after the last keystroke before the draft is saved and drawn. */
export const CODE_STEP_LIVE_DELAY_MS = 700;

/** Starter code: a Plot.plot expression naming the step's columns (written with JSON.stringify, never raw). */
export function buildCodeStepStarter(columns: ColumnInfo[]): string {
  const categoryColumn = columns[0]?.name ?? "categoria";
  const valueColumn = columns.find((c) => isNumericType(c.type))?.name ?? columns[1]?.name ?? "valor";
  const reducer = /price|cost|rate|ratio|score|avg|mean/i.test(valueColumn) ? "mean" : "sum";
  return [
    `// ${t("charts.codeStep.starterLine1")}`,
    `// ${t("charts.codeStep.starterLine2")}`,
    "Plot.plot({",
    "  width,",
    "  height,",
    "  marks: [",
    "    Plot.barY(",
    "      datos,",
    `      Plot.groupX({ y: ${JSON.stringify(reducer)} }, {`,
    `        x: ${JSON.stringify(categoryColumn)},`,
    `        y: ${JSON.stringify(valueColumn)},`,
    `        fill: ${JSON.stringify(chartTheme.colors.base)}`,
    "      })",
    "    ),",
    `    Plot.ruleY([0], { stroke: ${JSON.stringify(chartTheme.colors.zeroLine)} })`,
    "  ]",
    "})",
  ].join("\n");
}

const NO_WARNINGS: string[] = [];

/** The chart cannot draw again by itself in these states: the next saved change asks for a clean sandbox. */
function isStopped(state: CodeChartState) {
  return state.phase === "paused" || (state.phase === "error" && (state.error.kind === "timeout" || state.error.kind === "environment"));
}

export default function CodeChartStep({ node, presentationMode = false }: Props) {
  const config = node.config as ChartConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((s) => upstreamIds[0] ? s.nodes[upstreamIds[0]] : undefined);
  const columns = useMemo(() => upstreamNode?.result?.columns ?? [], [upstreamNode?.result?.columns]);
  const data = useMemo(() => upstreamNode?.result?.rows ?? [], [upstreamNode?.result?.rows]);
  const upstreamTotalRows = upstreamNode?.result?.totalRows;

  const savedCode = typeof config.customCode === "string" ? config.customCode : undefined;
  const starter = useMemo(() => buildCodeStepStarter(columns), [columns]);
  const effectiveCode = savedCode ?? starter;

  const [draft, setDraft] = useState(effectiveCode);
  const [runToken, setRunToken] = useState(0);
  const [codeState, setCodeState] = useState<CodeChartState>({ phase: "loading", hasDrawing: false });
  const [drawnWarnings, setDrawnWarnings] = useState<string[]>(NO_WARNINGS);
  const [isEditorCollapsed, setIsEditorCollapsed] = useState(false);
  const runShortcut = useRunShortcutLabel();

  // Latest values for the timer, the blur and the unmount (they run outside of a render).
  const draftRef = useRef(draft);
  const savedRef = useRef(savedCode);
  const stateRef = useRef(codeState);
  const timerRef = useRef<number | null>(null);
  /** The last code this component wrote: the store echoing it back must not replace the draft. */
  const lastWrittenRef = useRef<string | undefined>(undefined);
  const writeRef = useRef<(code: string) => boolean>(() => false);
  useEffect(() => {
    savedRef.current = savedCode;
  }, [savedCode]);

  /** One write; `variant` is never touched. Returns whether something was written. */
  const writeCode = (code: string) => {
    if (presentationMode || code === savedRef.current) return false;
    lastWrittenRef.current = code;
    savedRef.current = code;
    updateNodeConfig(node.id, { customCode: code, customEnabled: true } as Partial<ChartConfig>);
    return true;
  };
  useEffect(() => {
    writeRef.current = writeCode;
  });

  const cancelTimer = () => {
    if (timerRef.current === null) return false;
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
    return true;
  };

  const restart = () => {
    clearChartRunMarker(node.id);
    setRunToken((token) => token + 1);
  };

  // The draft follows the store when the saved code changes from outside (undo, redo, the assistant). Without saved
  // code it follows the starter while it is untouched.
  const lastStarterRef = useRef(starter);
  const lastSavedRef = useRef(savedCode);
  useEffect(() => {
    const previousStarter = lastStarterRef.current;
    lastStarterRef.current = starter;
    const savedChanged = lastSavedRef.current !== savedCode;
    lastSavedRef.current = savedCode;
    if (savedChanged) {
      if (savedCode !== undefined && savedCode === lastWrittenRef.current) return;
      // From here on our last write is history: undo or redo may land on it again and must reach the draft.
      lastWrittenRef.current = undefined;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      draftRef.current = savedCode ?? starter;
    } else if (savedCode === undefined && draftRef.current === previousStarter) {
      draftRef.current = starter;
    } else {
      return;
    }
    setDraft(draftRef.current);
  }, [savedCode, starter]);

  // Unmounting with a pending timer saves the draft at once.
  useEffect(() => () => {
    if (timerRef.current === null) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
    writeRef.current(draftRef.current);
  }, []);

  const handleState = (state: CodeChartState) => {
    stateRef.current = state;
    setCodeState(state);
    // The warnings of the drawing on screen stay while the next one is computed over it (no jump in the layout).
    if (state.phase === "drawn") setDrawnWarnings(state.warnings);
    else if (!(state.phase === "loading" && state.hasDrawing)) setDrawnWarnings(NO_WARNINGS);
  };

  const handleChange = (value: string) => {
    draftRef.current = value;
    setDraft(value);
    cancelTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (writeCode(draftRef.current) && isStopped(stateRef.current)) restart();
    }, CODE_STEP_LIVE_DELAY_MS);
  };

  const run = () => {
    cancelTimer();
    writeCode(draftRef.current);
    restart();
  };

  const handleBlur = () => {
    if (cancelTimer()) writeCode(draftRef.current);
  };

  const chartDescription = config.title ? t("charts.chart.descriptionCustomTitled", { title: config.title }) : t("charts.chart.descriptionCustom");
  const totalRows = upstreamTotalRows ?? data.length;
  const emptyMessage = savedCode !== undefined
    ? (savedCode.trim() ? null : t("charts.codeStep.empty"))
    : (data.length === 0 ? t("charts.codeStep.connectOrWrite") : null);

  const codeChartView = (surfaceClassName: string, variant: "editor" | "presentation") => (
    <CodeChartView
      nodeId={node.id}
      code={effectiveCode}
      rows={data}
      columns={columns}
      totalRows={totalRows}
      title={chartDescription}
      surfaceClassName={surfaceClassName}
      variant={variant}
      runToken={runToken}
      onRerun={restart}
      onState={handleState}
      keepDrawingOnSyntaxError={variant === "editor" && !isEditorCollapsed}
    />
  );

  if (presentationMode) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div className="flex-1 min-h-[220px] min-w-0">
          {emptyMessage !== null
            ? <PresentationEmptyState title={t("charts.states.presentationNotConfigured")} description={t("charts.states.presentationNotConfiguredDescription")} />
            : codeChartView("block h-full min-h-[220px] w-full rounded-xl border border-slate-100 bg-white shadow-sm", "presentation")}
        </div>
      </div>
    );
  }

  const editorId = `vt-chart-code-step-${node.id}`;
  const helpId = `${editorId}-help`;
  const panelId = `${editorId}-panel`;
  const labelClass = "text-[10px] font-medium uppercase text-ink-muted";
  const inputTruncated = typeof upstreamTotalRows === "number" && upstreamTotalRows > data.length;
  // Without a chart mounted (blank saved code) the last state is stale.
  const syntaxNote = emptyMessage === null && codeState.phase === "error" && codeState.error.kind === "syntax" && codeState.hasDrawing ? codeState.error : null;
  const warnings = emptyMessage === null ? describePlotWarnings(drawnWarnings) : [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-0 overflow-hidden no-drag" style={{ minWidth: 0 }}>
      <div className="flex flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Code */}
        <div className={`flex min-h-0 flex-shrink-0 flex-col overflow-hidden transition-[width,opacity,margin] duration-200 ease-out ${isEditorCollapsed ? "w-9 border-r border-gray-100 pr-0" : "w-[44%] min-w-64 max-w-[30rem] border-r border-gray-100 pr-2"}`}>
          <div className="border-b border-gray-100 px-2 pb-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              {!isEditorCollapsed && <label htmlFor={editorId} className={labelClass}>{t("charts.codeStep.editorLabel")}</label>}
              <Tooltip label={isEditorCollapsed ? t("charts.codeStep.showCode") : t("charts.codeStep.hideCode")}>
                <button type="button" aria-expanded={!isEditorCollapsed} aria-controls={isEditorCollapsed ? undefined : panelId} onClick={() => setIsEditorCollapsed((c) => !c)} className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border-strong text-ink-muted transition-colors hover:bg-gray-50 hover:text-ink">
                  {isEditorCollapsed ? <FiChevronsRight className="h-3.5 w-3.5" aria-hidden="true" /> : <FiChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </Tooltip>
            </div>
          </div>

          {!isEditorCollapsed && (
            <div id={panelId} className="subtle-scrollbar flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1 pt-2">
              <textarea
                id={editorId}
                value={draft}
                onChange={(e) => handleChange(e.target.value)}
                onBlur={handleBlur}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    run();
                  }
                }}
                aria-describedby={helpId}
                spellCheck={false}
                wrap="off"
                className="min-h-32 w-full flex-1 resize-none overflow-auto whitespace-pre rounded-md border border-border-strong bg-white px-2 py-1.5 font-mono text-[11px] leading-5 text-ink-secondary"
              />
              <p id={helpId} className="flex-shrink-0 text-[10px] leading-snug text-ink-muted">{t("charts.codeStep.help")}</p>
              {inputTruncated && (
                <p className="flex-shrink-0 text-[10px] text-warning-ink">
                  {t("charts.codeStep.truncatedInput", { shown: formatInteger(data.length), total: formatInteger(upstreamTotalRows) })}
                </p>
              )}
              {columns.length > 0 && (
                <details className="flex-shrink-0 text-[10px] text-ink-muted">
                  <summary className="cursor-pointer">{t("charts.codeStep.columns", { count: columns.length })}</summary>
                  <ul className="mt-0.5 max-h-28 space-y-0.5 overflow-y-auto font-mono">
                    {columns.map((column, index) => <li key={`${index}-${column.name}`}>{column.name} · {column.type}</li>)}
                  </ul>
                </details>
              )}
              <div className="flex flex-shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={run}
                  className="inline-flex items-center gap-1 rounded-md bg-accent-strong px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-strong-hover disabled:opacity-50"
                >
                  <LuPlay className="h-3 w-3" aria-hidden="true" />{t("charts.code.run")}
                </button>
                <span className="text-[10px] text-ink-muted">{runShortcut}</span>
              </div>
              {syntaxNote && (
                <div role="alert" className="flex-shrink-0 space-y-0.5 text-[11px] text-danger-ink">
                  <p className="font-semibold">{t("charts.errors.codeSyntax")}</p>
                  {syntaxNote.message && <p className="max-w-full whitespace-pre-wrap break-words font-mono">{syntaxNote.message}</p>}
                  {syntaxNote.line !== undefined && <p>{t("charts.errors.codeLine", { line: syntaxNote.line })}</p>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Chart */}
        <div className="flex-1 min-w-0 min-h-0">
          <div className="flex h-full min-h-0 flex-col gap-2">
            {warnings.length > 0 && (
              <div role="status" className="chart-warning flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900">
                <FiAlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-warning-ink" />
                <div className="min-w-0">
                  <p className="font-semibold">{t("charts.warnings.title")}</p>
                  <ul className="list-none space-y-1">
                    {warnings.map((warning) => (
                      <li key={`${warning.kind}:${warning.column ?? warning.details ?? ""}`}>
                        {warning.message}
                        {warning.details && (
                          <details className="mt-0.5">
                            <summary className="cursor-pointer">{t("charts.warnings.detailsLabel")}</summary>
                            <pre className="whitespace-pre-wrap break-words font-mono text-[10px]">{warning.details}</pre>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            <div className="flex-1 min-h-0">
              {emptyMessage !== null ? (
                <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border-strong bg-gray-50/60 px-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-ink-muted shadow-sm">
                    <LuChartColumnBig className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{emptyMessage}</span>
                  </div>
                </div>
              ) : (
                codeChartView("block h-full min-h-40 w-full rounded-lg border-0 bg-white", "editor")
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
