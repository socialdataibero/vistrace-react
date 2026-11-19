"use client";

/**
 * Commits and runs of the filter bar of one `controls` step.
 *
 * - A commit writes the whole control list with `updateNodeConfig(id, { controls }, { autoExecute: false })`.
 *   The store then empties this step and every step after it, so no step keeps rows of an older filter.
 * - Runs are serialized: at most one `executeDirty` from this hook is in flight. A commit that arrives during a
 *   run is remembered and the step runs once more when the current run ends, so the last run always uses the
 *   newest config and an older result never stays on screen.
 * - No run while the upstream step is not successful, and none when no control is active while
 *   NO_ACTIVE_FILTER_BLOCKS_DOWNSTREAM is true (the store would reset the step anyway). When such a commit
 *   arrives during a run, the step is reset again after that run lands, so its rows do not stay.
 * - On mount (or when the upstream step gets a new result) with active filters while this step is idle — no
 *   result, not running, no error — it runs once per (upstream result, execution signature). A step in error is
 *   never re-run unless a commit changes its signature or empties it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DAGNode } from "@/engine/types";
import type { ControlsConfig } from "@/types/nodes";
import {
  NO_ACTIVE_FILTER_BLOCKS_DOWNSTREAM,
  countActiveControls,
  executionSignature,
  type FilterControl,
} from "@/lib/filterControls";

interface Params {
  nodeId: string;
  controls: FilterControl[];
  status: DAGNode["status"];
  hasResult: boolean;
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

function canRunWith(controls: readonly FilterControl[], upstreamReady: boolean): boolean {
  if (!upstreamReady) return false;
  return !NO_ACTIVE_FILTER_BLOCKS_DOWNSTREAM || countActiveControls(controls) > 0;
}

export function useFilterExecution({
  nodeId,
  controls,
  status,
  hasResult,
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
        if (!canRunWith(current, upstreamReadyRef.current)) {
          // A commit during the run made it unrunnable (filters cleared, upstream gone). The finished run has
          // just written the previous filter's rows onto the step and run the steps after it: write the newest
          // config again so the store empties them (never executeDirty here, see contract §5).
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
  const activeCount = countActiveControls(controls);
  const idle = status === "idle" && !hasResult;

  useEffect(() => {
    if (!idle || !upstreamReady || runningRef.current) return;
    if (!canRunWith(controlsRef.current, upstreamReady)) return;
    const key = `${upstreamKey ?? ""}\u0001${signature}`;
    if (autoKeyRef.current === key) return;
    void run();
  }, [idle, upstreamReady, upstreamKey, signature, activeCount, run]);

  return { commitControls, getControls, running, commitCount };
}
