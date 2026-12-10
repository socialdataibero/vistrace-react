import type { CodeChartError, CodeChartState } from "./CodeChartSurface";

/** The step is not drawing: its previous step is still running, has no rows yet, or failed. */
export type CodeChartInputPhase = { phase: "input"; input: "loading" | "missing" | "error" };
/** What the step reports: the state of its frame, or why it is waiting for its previous step. */
export type CodeChartStepState = CodeChartState | CodeChartInputPhase;

export interface CodeChartReport {
  phase: CodeChartStepState["phase"];
  kind?: CodeChartError["kind"];
  message?: string;
  line?: number;
  name?: string;
  warnings?: string[];
  /** Why the step waits ("input" phase), or "none" when it has no previous step (`datos` is empty). */
  input?: CodeChartInputPhase["input"] | "none";
  /** The code the step held when this state arrived. */
  code: string;
}

const reports = new Map<string, CodeChartReport>();
/** Called with every change of a step's report (undefined when it is forgotten). */
const reportListeners = new Map<string, Set<(report: CodeChartReport | undefined) => void>>();
const rerunListeners = new Map<string, Set<() => void>>();

function subscribe<T>(registry: Map<string, Set<T>>, nodeId: string, listener: T): () => void {
  const set = registry.get(nodeId) ?? new Set<T>();
  set.add(listener);
  registry.set(nodeId, set);
  return () => {
    set.delete(listener);
    if (set.size === 0 && registry.get(nodeId) === set) registry.delete(nodeId);
  };
}

function notifyReport(nodeId: string, report: CodeChartReport | undefined) {
  for (const listener of [...(reportListeners.get(nodeId) ?? [])]) listener(report);
}

/**
 * Stores the latest drawing state of a code chart step, in memory only. Only the fields below are copied: what else
 * the frame sends (a shrink factor, a count of invalid measures) never reaches the report nor the assistant.
 */
export function reportCodeChartState(nodeId: string, state: CodeChartStepState, code: string, options?: { noPreviousStep?: boolean }): void {
  const report: CodeChartReport = { phase: state.phase, code };
  if (state.phase === "input") {
    report.input = state.input;
  } else if (options?.noPreviousStep) {
    report.input = "none";
  }
  if (state.phase === "error") {
    report.kind = state.error.kind;
    report.message = state.error.message;
    if (state.error.line !== undefined) report.line = state.error.line;
    if (state.error.name !== undefined) report.name = state.error.name;
  } else if (state.phase === "drawn") {
    report.warnings = state.warnings;
  }
  reports.set(nodeId, report);
  notifyReport(nodeId, report);
}

export function getCodeChartReport(nodeId: string): CodeChartReport | undefined {
  return reports.get(nodeId);
}

export function forgetCodeChartReport(nodeId: string): void {
  reports.delete(nodeId);
  notifyReport(nodeId, undefined);
}

const isTerminal = (report: CodeChartReport) => report.phase === "drawn" || report.phase === "error";

export type CodeChartVerdict =
  | { status: "drawn" | "error"; report: CodeChartReport }
  /** No report ever arrived for the step: it is not mounted (collapsed, outside the presentation frame). */
  | { status: "not-shown" }
  | { status: "timeout" };

export interface CodeChartVerdictOptions {
  code: string;
  /** Overall limit (default 9000). */
  timeoutMs?: number;
  /** How long a terminal report must stay the latest one (default 400). */
  quietMs?: number;
  /** With no report at the start, how long to wait for any report before calling the step not shown (default 1500). */
  shownMs?: number;
  /** While true when the quiet time ends, the verdict waits another `quietMs` (the step's rows may still change). */
  inputBusy?: () => boolean;
}

/**
 * The verdict of drawing `code` in that step: the first report that is "drawn" or "error", was reported for exactly
 * that code, and stayed the step's latest report for `quietMs`. A report already in place when the call is made
 * counts. "not-shown" when the step had no report and none arrived within `shownMs`; "timeout" after `timeoutMs`.
 */
export function waitForCodeChartVerdict(
  nodeId: string,
  { code, timeoutMs = 9000, quietMs = 400, shownMs = 1500, inputBusy }: CodeChartVerdictOptions,
): Promise<CodeChartVerdict> {
  return new Promise((resolve) => {
    let quietTimer: ReturnType<typeof setTimeout> | null = null;
    let shownTimer: ReturnType<typeof setTimeout> | null = null;
    /** The terminal report whose quiet time is running. */
    let candidate: CodeChartReport | null = null;
    let settled = false;
    const clearQuiet = () => {
      if (quietTimer !== null) clearTimeout(quietTimer);
      quietTimer = null;
      candidate = null;
    };
    const clearShown = () => {
      if (shownTimer !== null) clearTimeout(shownTimer);
      shownTimer = null;
    };
    const finish = (verdict: CodeChartVerdict) => {
      if (settled) return;
      settled = true;
      clearQuiet();
      clearShown();
      clearTimeout(timeoutTimer);
      unsubscribe();
      resolve(verdict);
    };
    const verdictOf = (report: CodeChartReport): CodeChartVerdict => ({ status: report.phase as "drawn" | "error", report });
    const startQuiet = (report: CodeChartReport) => {
      candidate = report;
      const check = () => {
        if (inputBusy?.()) {
          quietTimer = setTimeout(check, quietMs);
          return;
        }
        finish(verdictOf(report));
      };
      quietTimer = setTimeout(check, quietMs);
    };
    // Every newer report restarts the count; only a terminal one for this code starts it again.
    const onReport = (report: CodeChartReport | undefined) => {
      // The step went away while its drawing was settling: that drawing is the verdict.
      if (report === undefined && candidate) {
        finish(verdictOf(candidate));
        return;
      }
      clearQuiet();
      if (report) clearShown();
      if (report && report.code === code && isTerminal(report)) startQuiet(report);
    };
    const timeoutTimer = setTimeout(() => finish({ status: "timeout" }), timeoutMs);
    const unsubscribe = subscribe(reportListeners, nodeId, onReport);
    const current = reports.get(nodeId);
    if (current) onReport(current);
    else shownTimer = setTimeout(() => finish({ status: "not-shown" }), shownMs);
  });
}

/** Asks the mounted step to draw again in a clean frame; the step does it only when its chart is stopped. */
export function requestCodeChartRerun(nodeId: string): void {
  for (const listener of [...(rerunListeners.get(nodeId) ?? [])]) listener();
}

export function onCodeChartRerunRequest(nodeId: string, listener: () => void): () => void {
  return subscribe(rerunListeners, nodeId, listener);
}
