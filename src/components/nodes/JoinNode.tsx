"use client";

import React, { useCallback, useEffect, useId, useMemo } from "react";
import { LuCheck, LuMerge, LuTriangleAlert } from "react-icons/lu";
import { t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { JoinConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import { getJoinSuggestions } from "@/lib/columnSemantics";
import { describeJoinReason, formatColumnDisplayName, getJoinTypeMismatch } from "@/lib/columnLabels";
import TablePreview from "./shared/TablePreview";
import NodeIntroHeader from "./shared/NodeIntroHeader";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

export default function JoinNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as JoinConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const executeDirty = useDagStore((s) => s.executeDirty);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  // The input is looked up inside the selector: `useStore` swaps the selector in an effect, so one built from
  // `upstreamIds` would keep reading the table that was replaced until the next unrelated change.
  const leftNode = useDagStore((s) => {
    const id = s.getUpstreamNodeIds(node.id)[0];
    return id ? s.nodes[id] : undefined;
  });
  const rightNode = useDagStore((s) => {
    const id = s.getUpstreamNodeIds(node.id)[1];
    return id ? s.nodes[id] : undefined;
  });
  const leftColumns = useMemo(() => leftNode?.result?.columns ?? [], [leftNode?.result?.columns]);
  const rightColumns = useMemo(() => rightNode?.result?.columns ?? [], [rightNode?.result?.columns]);
  const hasJoinColumns = Boolean(config.leftColumn?.trim() && config.rightColumn?.trim());
  const currentVersion = config.configVersion ?? 0;
  const lastRunVersion = config.lastRunVersion ?? 0;
  const hasPendingChanges = hasJoinColumns && lastRunVersion < currentVersion;
  const joinSuggestions = useMemo(
    () =>
      getJoinSuggestions(
        leftColumns,
        leftNode?.result?.rows,
        rightColumns,
        rightNode?.result?.rows
      ),
    [leftColumns, leftNode?.result?.rows, rightColumns, rightNode?.result?.rows]
  );

  const typeMismatch = useMemo(
    () =>
      getJoinTypeMismatch(
        leftColumns.find((c) => c.name === config.leftColumn),
        rightColumns.find((c) => c.name === config.rightColumn)
      ),
    [leftColumns, rightColumns, config.leftColumn, config.rightColumn]
  );
  const joinTypeId = useId();
  const leftColumnId = useId();
  const rightColumnId = useId();

  const updateJoinConfig = useCallback((patch: Partial<JoinConfig>) => {
    updateNodeConfig(
      node.id,
      {
        ...patch,
        configVersion: currentVersion + 1,
      } as Partial<JoinConfig>,
      { autoExecute: false }
    );
  }, [currentVersion, node.id, updateNodeConfig]);

  useEffect(() => {
    if (!hasJoinColumns || currentVersion === lastRunVersion) return;
    updateNodeConfig(
      node.id,
      { lastRunVersion: currentVersion } as Partial<JoinConfig>,
      { autoExecute: false }
    );
    void executeDirty(node.id);
  }, [currentVersion, executeDirty, hasJoinColumns, lastRunVersion, node.id, updateNodeConfig]);

  if (upstreamIds.length < 2) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-xs text-ink-muted">
        <LuMerge className="h-7 w-7" />
        {upstreamIds.length === 0 ? t("nodes.join.connectTwo") : t("nodes.join.connectOne")}
      </div>
    );
  }

  return (
    <div className={`flex min-h-0 flex-col gap-2 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <NodeIntroHeader title={t("nodes.join.title")} description={t("nodes.join.description")}>
        {joinSuggestions.length > 0 && (
          <div role="group" aria-label={t("nodes.join.suggestionsLabel")} className="mt-2 flex flex-wrap gap-1.5">
            {joinSuggestions.slice(0, 3).map((suggestion) => {
              const isActive =
                config.leftColumn === suggestion.leftColumn &&
                config.rightColumn === suggestion.rightColumn;

              return (
                <button
                  key={`${suggestion.leftColumn}:${suggestion.rightColumn}`}
                  type="button"
                  aria-pressed={isActive}
                  aria-label={t("nodes.join.suggestionLabel", {
                    left: suggestion.leftColumn,
                    right: suggestion.rightColumn,
                    reason: describeJoinReason(suggestion),
                  })}
                  onClick={() => updateJoinConfig({
                    leftColumn: suggestion.leftColumn,
                    rightColumn: suggestion.rightColumn,
                  })}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    isActive
                      ? "border-chosen-strong bg-chosen-soft text-chosen-strong-hover"
                      : "border-border-strong bg-white text-ink-secondary hover:bg-slate-100"
                  }`}
                >
                  {isActive && <LuCheck className="h-3 w-3" />}
                  {suggestion.leftColumn} = {suggestion.rightColumn}
                </button>
              );
            })}
          </div>
        )}
      </NodeIntroHeader>

      {/* Join type */}
      <div className="flex-shrink-0">
        <label htmlFor={joinTypeId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.join.joinType")}</label>
        <select
          id={joinTypeId}
          value={config.joinType || "INNER"}
          onChange={(e) => updateJoinConfig({ joinType: e.target.value as JoinConfig["joinType"] })}
          className="mt-0.5 w-full rounded-md border border-border-strong bg-white px-2 py-1.5 text-xs"
        >
          {(["INNER", "LEFT", "RIGHT", "FULL"] as const).map((jt) => (
            <option key={jt} value={jt}>{t(`nodes.join.types.${jt}`)}</option>
          ))}
        </select>
      </div>

      {/* Left column */}
      <div className="flex-shrink-0">
        <label htmlFor={leftColumnId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.join.leftColumn")}</label>
        <select
          id={leftColumnId}
          value={config.leftColumn || ""}
          onChange={(e) => updateJoinConfig({ leftColumn: e.target.value })}
          className="mt-0.5 w-full rounded-md border border-border-strong bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{t("nodes.join.selectColumn")}</option>
          {leftColumns.map((col) => (
            <option key={col.name} value={col.name}>{formatColumnDisplayName(col)}</option>
          ))}
        </select>
      </div>

      {/* Right column */}
      <div className="flex-shrink-0">
        <label htmlFor={rightColumnId} className="text-[10px] font-medium text-ink-muted uppercase">{t("nodes.join.rightColumn")}</label>
        <select
          id={rightColumnId}
          value={config.rightColumn || ""}
          onChange={(e) => updateJoinConfig({ rightColumn: e.target.value })}
          className="mt-0.5 w-full rounded-md border border-border-strong bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{t("nodes.join.selectColumn")}</option>
          {rightColumns.map((col) => (
            <option key={col.name} value={col.name}>{formatColumnDisplayName(col)}</option>
          ))}
        </select>
      </div>

      {typeMismatch && (
        <div
          role="status"
          className="flex flex-shrink-0 gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-warning-ink"
        >
          <LuTriangleAlert className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <div>
            <p className="font-semibold">{t("nodes.join.mismatch.title")}</p>
            <p className="mt-0.5">
              {t("nodes.join.mismatch.detail", {
                left: config.leftColumn ?? "",
                leftType: typeMismatch.leftType,
                right: config.rightColumn ?? "",
                rightType: typeMismatch.rightType,
              })}
            </p>
            <p className="mt-0.5">
              <span className="font-medium">{t("common.errorDetails.howToFix")} </span>
              {t("nodes.join.mismatch.hint")}
            </p>
          </div>
        </div>
      )}

      <div className="flex-shrink-0 text-[10px] text-ink-muted">
        {!hasJoinColumns
          ? t("nodes.join.chooseColumns")
          : node.status === "error"
            ? t("nodes.status.seeError")
            : hasPendingChanges || node.status === "running"
              ? t("nodes.status.applying")
              : node.status === "success"
                ? t("nodes.status.propagating")
                : t("nodes.status.ready")}
      </div>

      {node.result && (
        <TablePreview
          result={node.result}
          maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
          fillAvailableHeight={expandTablePreview}
        />
      )}
    </div>
  );
}
