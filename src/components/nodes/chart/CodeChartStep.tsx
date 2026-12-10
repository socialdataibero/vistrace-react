"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { FiAlertTriangle } from "react-icons/fi";
import { LuChartColumnBig } from "react-icons/lu";
import { DAGNode } from "@/engine/types";
import { ChartConfig, ColumnInfo } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { t, tp } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import { describePlotWarnings } from "@/lib/chartWarnings";
import { isNumericType } from "./chartUtils";
import { inferChartConfigDefaults } from "@/lib/aiChartDefaults";
import { generateChartCode } from "./program/generate";
import { prepareRows } from "./sandbox/sandboxProtocol";
import { clearChartRunMarker, type CodeChartState } from "./sandbox/CodeChartSurface";
import { forgetCodeChartReport, onCodeChartRerunRequest, reportCodeChartState } from "./sandbox/codeChartReports";
import CodeChartView, { PresentationEmptyState } from "./CodeChartView";
import ChartCodeCard from "./ChartCodeCard";
import { buildStarterHeader, checkCodeHeader, checkCodeText, codeStepNoteKey, describeCodeStepNote, orderCodeStepNotes, visibleCodeHeaderNotes, type CodeStepNote } from "./codeHeader";
import CodeStructureHelp, { SHOW_CODE_STRUCTURE_HELP } from "./CodeStructureHelp";

// «Crear gráfica desde código»: a chart node with `variant: "code"` (src/lib/nodeKinds.ts). The code is on the left,
// the chart on the right; the chart follows the code while the person writes. The code runs only in the sandbox.

interface Props {
  node: DAGNode;
  presentationMode?: boolean;
}

/** Pause after the last keystroke before the draft is saved and drawn. */
export const CODE_STEP_LIVE_DELAY_MS = 700;

/**
 * Starter code: the clean code of a vertical bar chart over the step's columns and rows (the generator writes it).
 * Its margins, rotation and formats come from the rows; without rows it is the generic text.
 */
export function buildCodeStepStarter(columns: ColumnInfo[], rows: Record<string, unknown>[]): string {
  const inferred = inferChartConfigDefaults({ chartType: "bar", chartCatalogId: "vertical-bar" } as ChartConfig, columns);
  const xColumn = inferred.xColumn ?? columns[0]?.name ?? "categoria";
  const yColumn = inferred.yColumn
    ?? columns.find((c) => isNumericType(c.type) && c.name !== xColumn)?.name
    ?? columns.find((c) => c.name !== xColumn)?.name ?? "valor";
  const result = generateChartCode({
    config: { chartType: "bar", chartCatalogId: "vertical-bar", xColumn, yColumn } as ChartConfig,
    columns,
    settings: {},
    rows: { canonical: prepareRows(rows, columns, { temporalText: "canonical" }), lenient: prepareRows(rows, columns) },
    header: [t("charts.codeStep.starterLine1"), t("charts.codeStep.starterLine2")],
  });
  return result.kind === "code" ? result.code : "";
}

/**
 * The starter the step shows: the header of the code standard (docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md), built
 * from the columns of the previous step, above the unchanged text of `buildCodeStepStarter`. "" when that is "".
 */
export function buildCodeStepStarterWithHeader(columns: ColumnInfo[], rows: Record<string, unknown>[]): string {
  const body = buildCodeStepStarter(columns, rows);
  return body === "" ? "" : `${buildStarterHeader(columns)}\n${body}`;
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
  // Once anything is saved the starter is never shown, so it is not built (it prepares the rows twice).
  const needsStarter = savedCode === undefined;
  const starter = useMemo(() => (needsStarter ? buildCodeStepStarterWithHeader(columns, data) : ""), [needsStarter, columns, data]);
  const effectiveCode = savedCode ?? starter;
  // The code of the latest render: the surface may report from its effects before this component's effects run.
  const effectiveCodeRef = useRef(effectiveCode);
  // eslint-disable-next-line react-hooks/refs
  effectiveCodeRef.current = effectiveCode;

  const [draft, setDraft] = useState(effectiveCode);
  const [runToken, setRunToken] = useState(0);
  const [codeState, setCodeState] = useState<CodeChartState>({ phase: "loading", hasDrawing: false });
  const [drawnWarnings, setDrawnWarnings] = useState<string[]>(NO_WARNINGS);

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
  const restartRef = useRef(restart);
  useEffect(() => {
    restartRef.current = restart;
  });

  // The assistant may ask for a new drawing after changing the code; only a stopped chart needs it.
  useEffect(() => onCodeChartRerunRequest(node.id, () => {
    if (isStopped(stateRef.current)) restartRef.current();
  }), [node.id]);

  // The drawing state lives in memory only while the step is mounted.
  useEffect(() => () => forgetCodeChartReport(node.id), [node.id]);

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
    reportCodeChartState(node.id, state, effectiveCodeRef.current);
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

  // Notes of the code standard (codeHeader.ts): quiet, never block the drawing; they follow the saved code. The header
  // notes compare it with the columns; the text notes (rules 3 and 4) read only the code. At most three, by priority.
  const showHeaderNotes = !presentationMode && emptyMessage === null;
  const headerNotes = useMemo<CodeStepNote[]>(
    () => (showHeaderNotes ? orderCodeStepNotes([...visibleCodeHeaderNotes(checkCodeHeader(effectiveCode, columns)), ...checkCodeText(effectiveCode)]) : []),
    [showHeaderNotes, effectiveCode, columns],
  );

  // The notes sit under the editor, which grows with the code: a slim row above the card says how many there are and
  // its button scrolls the code column down to them (the column is `relative`, so offsetTop is measured from it).
  // The same row holds the «Estructura» help on the right; the card itself stays as in the «Código» tab.
  const codeColumnRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<HTMLUListElement>(null);
  const showNotes = () => {
    if (codeColumnRef.current && notesRef.current) codeColumnRef.current.scrollTop = Math.max(0, notesRef.current.offsetTop - 8);
  };
  const controlsRow = headerNotes.length > 0 || SHOW_CODE_STRUCTURE_HELP ? (
    <div className="mb-1 flex min-h-6 items-center gap-2 whitespace-nowrap px-1 text-[11px]">
      {headerNotes.length > 0 && (
        <button type="button" onClick={showNotes} className="min-h-6 flex-shrink-0 text-ink-muted underline-offset-2 hover:text-ink hover:underline">
          {tp("charts.codeStep.header.notesJump", headerNotes.length)}
        </button>
      )}
      {SHOW_CODE_STRUCTURE_HELP && <div className="ml-auto flex-shrink-0"><CodeStructureHelp /></div>}
    </div>
  ) : null;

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
      keepDrawingOnSyntaxError={variant === "editor"}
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

  const inputTruncated = typeof upstreamTotalRows === "number" && upstreamTotalRows > data.length;
  // Without a chart mounted (blank saved code) the last state is stale.
  const syntaxNote = emptyMessage === null && codeState.phase === "error" && codeState.error.kind === "syntax" && codeState.hasDrawing ? codeState.error : null;
  const warnings = emptyMessage === null ? describePlotWarnings(drawnWarnings) : [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-0 overflow-hidden no-drag" style={{ minWidth: 0 }}>
      <div className="flex flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Code: the card of the «Código» tab, in the column the catalog sidebar uses */}
        <div className="flex min-h-0 w-64 flex-shrink-0 flex-col overflow-hidden border-r border-gray-100 pr-2">
          <div ref={codeColumnRef} className="subtle-scrollbar relative min-h-0 flex-1 overflow-y-auto pr-1 pt-2">
            {controlsRow}
            <div className="space-y-2 px-1 pb-1">
              <ChartCodeCard value={draft} onChange={handleChange} onRun={run} onBlur={handleBlur} />
              {inputTruncated && (
                <p className="text-[10px] text-warning-ink">
                  {t("charts.codeStep.truncatedInput", { shown: formatInteger(data.length), total: formatInteger(upstreamTotalRows) })}
                </p>
              )}
              {syntaxNote && (
                <div role="alert" className="space-y-0.5 text-[11px] text-danger-ink">
                  <p className="font-semibold">{t("charts.errors.codeSyntax")}</p>
                  {syntaxNote.message && <p className="max-w-full whitespace-pre-wrap break-words font-mono">{syntaxNote.message}</p>}
                  {syntaxNote.line !== undefined && <p>{t("charts.errors.codeLine", { line: syntaxNote.line })}</p>}
                </div>
              )}
              {headerNotes.length > 0 && (
                <ul ref={notesRef} aria-label={t("charts.codeStep.header.notesLabel")} className="list-none space-y-1 text-[10px] leading-snug text-ink-muted">
                  {headerNotes.map((note) => (
                    <li key={codeStepNoteKey(note)} className="break-words">
                      {describeCodeStepNote(note)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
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
