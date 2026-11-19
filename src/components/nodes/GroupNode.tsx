"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { LuPlus, LuSigma, LuX } from "react-icons/lu";
import { t, tp } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { GroupConfig, AggregationConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import IconButton from "@/components/ui/IconButton";
import TablePreview from "./shared/TablePreview";
import NodeIntroHeader from "./shared/NodeIntroHeader";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

const EMPTY_COLUMNS: { name: string; type: string }[] = [];
const EMPTY_GROUP_BY_COLUMNS: string[] = [];
const EMPTY_AGGREGATIONS: AggregationConfig[] = [];

function isNumericType(type: string): boolean {
  return /int|float|double|decimal|numeric|real|bigint|smallint|tinyint/i.test(type);
}

function requiresNumericColumn(fn?: AggregationConfig["function"]): boolean {
  return Boolean(fn && fn !== "COUNT");
}

export default function GroupNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as GroupConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const executeDirty = useDagStore((s) => s.executeDirty);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((s) => upstreamIds[0] ? s.nodes[upstreamIds[0]] : undefined);
  const availableColumns = upstreamNode?.result?.columns ?? EMPTY_COLUMNS;
  const previewResult = node.result ?? upstreamNode?.result ?? null;
  const columnTypeByName = useMemo(
    () => new Map(availableColumns.map((column) => [column.name, column.type])),
    [availableColumns]
  );
  const groupByColumns = config.groupByColumns ?? EMPTY_GROUP_BY_COLUMNS;
  const aggregations = config.aggregations ?? EMPTY_AGGREGATIONS;
  const validAggregationCount = aggregations.filter((agg) => agg.function && agg.column).length;
  const hasPartialAggregation = aggregations.some(
    (agg) => Boolean(agg.function || agg.column) && !(agg.function && agg.column)
  );
  const displayAggregations = aggregations.length > 0 ? aggregations : [{}];
  const hasOperation = groupByColumns.length > 0 || validAggregationCount > 0;
  const currentVersion = config.configVersion ?? 0;
  const lastRunVersion = config.lastRunVersion ?? 0;
  const hasPendingChanges = hasOperation && lastRunVersion < currentVersion;

  const updateGroupConfig = useCallback((patch: Partial<GroupConfig>) => {
    updateNodeConfig(
      node.id,
      {
        ...patch,
        configVersion: currentVersion + 1,
      } as Partial<GroupConfig>,
      { autoExecute: false }
    );
  }, [currentVersion, node.id, updateNodeConfig]);

  useEffect(() => {
    if (aggregations.length === 0 || availableColumns.length === 0) return;

    const normalizedAggregations = aggregations.map((aggregation) => {
      if (
        aggregation.column &&
        requiresNumericColumn(aggregation.function) &&
        !isNumericType(columnTypeByName.get(aggregation.column) || "")
      ) {
        return {
          ...aggregation,
          function: undefined,
        };
      }

      return aggregation;
    });

    const changed = normalizedAggregations.some(
      (aggregation, index) =>
        aggregation.function !== aggregations[index]?.function ||
        aggregation.column !== aggregations[index]?.column ||
        aggregation.alias !== aggregations[index]?.alias
    );

    if (changed) {
      updateGroupConfig({ aggregations: normalizedAggregations });
    }
  }, [aggregations, availableColumns.length, columnTypeByName, updateGroupConfig]);

  useEffect(() => {
    if (!hasOperation || currentVersion === lastRunVersion) return;
    updateNodeConfig(
      node.id,
      { lastRunVersion: currentVersion } as Partial<GroupConfig>,
      { autoExecute: false }
    );
    void executeDirty(node.id);
  }, [currentVersion, executeDirty, hasOperation, lastRunVersion, node.id, updateNodeConfig]);

  const handleGroupByChange = (col: string, checked: boolean) => {
    const newCols = checked
      ? [...groupByColumns, col]
      : groupByColumns.filter((c) => c !== col);
    updateGroupConfig({ groupByColumns: newCols });
  };

  const handleAddAggregation = () => {
    const aggs = [...aggregations];
    aggs.push({});
    updateGroupConfig({ aggregations: aggs });
  };

  const handleUpdateAgg = (index: number, patch: Partial<AggregationConfig>) => {
    const aggs = aggregations.length > 0 ? [...aggregations] : [{}];
    const nextAgg = { ...aggs[index], ...patch };

    if (
      nextAgg.column &&
      requiresNumericColumn(nextAgg.function) &&
      !isNumericType(columnTypeByName.get(nextAgg.column) || "")
    ) {
      nextAgg.function = undefined;
    }

    aggs[index] = nextAgg;
    updateGroupConfig({ aggregations: aggs });
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const focusAfterRemoveRef = useRef<number | null>(null);

  const handleRemoveAgg = (index: number) => {
    const aggs = aggregations.filter((_, i) => i !== index);
    focusAfterRemoveRef.current = index;
    updateGroupConfig({ aggregations: aggs });
  };

  // The focused X button disappears with its row: focus the next row's X, or the "add summary" button.
  useEffect(() => {
    const index = focusAfterRemoveRef.current;
    if (index === null) return;
    focusAfterRemoveRef.current = null;
    const removeButtons = rootRef.current?.querySelectorAll<HTMLElement>("[data-remove-row]") ?? [];
    const target = removeButtons[Math.min(index, removeButtons.length - 1)]
      ?? rootRef.current?.querySelector<HTMLElement>("[data-add-row]");
    target?.focus({ preventScroll: true });
  }, [aggregations.length]);

  if (availableColumns.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-xs text-ink-muted">
        <LuSigma className="h-7 w-7" />
        {t("nodes.empty.connectInput")}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`flex min-h-0 flex-col gap-3 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <NodeIntroHeader
        nodeType="group"
        step={1}
        title={t("nodes.group.groupByTitle")}
        description={t("nodes.group.groupByDescription")}
        meta={groupByColumns.length > 0 ? tp("nodes.group.groupsSelected", groupByColumns.length) : t("nodes.group.optional")}
      >
        <div role="group" aria-label={t("nodes.group.columnsGroup")} className="mt-2 flex flex-wrap gap-1">
          {availableColumns.map((col) => (
            <label key={col.name} className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs cursor-pointer hover:bg-slate-100">
              <input
                type="checkbox"
                checked={groupByColumns.includes(col.name)}
                onChange={(e) => handleGroupByChange(col.name, e.target.checked)}
                className="accent-accent-strong"
              />
              {col.name}
            </label>
          ))}
        </div>
        {groupByColumns.length === 0 && (
          <div className="mt-2 text-[10px] text-ink-muted">
            {t("nodes.group.wholeTable")}
          </div>
        )}
      </NodeIntroHeader>

      <NodeIntroHeader
        nodeType="group"
        step={2}
        title={t("nodes.group.summarizeTitle")}
        description={t("nodes.group.summarizeDescription")}
        meta={validAggregationCount > 0 ? tp("nodes.group.summariesCount", validAggregationCount) : t("nodes.group.optional")}
      >
        {displayAggregations.map((agg, i) => {
          const selectedColumnType = agg.column ? columnTypeByName.get(agg.column) || "" : "";
          const selectedFunctionNeedsNumber = requiresNumericColumn(agg.function);
          const numericOnly = agg.column ? !isNumericType(selectedColumnType) : false;

          return (
            <div key={i} className="mt-1 flex items-center gap-1">
              <select
                aria-label={t("nodes.group.functionLabel", { n: i + 1 })}
                value={agg.function || ""}
                onChange={(e) => handleUpdateAgg(i, {
                  function: e.target.value ? (e.target.value as AggregationConfig["function"]) : undefined,
                })}
                className="rounded border border-border-strong bg-white px-1.5 py-1 text-xs"
              >
                <option value="">{t("nodes.group.selectFunction")}</option>
                {(["COUNT", "SUM", "AVG", "MIN", "MAX"] as const).map((fn) => (
                  <option
                    key={fn}
                    value={fn}
                    disabled={numericOnly && fn !== "COUNT"}
                  >
                    {t(`nodes.group.functions.${fn}`)}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("nodes.group.columnLabel", { n: i + 1 })}
                value={agg.column || ""}
                onChange={(e) => handleUpdateAgg(i, { column: e.target.value || undefined })}
                className="min-w-0 flex-1 rounded border border-border-strong bg-white px-1.5 py-1 text-xs"
              >
                <option value="">{t("nodes.group.selectColumn")}</option>
                {availableColumns.map((col) => (
                  <option
                    key={col.name}
                    value={col.name}
                    disabled={selectedFunctionNeedsNumber && !isNumericType(col.type)}
                  >
                    {col.name}
                  </option>
                ))}
              </select>
              <IconButton
                data-remove-row=""
                label={t("nodes.group.removeSummary", { n: i + 1 })}
                icon={LuX}
                size="sm"
                onClick={() => handleRemoveAgg(i)}
                className="text-danger-ink hover:text-red-800"
              />
            </div>
          );
        })}
        <button
          type="button"
          data-add-row=""
          onClick={handleAddAggregation}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-fuchsia-700 hover:text-fuchsia-900"
        >
          <LuPlus className="h-3 w-3" />
          {t("nodes.group.addSummary")}
        </button>
      </NodeIntroHeader>

      <div className="flex-shrink-0 text-[10px] text-ink-muted">
        {node.status === "error"
          ? t("nodes.status.seeError")
          : !hasOperation
            ? hasPartialAggregation
              ? t("nodes.group.status.incomplete")
              : t("nodes.group.status.nothingChosen")
            : hasPendingChanges
              ? t("nodes.status.applying")
              : hasPartialAggregation
                ? t("nodes.group.status.partial")
                : node.status === "success"
                  ? t("nodes.status.propagating")
                  : t("nodes.status.ready")}
      </div>

      {previewResult && (
        <TablePreview
          result={previewResult}
          maxRows={expandTablePreview ? 20 : INITIAL_TABLE_VISIBLE_ROWS}
          fillAvailableHeight={expandTablePreview}
        />
      )}
    </div>
  );
}
