"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { LuFilter, LuX } from "react-icons/lu";
import IconButton from "@/components/ui/IconButton";
import { t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { ControlsConfig, ControlDefinition } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import { v4 as uuidv4 } from "uuid";
import { INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import TablePreview from "./shared/TablePreview";
import NodeIntroHeader from "./shared/NodeIntroHeader";

interface Props {
  node: DAGNode;
  expandTablePreview?: boolean;
}

const EMPTY_COLUMNS: { name: string; type: string }[] = [];
const EMPTY_CONTROLS: ControlDefinition[] = [];

function getFilterTypeLabel(type: ControlDefinition["type"]): string {
  return t(`nodes.controls.types.${type}`);
}

function isControlComplete(control: ControlDefinition): boolean {
  if (!control.column) return false;

  switch (control.type) {
    case "dropdown":
    case "text":
      return String(control.value ?? "").trim().length > 0;
    case "slider":
      if (Array.isArray(control.value)) {
        return control.value.length === 2 && control.value.every((value) => value !== undefined && value !== null && value !== "");
      }
      return control.value !== undefined && control.value !== null && control.value !== "";
    case "date":
      if (Array.isArray(control.value)) {
        return control.value.length === 2 && control.value.every((value) => String(value ?? "").trim().length > 0);
      }
      return String(control.value ?? "").trim().length > 0;
  }
}

export default function ControlsNodeBody({ node, expandTablePreview = false }: Props) {
  const config = node.config as ControlsConfig;
  const updateNodeConfig = useDagStore((s) => s.updateNodeConfig);
  const executeDirty = useDagStore((s) => s.executeDirty);
  const upstreamIds = useDagStore((s) => s.getUpstreamNodeIds(node.id));
  const upstreamNode = useDagStore((s) => upstreamIds[0] ? s.nodes[upstreamIds[0]] : undefined);
  const availableColumns = upstreamNode?.result?.columns ?? EMPTY_COLUMNS;
  const previewResult = node.result ?? upstreamNode?.result ?? null;
  const controls = config.controls ?? EMPTY_CONTROLS;
  const validFilterCount = useMemo(
    () => controls.filter((control) => isControlComplete(control)).length,
    [controls]
  );
  const completedControlsSignature = useMemo(
    () =>
      JSON.stringify(
        controls
          .filter((control) => isControlComplete(control))
          .map((control) => ({
            id: control.id,
            type: control.type,
            column: control.column,
            value: control.value,
          }))
      ),
    [controls]
  );
  const hasPendingFilters = validFilterCount > 0 && node.status !== "success";

  useEffect(() => {
    if (validFilterCount === 0) return;
    void executeDirty(node.id);
  }, [completedControlsSignature, executeDirty, node.id, validFilterCount]);

  const updateControlsConfig = (nextControls: ControlDefinition[]) => {
    updateNodeConfig(node.id, { controls: nextControls } as Partial<ControlsConfig>, { autoExecute: false });
  };

  const handleAddControl = (type: ControlDefinition["type"]) => {
    const nextControls = [...controls];
    nextControls.push({
      id: uuidv4(),
      type,
      column: availableColumns[0]?.name || "",
      value: undefined,
    });
    updateControlsConfig(nextControls);
  };

  const handleUpdateControl = (index: number, patch: Partial<ControlDefinition>) => {
    const nextControls = [...controls];
    nextControls[index] = { ...nextControls[index], ...patch };
    updateControlsConfig(nextControls);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const focusAfterRemoveRef = useRef<number | null>(null);

  const handleRemoveControl = (index: number) => {
    const nextControls = controls.filter((_, i) => i !== index);
    focusAfterRemoveRef.current = index;
    updateControlsConfig(nextControls);
  };

  // The focused X button disappears with its row: focus the next row's X, or the "add filter" button.
  useEffect(() => {
    const index = focusAfterRemoveRef.current;
    if (index === null) return;
    focusAfterRemoveRef.current = null;
    const removeButtons = rootRef.current?.querySelectorAll<HTMLElement>("[data-remove-row]") ?? [];
    const target = removeButtons[Math.min(index, removeButtons.length - 1)]
      ?? rootRef.current?.querySelector<HTMLElement>("[data-add-row]");
    target?.focus({ preventScroll: true });
  }, [controls.length]);

  if (availableColumns.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-xs text-ink-muted">
        <LuFilter className="h-7 w-7" />
        {t("nodes.empty.connectInput")}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`flex min-h-0 flex-col gap-3 no-drag ${expandTablePreview ? "h-full" : ""}`}>
      <NodeIntroHeader nodeType="controls" title={t("nodes.controls.title")} description={t("nodes.controls.description")} />

      {/* Controls list */}
      {controls.map((ctrl, i) => (
        <div key={ctrl.id} className="rounded-lg border border-slate-200 p-2 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-ink-muted uppercase">{getFilterTypeLabel(ctrl.type)}</span>
            <IconButton
              data-remove-row=""
              label={t("nodes.controls.removeFilter", { n: i + 1 })}
              icon={LuX}
              size="sm"
              onClick={() => handleRemoveControl(i)}
              className="ml-auto text-danger-ink hover:text-red-800"
            />
          </div>
          <select
            aria-label={t("nodes.controls.columnLabel", { n: i + 1 })}
            value={ctrl.column}
            onChange={(e) => handleUpdateControl(i, { column: e.target.value })}
            className="w-full rounded border border-border-strong bg-white px-2 py-1 text-xs"
          >
            {availableColumns.map((col) => (
              <option key={col.name} value={col.name}>{col.name}</option>
            ))}
          </select>
          {ctrl.type === "text" && (
            <input
              type="text"
              aria-label={t("nodes.controls.valueLabel", { n: i + 1 })}
              placeholder={t("nodes.controls.containsPlaceholder")}
              value={String(ctrl.value || "")}
              onChange={(e) => handleUpdateControl(i, { value: e.target.value })}
              className="w-full rounded border border-border-strong bg-white px-2 py-1 text-xs"
            />
          )}
          {ctrl.type === "dropdown" && (
            <select
              aria-label={t("nodes.controls.valueLabel", { n: i + 1 })}
              value={String(ctrl.value || "")}
              onChange={(e) => handleUpdateControl(i, { value: e.target.value })}
              className="w-full rounded border border-border-strong bg-white px-2 py-1 text-xs"
            >
              <option value="">{t("nodes.controls.selectValue")}</option>
              {(() => {
                const colData = upstreamNode?.result?.rows || [];
                const uniqueVals = [...new Set(colData.map((r) => String(r[ctrl.column] ?? "")))].filter(Boolean).slice(0, 100);
                return uniqueVals.map((v) => <option key={v} value={v}>{v}</option>);
              })()}
            </select>
          )}
          {ctrl.type === "slider" && (
            <input
              type="range"
              aria-label={t("nodes.controls.valueLabel", { n: i + 1 })}
              min={ctrl.min || 0}
              max={ctrl.max || 100}
              value={Number(ctrl.value || 50)}
              onChange={(e) => handleUpdateControl(i, { value: Number(e.target.value) })}
              className="w-full accent-accent-strong"
            />
          )}
        </div>
      ))}

      {/* Add control buttons */}
      <div className="flex flex-shrink-0 gap-1">
        {(["dropdown", "text", "slider"] as ControlDefinition["type"][]).map((type) => (
          <button
            key={type}
            data-add-row=""
            type="button"
            onClick={() => handleAddControl(type)}
            className="flex-1 rounded border border-border-strong px-2 py-1 text-[10px] text-ink-secondary hover:bg-slate-50"
          >
            {t("nodes.controls.addFilter", { type: getFilterTypeLabel(type) })}
          </button>
        ))}
      </div>

      <div className="flex-shrink-0 text-[10px] text-ink-muted">
        {node.status === "error"
          ? t("nodes.status.seeError")
          : validFilterCount === 0
            ? t("nodes.controls.status.incomplete")
            : hasPendingFilters
              ? t("nodes.controls.status.applying")
              : t("nodes.controls.status.applied")}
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
