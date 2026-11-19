"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { LuFilter } from "react-icons/lu";
import { t, tp } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { ControlsConfig, QueryResult } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import {
  classifyColumnType,
  clearAllControls,
  controlLabel,
  countActiveControls,
  encodeControl,
  type FilterControl,
} from "@/lib/filterControls";
import TablePreview from "./shared/TablePreview";
import NodeIntroHeader from "./shared/NodeIntroHeader";
import FilterBar from "./controls/FilterBar";
import FilterEditor from "./controls/FilterEditor";
import { useFilterExecution } from "./controls/useFilterExecution";
import { upstreamResultVersion } from "./controls/useColumnProfile";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

type View = "use" | "configure";
const VIEWS: View[] = ["use", "configure"];
const EMPTY_CONTROLS: FilterControl[] = [];

/** A row count we can trust: a finite number, and not the 0 the backend returns when its COUNT failed. */
function knownTotal(result: QueryResult | null | undefined): number | null {
  if (!result || typeof result.totalRows !== "number" || !Number.isFinite(result.totalRows)) return null;
  if (result.totalRows === 0 && result.rows.length > 0) return null;
  return result.totalRows;
}

export default function ControlsNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as ControlsConfig;
  const controls = (Array.isArray(config.controls) ? config.controls : EMPTY_CONTROLS) as FilterControl[];
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const executeDirty = useDagStore((s) => s.executeDirty);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((s) => (upstreamIds[0] ? s.nodes[upstreamIds[0]] : undefined));
  const upstreamResult = upstreamNode?.result ?? null;
  const upstreamReady = upstreamNode?.status === "success" && upstreamResult !== null;
  const upstreamSql = upstreamReady && upstreamResult?.sql ? upstreamResult.sql : null;
  const upstreamVersion = upstreamResultVersion(upstreamResult);
  const columns = upstreamResult?.columns;

  const execution = useFilterExecution({
    nodeId: node.id,
    controls,
    status: node.status,
    hasResult: node.result !== null && node.result !== undefined,
    resultSql: node.result?.sql ?? null,
    upstreamId: upstreamIds[0] ?? null,
    upstreamReady,
    upstreamKey: upstreamResult?.sql ?? null,
    updateNodeConfig,
    executeDirty,
  });
  const { commitControls, getControls } = execution;

  const [view, setView] = useState<View>(() => (controls.length > 0 ? "use" : "configure"));
  const [focusColumnOf, setFocusColumnOf] = useState<string | null>(null);
  const [pendingDrafts, setPendingDrafts] = useState<ReadonlySet<string>>(() => new Set());
  const [lastResult, setLastResult] = useState<QueryResult | null>(node.result ?? null);
  if (node.result && node.result !== lastResult) setLastResult(node.result);
  const rootRef = useRef<HTMLDivElement>(null);

  const columnKinds = useMemo(
    () => new Map((columns ?? []).map((column) => [column.name, classifyColumnType(column.type)] as const)),
    [columns]
  );
  const activeCount = countActiveControls(controls);

  const onPendingChange = useCallback((id: string, pending: boolean) => {
    setPendingDrafts((current) => {
      if (current.has(id) === pending) return current;
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const tabId = (tab: View) => `vt-controls-tab-${node.id}-${tab}`;
  const panelId = (tab: View) => `vt-controls-panel-${node.id}-${tab}`;
  const focusActiveTab = () => document.getElementById(tabId(view))?.focus({ preventScroll: true });

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: View) => {
    const index = VIEWS.indexOf(tab);
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % VIEWS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + VIEWS.length) % VIEWS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = VIEWS.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    event.stopPropagation();
    setView(VIEWS[nextIndex]);
    document.getElementById(tabId(VIEWS[nextIndex]))?.focus();
  };

  if (!upstreamResult || !columns || columns.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-xs text-ink-muted no-drag">
        <LuFilter className="h-7 w-7" />
        <p className="m-0 text-center">{t("nodes.controls.connect")}</p>
        {controls.length > 0 && (
          <div className="w-full">
            <p className="m-0 text-[10px] font-medium text-ink-secondary">{t("nodes.controls.savedFilters")}</p>
            <ul className="m-0 list-disc pl-4 text-[11px] text-ink-secondary">
              {controls.map((control, index) => (
                <li key={control.id || index}>{controlLabel(control)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  const running = execution.running || node.status === "running";
  // The step runs whenever its upstream is successful (with no filter value it passes every row through).
  const awaitingRun = upstreamReady && node.status === "idle" && !node.result;
  const busy = running || pendingDrafts.size > 0 || awaitingRun;
  const total = knownTotal(upstreamResult);

  let statusText: string;
  if (node.status === "error") statusText = t("nodes.status.seeError");
  else if (running) statusText = t("nodes.controls.status.applying");
  else if (controls.length === 0)
    statusText = total !== null ? tp("nodes.controls.status.noFilters", total) : t("nodes.controls.status.noFiltersUnknown");
  else if (activeCount === 0)
    statusText = total !== null ? tp("nodes.controls.status.noneActive", total) : t("nodes.controls.status.noneActiveUnknown");
  else if (node.result) {
    const shown = knownTotal(node.result);
    statusText =
      shown !== null && total !== null
        ? tp("nodes.controls.status.showing", total, { shown })
        : t("nodes.controls.status.applied");
  } else statusText = t("nodes.controls.status.applying");

  // This step's own result once it has one (the previous one while a new run applies). Before its first
  // result, the rows of the previous step, captioned as such. No table in «Configurar».
  const ownPreview = node.result ?? (busy ? lastResult : null);
  const previewResult = view !== "use" ? null : (ownPreview ?? (node.status === "error" ? null : upstreamResult));
  const showingInput = previewResult !== null && ownPreview === null;

  const commitState = (controlId: string, index: number, state: Parameters<typeof encodeControl>[1], kind: Parameters<typeof encodeControl>[2]) => {
    const current = getControls();
    const at = current[index]?.id === controlId ? index : current.findIndex((control) => control.id === controlId);
    if (at < 0) return;
    const next = [...current];
    next[at] = encodeControl(current[at], state, kind);
    commitControls(next);
  };

  const removeFromBar = (controlId: string, index: number) => {
    const current = getControls();
    const at = current[index]?.id === controlId ? index : current.findIndex((control) => control.id === controlId);
    if (at < 0) return;
    commitControls(current.filter((_, i) => i !== at));
    focusActiveTab();
  };

  const clearAll = () => {
    commitControls(clearAllControls(getControls()));
    rootRef.current?.querySelector<HTMLElement>("[data-filter-bar] input, [data-filter-bar] select, [data-filter-bar] button")?.focus({ preventScroll: true });
  };

  return (
    <div ref={rootRef} className={`@container flex min-h-0 flex-col gap-3 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <NodeIntroHeader nodeType="controls" title={t("nodes.controls.title")} description={t("nodes.controls.description")} />

      <div role="tablist" aria-label={t("nodes.controls.tabs.listLabel")} className="flex flex-shrink-0 items-center gap-1">
        {VIEWS.map((tab) => (
          <button
            key={tab}
            id={tabId(tab)}
            type="button"
            role="tab"
            aria-selected={view === tab}
            aria-controls={view === tab ? panelId(tab) : undefined}
            tabIndex={view === tab ? 0 : -1}
            onKeyDown={(event) => onTabKeyDown(event, tab)}
            onClick={() => setView(tab)}
            className={`min-h-6 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${view === tab ? "bg-accent-soft text-accent-strong-hover" : "text-ink-muted hover:bg-slate-50 hover:text-ink"}`}
          >
            {t(tab === "use" ? "nodes.controls.tabs.use" : "nodes.controls.tabs.configure")}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={panelId(view)} aria-labelledby={tabId(view)} className="flex flex-shrink-0 flex-col gap-2">
        {view === "use" ? (
          controls.length === 0 ? (
            <p className="m-0 text-[11px] text-ink-muted">{t("nodes.controls.noFiltersYet")}</p>
          ) : (
            <>
              <FilterBar
                nodeId={node.id}
                controls={controls}
                columnKinds={columnKinds}
                upstreamSql={upstreamSql}
                upstreamVersion={upstreamVersion}
                upstreamRows={upstreamResult.rows}
                onCommitState={commitState}
                onRemove={removeFromBar}
                onChooseColumn={(id) => {
                  setFocusColumnOf(id);
                  setView("configure");
                }}
                onPendingChange={onPendingChange}
              />
              {activeCount > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={clearAll}
                    className="min-h-6 rounded border border-border-strong bg-white px-2 py-0.5 text-[11px] text-ink-secondary hover:bg-slate-50"
                  >
                    {t("nodes.controls.clearAll")}
                  </button>
                </div>
              )}
            </>
          )
        ) : (
          <FilterEditor
            nodeId={node.id}
            controls={controls}
            columns={columns}
            upstreamSql={upstreamSql}
            upstreamVersion={upstreamVersion}
            upstreamRows={upstreamResult.rows}
            upstreamTotalRows={knownTotal(upstreamResult)}
            getControls={getControls}
            commitControls={commitControls}
            focusColumnOf={focusColumnOf}
            onFocusHandled={() => setFocusColumnOf(null)}
          />
        )}
      </div>

      <p role="status" aria-live="polite" className="m-0 flex-shrink-0 text-[10px] text-ink-muted">
        {statusText}
      </p>

      {previewResult && (
        <div aria-busy={busy ? true : undefined} className={`flex min-h-0 flex-col gap-1 ${expandTablePreview ? "flex-1" : ""}`}>
          {showingInput && <p className="m-0 text-[10px] font-medium text-ink-muted">{t("nodes.controls.inputRowsPending")}</p>}
          <TablePreview
            result={previewResult}
            maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
            fillAvailableHeight={expandTablePreview}
          />
        </div>
      )}
    </div>
  );
}
