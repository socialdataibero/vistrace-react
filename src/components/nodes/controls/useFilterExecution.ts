"use client";

/**
 * Commits and runs of the filter bar of one `controls` step.
 *
 * The step always runs once its upstream is successful: with no filter that has a value (or no filter at all)
 * the executor passes every row through, so the steps after it get every row.
 *
 * - A commit writes the whole control list with `updateNodeConfig(id, { controls }, { autoExecute: false })`.
 *   The store then empties this step and every step after it, so no step keeps rows of an older filter. The
 *   step runs again right away when its SQL changed (signature) or when it was showing something before the
 *   commit (a text-only edit, a new empty filter), so it is never left empty.
 * - Runs are serialized: at most one `executeDirty` from this hook is in flight. A commit that arrives during a
 *   run is remembered and the step runs once more when the current run ends, so the last run always uses the
 *   newest config and an older result never stays on screen.
 * - No run while the upstream step is not successful. If the upstream stops being successful during a run, the
 *   step is reset after that run lands (the store would not run it anyway).
 * - On mount (or when the upstream step gets a new result) while this step is idle — no result, not running,
 *   no error — it runs once per (upstream result, execution signature), whether or not a filter has a value.
 *   A step in error is never re-run unless a commit changes its signature or empties it. No loops: a run that
 *   ends idle is not repeated for the same key.
 * - A run this hook did not start (the store's `executeAll`, or an edit of the upstream step) can still be in
 *   flight when a commit arrives, and the store has no staleness check: if it lands last, the step shows rows of
 *   an older config. So after a commit made while such a run was in flight, every successful result is checked:
 *   when its SQL is not the SQL the real executor writes for the newest config, the step runs once more (at
 *   most once per result SQL and signature: no loops). The check stays on while the body is mounted: the
 *   older run may land after a matching result, and a matching result never triggers a run.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DAGNode, ExecutionContext } from "@/engine/types";
import { executeControls } from "@/engine/executors/controls";
import type { ControlsConfig } from "@/types/nodes";
import { executionSignature, type FilterControl } from "@/lib/filterControls";

interface Params {
  nodeId: string;
  controls: FilterControl[];
  status: DAGNode["status"];
  hasResult: boolean;
  /** SQL of this step's result (the store keeps the full `WITH … SELECT …`), to detect a result of an older config. */
  resultSql?: string | null;
  /** Id of the upstream step (the executor reads from `_node_<id>`). Without it the staleness check is skipped. */
  upstreamId?: string | null;
  /** Upstream step is successful and has a result. */
  upstreamReady: boolean;
  /** Identity of the upstream result (its SQL), so a new upstream result can trigger one run. */
  upstreamKey: string | null;
  updateNodeConfig: (nodeId: string, patch: Partial<ControlsConfig>, options?: { autoExecute?: boolean }) => void;
  executeDirty: (nodeId: string) => Promise<void>;
}

export interface FilterExecution {
  /** Writes the new list (no-op when nothing changed) and runs the step when its SQL changed or it was emptied. */
  commitControls: (next: FilterControl[]) => void;
  /** The freshest list, including commits not yet rendered. */
  getControls: () => FilterControl[];
  /** A run from this hook is in flight or queued. */
  running: boolean;
  /** Increases after every commit that changed the config; the status region speaks only after one. */
  commitCount: number;
}

/** The SQL the real executor writes for `controls` reading from `_node_<upstreamId>` (null if it throws). */
async function executorSql(nodeId: string, upstreamId: string, controls: FilterControl[]): Promise<string | null> {
  const context: ExecutionContext = {
    executeQuery: () => Promise.reject(new Error("not used")),
    getNodeResult: () => null,
    getNodeConfig: () => undefined,
    getNodeType: () => undefined,
    getUpstreamNodes: () => [upstreamId],
  };
  try {
    const node: DAGNode = { id: nodeId, type: "controls", config: { controls }, inputIds: [upstreamId], status: "idle", result: null, pageId: "" };
    return await executeControls(node, context);
  } catch {
    return null;
  }
}

export function useFilterExecution({
  nodeId,
  controls,
  status,
  hasResult,
  resultSql = null,
  upstreamId = null,
  upstreamReady,
  upstreamKey,
  updateNodeConfig,
  executeDirty,
}: Params): FilterExecution {
  const controlsRef = useRef(controls);
  const upstreamReadyRef = useRef(upstreamReady);
  const upstreamKeyRef = useRef(upstreamKey);
  const statusRef = useRef({ status, hasResult });
  const executeDirtyRef = useRef(executeDirty);
  const updateRef = useRef(updateNodeConfig);
  const runningRef = useRef(false);
  const queuedRef = useRef(false);
  const autoKeyRef = useRef<string | null>(null);
  const staleKeyRef = useRef<string | null>(null);
  /** A commit arrived while a run this hook did not start was in flight; its result may land last. */
  const [outsideRunPending, setOutsideRunPending] = useState(false);
  const mountedRef = useRef(true);
  const [running, setRunning] = useState(false);
  const [commitCount, setCommitCount] = useState(0);

  // Props are the store's truth once rendered; commits update the refs at once so two commits in one tick compose.
  useLayoutEffect(() => {
    controlsRef.current = controls;
    upstreamReadyRef.current = upstreamReady;
    upstreamKeyRef.current = upstreamKey;
    statusRef.current = { status, hasResult };
    executeDirtyRef.current = executeDirty;
    updateRef.current = updateNodeConfig;
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    if (runningRef.current) {
      queuedRef.current = true;
      return;
    }
    runningRef.current = true;
    if (mountedRef.current) setRunning(true);
    let ran = false;
    try {
      do {
        queuedRef.current = false;
        const current = controlsRef.current;
        if (!upstreamReadyRef.current) {
          // The upstream stopped being successful during the run. The finished run may have written rows of
          // an older config onto the step: write the newest config again so the store empties the step and the
          // steps after it (they run again when the upstream succeeds).
          if (ran) updateRef.current(nodeId, { controls: current }, { autoExecute: false });
          break;
        }
        ran = true;
        autoKeyRef.current = `${upstreamKeyRef.current ?? ""}\u0001${executionSignature(current)}`;
        try {
          await executeDirtyRef.current(nodeId);
        } catch {
          // executeNode stores its own errors on the step; nothing else to do here.
        }
        // Keep looping even when the body unmounted (a collapsed step): the newest config must win.
      } while (queuedRef.current);
    } finally {
      runningRef.current = false;
      queuedRef.current = false;
      if (mountedRef.current) setRunning(false);
    }
  }, [nodeId]);

  const commitControls = useCallback(
    (next: FilterControl[]) => {
      const previous = controlsRef.current;
      if (JSON.stringify(previous) === JSON.stringify(next)) return;
      const signatureChanged = executionSignature(previous) !== executionSignature(next);
      const { status: previousStatus, hasResult: previousHasResult } = statusRef.current;
      const hadOutput = previousStatus !== "idle" || previousHasResult;
      if (previousStatus === "running" && !runningRef.current && mountedRef.current) setOutsideRunPending(true);
      controlsRef.current = next;
      statusRef.current = { status: "idle", hasResult: false };
      updateRef.current(nodeId, { controls: next }, { autoExecute: false });
      if (mountedRef.current) setCommitCount((count) => count + 1);
      // The commit empties the step: run it again when its SQL changed, or when it was showing something
      // (a text-only edit) so it does not stay empty.
      if (signatureChanged || hadOutput) void run();
    },
    [nodeId, run]
  );

  const getControls = useCallback(() => controlsRef.current, []);

  const signature = executionSignature(controls);
  const idle = status === "idle" && !hasResult;

  useEffect(() => {
    if (!idle || !upstreamReady || runningRef.current) return;
    const key = `${upstreamKey ?? ""}\u0001${signature}`;
    if (autoKeyRef.current === key) return;
    void run();
  }, [idle, upstreamReady, upstreamKey, signature, run]);

  // A result of an older config (a store-driven run that landed after this hook's run): run once more.
  useEffect(() => {
    if (!outsideRunPending || status !== "success" || !resultSql || !upstreamId || !upstreamReady || running || runningRef.current) return;
    const key = `${resultSql}\u0001${signature}`;
    if (staleKeyRef.current === key) return;
    let cancelled = false;
    void executorSql(nodeId, upstreamId, controlsRef.current).then((expected) => {
      if (cancelled || expected === null || runningRef.current) return;
      staleKeyRef.current = key;
      if (resultSql === expected || resultSql.endsWith(` ${expected}`)) return;
      void run();
    });
    return () => {
      cancelled = true;
    };
  }, [outsideRunPending, status, resultSql, upstreamId, upstreamReady, running, signature, nodeId, run]);

  return { commitControls, getControls, running, commitCount };
}
