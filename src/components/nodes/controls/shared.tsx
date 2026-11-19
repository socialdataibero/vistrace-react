"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { t } from "@/i18n";
import { formatNumber } from "@/i18n/format";
import {
  OPTIONS_LIMIT,
  decodeControl,
  emptyWidgetState,
  parseNumberInput,
  type ColumnKind,
  type FilterControl,
  type FilterWidget,
  type WidgetState,
} from "@/lib/filterControls";
import type { ColumnProfile } from "./useColumnProfile";

/** Props every widget of the bar receives. */
export interface WidgetProps {
  control: FilterControl;
  widget: FilterWidget;
  kind: ColumnKind;
  profile: ColumnProfile;
  /** Text before the control (label, or the column name). */
  label: string;
  /** Base id for the inputs of this item. */
  inputId: string;
  onCommit: (state: WidgetState) => void;
  onPendingChange: (pending: boolean) => void;
}

export const fieldClass =
  "min-h-6 w-full rounded border border-border-strong bg-white px-1.5 py-1 text-[11px] text-ink @min-[26rem]:w-auto";
export const labelClass = "text-[11px] font-medium text-ink-secondary";
export const noteClass = "text-[10px] leading-snug text-ink-muted";
export const errorClass = "text-[10px] leading-snug text-danger-ink";
/** Narrow body: label above, control full width. Wide body (container query): inline like a filter bar. */
export const itemClass =
  "flex w-full min-w-0 flex-col gap-1 @min-[26rem]:w-auto @min-[26rem]:max-w-full @min-[26rem]:flex-row @min-[26rem]:flex-wrap @min-[26rem]:items-center @min-[26rem]:gap-x-2";
export const textButtonClass =
  "inline-flex min-h-6 items-center justify-center rounded border border-border-strong bg-white px-2 py-0.5 text-[11px] text-ink-secondary hover:bg-slate-50";

/** True when two number texts hold the same finite number ("1.0" and "1"): the draft is kept as typed. */
export function sameNumberText(draft: string, stored: string): boolean {
  const parsed = parseNumberInput(draft);
  return parsed !== null && parsed === parseNumberInput(stored);
}

/** The stored state of a control as the widget shows it (empty state when it cannot be decoded). */
export function committedState(control: FilterControl, widget: FilterWidget, kind: ColumnKind | undefined): WidgetState {
  const decoded = decodeControl(control, kind);
  return decoded && decoded.widget === widget ? decoded : emptyWidgetState(widget);
}

/** How an option value reads: «Sí» / «No» on boolean columns, the text itself otherwise. */
export function optionText(value: string, kind: ColumnKind | undefined): string {
  if (kind === "boolean") {
    if (value === "true") return t("nodes.controls.yes");
    if (value === "false") return t("nodes.controls.no");
  }
  return value;
}

const CANVAS_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "Delete", "Backspace"]);

/** Keeps keys the canvas would also act on (arrows, Delete/Backspace…) inside the focused field. */
export function stopCanvasKeys(event: KeyboardEvent) {
  if (CANVAS_KEYS.has(event.key)) event.stopPropagation();
}

/** Notes under a list of options: loading, sample fallback, truncated list. */
export function OptionsNotes({ profile, id }: { profile: ColumnProfile; id?: string }) {
  const notes: ReactNode[] = [];
  if (profile.loading) notes.push(<span key="loading">{t("nodes.controls.options.loading")}</span>);
  if (!profile.loading && profile.source === "sample" && profile.sampleSize !== null) {
    notes.push(<span key="sample">{t("nodes.controls.options.sample", { count: profile.sampleSize })}</span>);
  }
  if (!profile.loading && profile.truncated) {
    notes.push(
      <span key="truncated">
        {t("nodes.controls.options.truncated", {
          shown: profile.options.length || OPTIONS_LIMIT,
          total: profile.distinctCount ?? profile.options.length,
        })}
      </span>
    );
  }
  if (notes.length === 0) return null;
  return (
    <p id={id} className={`${noteClass} flex w-full flex-col`}>
      {notes}
    </p>
  );
}

/**
 * A number of a filter, through the es-MX format helpers: exact decimals, and thousands separators only from
 * 10,000 so years read «1990», not «1,990».
 */
export function displayNumber(value: number): string {
  return formatNumber(value, { maximumFractionDigits: 10, useGrouping: Math.abs(value) >= 10000 });
}

/** A bound or a value shown to people. */
export function displayValue(value: number | string): string {
  return typeof value === "number" ? displayNumber(value) : value;
}
