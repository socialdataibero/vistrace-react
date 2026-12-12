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
import { forgetCodeChartReport, onCodeChartRerunRequest, reportCodeChartState, type CodeChartInputPhase } from "./sandbox/codeChartReports";
import CodeChartView, { PresentationEmptyState } from "./CodeChartView";
import ChartCodeCard from "./ChartCodeCard";
import { buildStarterHeader, checkCodeHeader, checkCodeText, codeStepNoteKey, describeCodeStepNote, frameNotes, orderCodeStepNotes, visibleCodeHeaderNotes, type CodeStepNote } from "./codeHeader";
import CodeStructureHelp, { SHOW_CODE_STRUCTURE_HELP } from "./CodeStructureHelp";
import { useSyntaxErrorLine } from "./syntaxErrorLine";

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
/** What the frame measured on the drawing on screen (shrink factor, invalid measures); never sent to the assistant. */
type DrawnMeasures = { reduction?: number; invalidMeasures?: number };
const NO_ROWS: Record<string, unknown>[] = [];
const NO_COLUMNS: ColumnInfo[] = [];

/**
 * The previous step, seen from this one: "none" without a previous step (the code brings its own data), "ready" when
 * it has a result (also while it runs again over its previous result), "loading" while it runs with no result,
 * "missing" when it has none and is not running (not run yet, a step above failed, or it gave no query), "error"
 * when it failed. Reads only the node the step already reads; never the steps further up.
 */
export type CodeChartInput = "none" | "ready" | "loading" | "missing" | "error";
export function codeChartInputState(hasUpstream: boolean, upstream: DAGNode | undefined): CodeChartInput {
  if (!hasUpstream || !upstream) return "none";
  if (upstream.status === "error") return "error";
  if (upstream.result) return "ready";
  if (upstream.status === "running") return "loading";
  return "missing";
}

/** How long the drawing of the last rows stays in view while the previous step is not ready (a quick filter shows no text). */
export const INPUT_NOTICE_DELAY_MS = 1500;

/** What the chart received last time its previous step was ready. */
interface CodeChartInputRows {
  rows: Record<string, unknown>[];
  columns: ColumnInfo[];
  totalRows: number;
}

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
  const totalRows = upstreamTotalRows ?? data.length;

  // While the previous step is not ready, the step keeps what it had: the rows of the last time it was ready (the frame
  // gets nothing new, the starter and the notes do not change). Only `input` follows the store.
  const input = codeChartInputState(upstreamIds.length > 0, upstreamNode);
  const inputReady = input === "none" || input === "ready";
  const liveInput = useMemo<CodeChartInputRows>(() => ({ rows: data, columns, totalRows }), [data, columns, totalRows]);
  const [lastReadyInput, setLastReadyInput] = useState<CodeChartInputRows | null>(inputReady ? liveInput : null);
  if (inputReady && lastReadyInput !== liveInput) setLastReadyInput(liveInput);
  const viewInput = inputReady ? liveInput : lastReadyInput;
  const viewRows = viewInput?.rows ?? NO_ROWS;
  const viewColumns = viewInput?.columns ?? NO_COLUMNS;
  const viewTotalRows = viewInput?.totalRows ?? viewRows.length;
  // The surface may report from its effects before this component's effects run: they read the latest render.
  const inputReadyRef = useRef(inputReady);
  // eslint-disable-next-line react-hooks/refs
  inputReadyRef.current = inputReady;
  const noPreviousStepRef = useRef(input === "none");
  // eslint-disable-next-line react-hooks/refs
  noPreviousStepRef.current = input === "none";

  const savedCode = typeof config.customCode === "string" ? config.customCode : undefined;
  // Once anything is saved the starter is never shown, so it is not built (it prepares the rows twice).
  const needsStarter = savedCode === undefined;
  const starter = useMemo(() => (needsStarter ? buildCodeStepStarterWithHeader(viewColumns, viewRows) : ""), [needsStarter, viewColumns, viewRows]);
  const effectiveCode = savedCode ?? starter;
  // The code of the latest render: the surface may report from its effects before this component's effects run.
  const effectiveCodeRef = useRef(effectiveCode);
  // eslint-disable-next-line react-hooks/refs
  effectiveCodeRef.current = effectiveCode;

  const [draft, setDraft] = useState(effectiveCode);
  const [runToken, setRunToken] = useState(0);
  const [codeState, setCodeState] = useState<CodeChartState>({ phase: "loading", hasDrawing: false });
  const [drawnWarnings, setDrawnWarnings] = useState<string[]>(NO_WARNINGS);
  const [drawnMeasures, setDrawnMeasures] = useState<DrawnMeasures | null>(null);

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
    // While the previous step is not ready, a redraw of the frame (its size, the code) is not what the assistant
    // asked about: the report stays the «input» one.
    if (inputReadyRef.current) reportCodeChartState(node.id, state, effectiveCodeRef.current, { noPreviousStep: noPreviousStepRef.current });
    setCodeState(state);
    // The warnings of the drawing on screen stay while the next one is computed over it (no jump in the layout).
    if (state.phase === "drawn") {
      setDrawnWarnings(state.warnings);
      setDrawnMeasures({ reduction: state.reduction, invalidMeasures: state.invalidMeasures });
    } else if (!(state.phase === "loading" && state.hasDrawing)) {
      setDrawnWarnings(NO_WARNINGS);
      setDrawnMeasures(null);
    }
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

  // The report says why the step waits; when the previous step is ready again, the last state of the frame is reported
  // again (if the new rows ask for a new drawing, the surface already reported «loading» in this same pass of effects).
  const wasReadyRef = useRef(inputReady);
  useEffect(() => {
    const wasReady = wasReadyRef.current;
    wasReadyRef.current = inputReady;
    if (!inputReady) {
      reportCodeChartState(node.id, { phase: "input", input: input as CodeChartInputPhase["input"] }, effectiveCode);
    } else if (!wasReady) {
      reportCodeChartState(node.id, stateRef.current, effectiveCode, { noPreviousStep: input === "none" });
    }
  }, [inputReady, input, effectiveCode, node.id]);

  // One timer per time the previous step stops being ready: after it, the box covers the drawing of the last rows.
  // A failure shows the box in the act; it stays (with the new text) while the previous step runs again, so the drawing
  // of the rows from before the failure does not come back without a word.
  const [noticeDue, setNoticeDue] = useState(false);
  if (inputReady && noticeDue) setNoticeDue(false);
  if (!inputReady && input === "error" && !noticeDue) setNoticeDue(true);
  useEffect(() => {
    if (inputReady) return;
    const timer = window.setTimeout(() => setNoticeDue(true), INPUT_NOTICE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [inputReady]);

  const run = () => {
    cancelTimer();
    writeCode(draftRef.current);
    restart();
  };

  const handleBlur = () => {
    // Leaving the editor with the live timer still pending does what the timer would have done, restart included.
    if (cancelTimer() && writeCode(draftRef.current) && isStopped(stateRef.current)) restart();
  };

  const chartDescription = config.title ? t("charts.chart.descriptionCustomTitled", { title: config.title }) : t("charts.chart.descriptionCustom");
  const emptyMessage = savedCode !== undefined
    ? (savedCode.trim() ? null : t("charts.codeStep.empty"))
    : (inputReady && viewRows.length === 0 ? t("charts.codeStep.connectOrWrite") : null);
  // Once mounted, the view stays while the previous step runs again: the frame keeps its drawing (no reload, no jump of
  // the page, a stopped chart does not run by itself again).
  const viewMounted = emptyMessage === null && viewInput !== null && !(savedCode === undefined && viewRows.length === 0);
  const boxShown = emptyMessage === null && !inputReady && (!viewMounted || input === "error" || noticeDue);
  const inputKey = input === "error" ? "failed" : input === "loading" ? "loading" : "missing";

  // Notes of the code standard (codeHeader.ts): quiet, never block the drawing; they follow the saved code. The header
  // notes compare it with the columns; the text notes (rules 3 and 4) read only the code; the notes of the frame speak
  // of the drawing on screen, so not under the box of the input. At most three, by priority.
  const showHeaderNotes = !presentationMode && emptyMessage === null;
  const shownMeasures = showHeaderNotes && !boxShown ? drawnMeasures : null;
  const headerNotes = useMemo<CodeStepNote[]>(
    () => (showHeaderNotes
      ? orderCodeStepNotes([...visibleCodeHeaderNotes(checkCodeHeader(effectiveCode, viewColumns)), ...checkCodeText(effectiveCode), ...frameNotes(shownMeasures)])
      : []),
    [showHeaderNotes, effectiveCode, viewColumns, shownMeasures],
  );

  // A syntax error from the frame has no line: the page looks for one in the text (only then, and only in the editor).
  const nearSyntaxLine = useSyntaxErrorLine(
    !presentationMode && codeState.phase === "error" && codeState.error.kind === "syntax" && codeState.error.line === undefined,
    effectiveCode,
  );

  const codeColumnRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<HTMLUListElement>(null);
  const warningsRef = useRef<HTMLDivElement>(null);

  const codeChartView = (surfaceClassName: string, variant: "editor" | "presentation") => (
    <CodeChartView
      nodeId={node.id}
      code={effectiveCode}
      rows={viewRows}
      columns={viewColumns}
      totalRows={viewTotalRows}
      title={chartDescription}
      surfaceClassName={surfaceClassName}
      variant={variant}
      runToken={runToken}
      onRerun={restart}
      onState={handleState}
      keepDrawingOnSyntaxError={variant === "editor"}
    />
  );

  // The view stays mounted under the box: `invisible` keeps its size (with `display: none` the frame would measure 0 × 0
  // and draw again).
  const mountedView = (surfaceClassName: string, variant: "editor" | "presentation") => (
    <div className={`h-full${boxShown ? " invisible" : ""}`}>{codeChartView(surfaceClassName, variant)}</div>
  );

  if (presentationMode) {
    const presentationBox = (
      <div role="status" className="h-full">
        <PresentationEmptyState title={t("charts.states.presentationNoSource")} description={t(`charts.codeStep.input.presentation.${inputKey}`)} />
      </div>
    );
    return (
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div className="relative flex-1 min-h-[220px] min-w-0">
          {emptyMessage !== null
            ? <PresentationEmptyState title={t("charts.states.presentationNotConfigured")} description={t("charts.states.presentationNotConfiguredDescription")} />
            : !viewMounted
              ? presentationBox
              : (
                <>
                  {mountedView("block h-full min-h-[220px] w-full rounded-xl border border-slate-100 bg-white shadow-sm", "presentation")}
                  {boxShown && <div className="absolute inset-0">{presentationBox}</div>}
                </>
              )}
        </div>
      </div>
    );
  }

  const inputTruncated = viewTotalRows > viewRows.length;
  // Without a chart mounted (blank saved code) the last state is stale; under the box of the input, so is the drawing.
  const syntaxNote = emptyMessage === null && !boxShown && codeState.phase === "error" && codeState.error.kind === "syntax" && codeState.hasDrawing ? codeState.error : null;
  const warnings = emptyMessage === null && !boxShown ? describePlotWarnings(drawnWarnings, {}, {}, true) : [];
  // The notes sit under the editor, which grows with the code: a slim row above the card says how many there are and
  // its button scrolls the code column down to them (the column is `relative`, so offsetTop is measured from it).
  // The same row holds the «Estructura» help on the right; the card itself stays as in the «Código» tab.
  // The box of Plot's warnings sits under the notes (in the chart column it took height from the frame, which drew
  // again): the button counts it as one more note and goes to the first of the two.
  const noteCount = headerNotes.length + (warnings.length > 0 ? 1 : 0);
  const showNotes = () => {
    const target = notesRef.current ?? warningsRef.current;
    if (codeColumnRef.current && target) codeColumnRef.current.scrollTop = Math.max(0, target.offsetTop - 8);
  };
  const controlsRow = noteCount > 0 || SHOW_CODE_STRUCTURE_HELP ? (
    <div className="mb-1 flex min-h-6 items-center gap-2 whitespace-nowrap px-1 text-[11px]">
      {noteCount > 0 && (
        <button type="button" onClick={showNotes} className="min-h-6 flex-shrink-0 text-ink-muted underline-offset-2 hover:text-ink hover:underline">
          {tp("charts.codeStep.header.notesJump", noteCount)}
        </button>
      )}
      {SHOW_CODE_STRUCTURE_HELP && <div className="ml-auto flex-shrink-0"><CodeStructureHelp /></div>}
    </div>
  ) : null;

  const messageBox = (text: string, status: boolean) => (
    <div role={status ? "status" : undefined} className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border-strong bg-gray-50/60 px-4">
      <div className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-ink-muted shadow-sm">
        <LuChartColumnBig className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{text}</span>
      </div>
    </div>
  );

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
                  {t("charts.codeStep.truncatedInput", { shown: formatInteger(viewRows.length), total: formatInteger(viewTotalRows) })}
                </p>
              )}
              {syntaxNote && (
                <div role="alert" className="space-y-0.5 text-[11px] text-danger-ink">
                  <p className="font-semibold">{t("charts.errors.codeSyntax")}</p>
                  {syntaxNote.message && <p className="max-w-full whitespace-pre-wrap break-words font-mono">{syntaxNote.message}</p>}
                  {syntaxNote.line !== undefined && <p>{t("charts.errors.codeLine", { line: syntaxNote.line })}</p>}
                  {syntaxNote.line === undefined && nearSyntaxLine !== undefined && <p>{t("charts.errors.codeNearLine", { line: nearSyntaxLine })}</p>}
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
              {warnings.length > 0 && (
                <div ref={warningsRef} role="status" className="chart-warning flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900">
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
            </div>
          </div>
        </div>

        {/* Chart */}
        <div className="flex-1 min-w-0 min-h-0">
          <div className="flex h-full min-h-0 flex-col gap-2">
            <div className="relative flex-1 min-h-0">
              {emptyMessage !== null ? (
                messageBox(emptyMessage, false)
              ) : !viewMounted ? (
                messageBox(t(`charts.codeStep.input.${inputKey}`), true)
              ) : (
                <>
                  {mountedView("block h-full min-h-40 w-full rounded-lg border-0 bg-white", "editor")}
                  {boxShown && <div className="absolute inset-x-0 top-0">{messageBox(t(`charts.codeStep.input.${inputKey}`), true)}</div>}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
