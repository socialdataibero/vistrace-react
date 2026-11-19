"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { LuArrowDown, LuArrowUp, LuX } from "react-icons/lu";
import { v4 as uuidv4 } from "uuid";
import IconButton from "@/components/ui/IconButton";
import VisuallyHidden from "@/components/ui/VisuallyHidden";
import { t } from "@/i18n";
import {
  RADIO_MAX_OPTIONS,
  classifyColumnType,
  columnExclusionReason,
  controlLabel,
  createControl,
  defaultWidgetForKind,
  effectiveOnValue,
  encodeControl,
  isControlActive,
  isWidgetAllowedForKind,
  listFilterableColumns,
  reconfigureControl,
  resolveWidget,
  widgetsForKind,
  type ColumnKind,
  type FilterControl,
  type FilterWidget,
} from "@/lib/filterControls";
import type { ColumnInfo } from "@/types/nodes";
import { labelClass, noteClass, stopCanvasKeys } from "./shared";
import { getCachedColumnProfile, profileFromRows, useColumnProfile } from "./useColumnProfile";
import { useDraft } from "./useDraft";

export interface FilterEditorProps {
  nodeId: string;
  controls: FilterControl[];
  columns: readonly ColumnInfo[];
  upstreamSql: string | null;
  /** `upstreamResultVersion` of the upstream result (profile cache identity). */
  upstreamVersion: number;
  upstreamRows: readonly Record<string, unknown>[] | undefined;
  /** Upstream `totalRows`; the preview rows are complete when it does not exceed their length. */
  upstreamTotalRows: number | null;
  getControls: () => FilterControl[];
  commitControls: (next: FilterControl[]) => void;
  /** Card whose «Columna» should get focus when the editor opens («Elegir otra columna»). */
  focusColumnOf: string | null;
  onFocusHandled: () => void;
}

type PendingFocus =
  | { type: "label"; id: string }
  | { type: "move"; id: string; direction: "up" | "down" }
  | { type: "remove"; index: number };

/** Value of a quoted attribute selector. */
function attr(value: string): string {
  return value.replace(/["\\]/g, "\\$&");
}

const inputClass = "mt-0.5 min-h-6 w-full rounded border border-border-strong bg-white px-1.5 py-1 text-[11px] text-ink";

/**
 * Visible field label plus, for screen readers and voice control, which filter it belongs to: every card has
 * the same fields, so «Columna» alone would not say which one («Columna (filtro 2)»).
 */
function FieldLabel({ htmlFor, text, n }: { htmlFor: string; text: string; n: number }) {
  return (
    <label htmlFor={htmlFor} className={labelClass}>
      {text}{" "}
      <VisuallyHidden>{t("nodes.controls.ofFilter", { n })}</VisuallyHidden>
    </label>
  );
}

/** A text field committed on blur or Enter (texts never change the step's SQL). */
function TextField({
  id,
  label,
  n,
  value,
  placeholder,
  hint,
  onCommit,
}: {
  id: string;
  label: string;
  /** Number of the filter card, for the field's accessible name. */
  n: number;
  value: string;
  placeholder?: string;
  hint?: string;
  onCommit: (value: string) => void;
}) {
  const { draft, change, flush } = useDraft<string>({ committed: value, committedKey: value, onCommit });
  return (
    <div>
      <FieldLabel htmlFor={id} text={label} n={n} />
      <input
        id={id}
        type="text"
        value={draft}
        placeholder={placeholder}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => change(event.target.value, { delay: null })}
        onBlur={flush}
        onKeyDown={(event) => {
          stopCanvasKeys(event);
          if (event.key === "Enter") {
            event.preventDefault();
            flush();
          }
        }}
        className={inputClass}
      />
      {hint && <p id={`${id}-hint`} className={noteClass}>{hint}</p>}
    </div>
  );
}

function withText(control: FilterControl, key: "label" | "allLabel" | "suffix" | "onValue", value: string): FilterControl {
  const next: FilterControl = { ...control };
  if (value.trim() === "") delete next[key];
  else next[key] = value;
  return next;
}

function FilterCard({
  control,
  index,
  count,
  props,
  kindOf,
  distinctCountOf,
  onMove,
  onRemove,
  onReplace,
}: {
  control: FilterControl;
  index: number;
  count: number;
  props: FilterEditorProps;
  kindOf: (column: string) => ColumnKind | undefined;
  distinctCountOf: (column: string, kind: ColumnKind) => number | null;
  onMove: (index: number, direction: "up" | "down") => void;
  onRemove: (index: number) => void;
  onReplace: (id: string, index: number, next: FilterControl) => void;
}) {
  const n = index + 1;
  const kind = kindOf(control.column);
  const widget = resolveWidget(control);
  const filterable = listFilterableColumns(props.columns);
  const columnAvailable = filterable.some((column) => column.name === control.column);
  const widgets = kind ? widgetsForKind(kind) : [];
  const profile = useColumnProfile({
    upstreamSql: props.upstreamSql,
    upstreamVersion: props.upstreamVersion,
    upstreamRows: props.upstreamRows,
    column: control.column,
    kind: widget === "radio" ? kind : undefined,
  });
  const baseId = `vt-filter-edit-${props.nodeId}-${control.id}`;
  const label = controlLabel(control);

  const changeColumn = (column: string) => {
    const nextKind = kindOf(column);
    if (!nextKind) return;
    const keep = widget !== null && isWidgetAllowedForKind(widget, nextKind) ? widget : null;
    const nextWidget = keep ?? defaultWidgetForKind(nextKind, distinctCountOf(column, nextKind));
    const next = reconfigureControl(control, { column, widget: nextWidget ?? undefined });
    // A BOOLEAN column only takes "true" / "false": a switch value typed for a text column would be a DuckDB error.
    if (nextKind === "boolean") delete next.onValue;
    onReplace(control.id, index, next);
  };

  const changeOnValue = (value: string) => {
    const next = withText(control, "onValue", value);
    // A switch that is on keeps storing the value it activates.
    onReplace(control.id, index, isControlActive(control) ? encodeControl(next, { widget: "toggle", on: true }, kind) : next);
  };

  return (
    <li
      data-filter-card={control.id}
      aria-label={t("nodes.controls.cardLabel", { n, label })}
      className="space-y-1.5 rounded-lg border border-slate-200 p-2"
    >
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-ink">{t("nodes.controls.cardLabel", { n, label })}</span>
        <IconButton
          data-move-up={control.id}
          label={t("nodes.controls.moveUp", { n })}
          icon={LuArrowUp}
          size="sm"
          aria-disabled={index === 0 ? true : undefined}
          onClick={() => index > 0 && onMove(index, "up")}
        />
        <IconButton
          data-move-down={control.id}
          label={t("nodes.controls.moveDown", { n })}
          icon={LuArrowDown}
          size="sm"
          aria-disabled={index === count - 1 ? true : undefined}
          onClick={() => index < count - 1 && onMove(index, "down")}
        />
        <IconButton
          data-remove-row=""
          label={t("nodes.controls.removeFilter", { n })}
          icon={LuX}
          size="sm"
          onClick={() => onRemove(index)}
          className="text-danger-ink"
        />
      </div>

      <TextField
        id={`${baseId}-label`}
        label={t("nodes.controls.fields.label")}
        n={n}
        value={control.label ?? ""}
        placeholder={control.column}
        onCommit={(value) => onReplace(control.id, index, withText(control, "label", value))}
      />

      <div>
        <FieldLabel htmlFor={`${baseId}-column`} text={t("nodes.controls.fields.column")} n={n} />
        <select
          id={`${baseId}-column`}
          data-column-select={control.id}
          value={control.column}
          onKeyDown={stopCanvasKeys}
          onChange={(event) => changeColumn(event.target.value)}
          className={inputClass}
        >
          {!columnAvailable && (
            <option value={control.column}>{t("nodes.controls.columnUnavailable", { column: control.column })}</option>
          )}
          {filterable.map((column) => (
            <option key={column.name} value={column.name}>{column.name}</option>
          ))}
        </select>
      </div>

      {widget !== null && (
        <div>
          <FieldLabel htmlFor={`${baseId}-widget`} text={t("nodes.controls.fields.widget")} n={n} />
          <select
            id={`${baseId}-widget`}
            value={widget}
            onKeyDown={stopCanvasKeys}
            onChange={(event) => onReplace(control.id, index, reconfigureControl(control, { widget: event.target.value as FilterWidget }))}
            className={inputClass}
          >
            {!widgets.includes(widget) && (
              <option value={widget}>{t("nodes.controls.widgetUnavailable", { widget: t(`nodes.controls.widgets.${widget}`) })}</option>
            )}
            {widgets.map((option) => (
              <option key={option} value={option}>{t(`nodes.controls.widgets.${option}`)}</option>
            ))}
          </select>
          {widget === "radio" && profile.distinctCount !== null && profile.distinctCount > RADIO_MAX_OPTIONS && (
            <p className={noteClass}>{t("nodes.controls.hints.radioTooMany", { count: profile.distinctCount, max: RADIO_MAX_OPTIONS })}</p>
          )}
        </div>
      )}
      {widget === null && <p className={`${noteClass} text-warning-ink`}>{t("nodes.controls.unsupportedType")}</p>}

      {(widget === "select" || widget === "radio") && (
        <TextField
          id={`${baseId}-all`}
          label={t("nodes.controls.fields.allLabel")}
          n={n}
          value={control.allLabel ?? ""}
          placeholder={t("nodes.controls.all")}
          onCommit={(value) => onReplace(control.id, index, withText(control, "allLabel", value))}
        />
      )}
      {(widget === "atLeast" || widget === "atMost") && (
        <TextField
          id={`${baseId}-suffix`}
          label={t("nodes.controls.fields.suffix")}
          n={n}
          value={control.suffix ?? ""}
          onCommit={(value) => onReplace(control.id, index, withText(control, "suffix", value))}
        />
      )}
      {widget === "toggle" && kind === "boolean" && (
        // BOOLEAN columns only take "true" / "false" (shown as «Sí» / «No»): no free text here.
        <div>
          <FieldLabel htmlFor={`${baseId}-on`} text={t("nodes.controls.fields.onValue")} n={n} />
          <select
            id={`${baseId}-on`}
            value={effectiveOnValue(control, kind) ?? "true"}
            aria-describedby={`${baseId}-on-hint`}
            onKeyDown={stopCanvasKeys}
            onChange={(event) => changeOnValue(event.target.value)}
            className={inputClass}
          >
            <option value="true">{t("nodes.controls.yes")}</option>
            <option value="false">{t("nodes.controls.no")}</option>
          </select>
          <p id={`${baseId}-on-hint`} className={noteClass}>{t("nodes.controls.hints.onValueBoolean")}</p>
        </div>
      )}
      {widget === "toggle" && kind !== "boolean" && (
        <TextField
          id={`${baseId}-on`}
          label={t("nodes.controls.fields.onValue")}
          n={n}
          value={control.onValue ?? ""}
          hint={t("nodes.controls.hints.onValueRequired")}
          onCommit={changeOnValue}
        />
      )}
    </li>
  );
}

/** «Configurar»: one card per filter, «Agregar filtro» at the end. Focus follows the moved / removed card. */
export default function FilterEditor(props: FilterEditorProps) {
  const { columns, controls, getControls, commitControls } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<PendingFocus | null>(null);
  const filterable = listFilterableColumns(columns);
  const kinds = new Map(columns.map((column) => [column.name, classifyColumnType(column.type)] as const));
  const kindOf = (column: string) => kinds.get(column);
  const used = new Set(controls.map((control) => control.column));
  const candidate = filterable.find((column) => !used.has(column.name)) ?? filterable[0];

  // Warm the cache for the column «Agregar filtro» will use, so its default widget can use the distinct count.
  useColumnProfile({
    upstreamSql: props.upstreamSql,
    upstreamVersion: props.upstreamVersion,
    upstreamRows: props.upstreamRows,
    column: candidate?.name ?? "",
    kind: candidate?.kind,
  });

  const distinctCountOf = (column: string, kind: ColumnKind): number | null => {
    const cached = getCachedColumnProfile(props.upstreamSql, column, kind, props.upstreamVersion);
    if (cached) return cached.distinctCount;
    const rows = props.upstreamRows ?? [];
    const complete = props.upstreamTotalRows !== null && props.upstreamTotalRows > 0 && props.upstreamTotalRows <= rows.length;
    return complete ? profileFromRows(rows, column, kind).distinctCount : null;
  };

  const replace = (id: string, index: number, next: FilterControl) => {
    const current = getControls();
    const at = current[index]?.id === id ? index : current.findIndex((control) => control.id === id);
    if (at < 0) return;
    const list = [...current];
    list[at] = next;
    commitControls(list);
  };

  const move = (index: number, direction: "up" | "down") => {
    const current = getControls();
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= current.length) return;
    const list = [...current];
    [list[index], list[target]] = [list[target], list[index]];
    pendingFocusRef.current = { type: "move", id: current[index].id, direction };
    commitControls(list);
  };

  const remove = (index: number) => {
    const current = getControls();
    pendingFocusRef.current = { type: "remove", index };
    commitControls(current.filter((_, i) => i !== index));
  };

  const add = () => {
    if (!candidate) return;
    const widget = defaultWidgetForKind(candidate.kind, distinctCountOf(candidate.name, candidate.kind));
    if (!widget) return;
    const control = createControl(uuidv4(), candidate.name, widget);
    pendingFocusRef.current = { type: "label", id: control.id };
    commitControls([...getControls(), control]);
  };

  useLayoutEffect(() => {
    const pending = pendingFocusRef.current;
    const root = rootRef.current;
    if (!pending || !root) return;
    pendingFocusRef.current = null;
    let target: HTMLElement | null = null;
    if (pending.type === "label") {
      target = root.querySelector<HTMLElement>(`[data-filter-card="${attr(pending.id)}"] input[type="text"]`);
    } else if (pending.type === "move") {
      const attribute = pending.direction === "up" ? "data-move-up" : "data-move-down";
      target = root.querySelector<HTMLElement>(`[${attribute}="${attr(pending.id)}"]`);
    } else {
      const removeButtons = root.querySelectorAll<HTMLElement>("[data-remove-row]");
      target = removeButtons[pending.index] ?? root.querySelector<HTMLElement>("[data-add-row]");
    }
    target?.focus({ preventScroll: true });
  }, [controls]);

  const { focusColumnOf, onFocusHandled } = props;
  useEffect(() => {
    if (!focusColumnOf) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-column-select="${attr(focusColumnOf)}"]`)?.focus({ preventScroll: true });
    onFocusHandled();
  }, [focusColumnOf, onFocusHandled]);

  const quoted = columns.filter((column) => columnExclusionReason(column) === "quoteInName").map((column) => column.name);
  const unsupported = columns.filter((column) => columnExclusionReason(column) === "unsupportedType").map((column) => column.name);

  return (
    <div ref={rootRef} className="flex flex-col gap-2">
      {controls.length === 0 && <p className={noteClass}>{t("nodes.controls.intro")}</p>}
      {filterable.length === 0 && <p className={`${noteClass} text-warning-ink`}>{t("nodes.controls.noFilterableColumns")}</p>}
      {controls.length > 0 && (
        <ol aria-label={t("nodes.controls.listLabel")} className="m-0 flex list-none flex-col gap-2 p-0">
          {controls.map((control, index) => (
            <FilterCard
              key={control.id || index}
              control={control}
              index={index}
              count={controls.length}
              props={props}
              kindOf={kindOf}
              distinctCountOf={distinctCountOf}
              onMove={move}
              onRemove={remove}
              onReplace={replace}
            />
          ))}
        </ol>
      )}
      <button
        type="button"
        data-add-row=""
        disabled={!candidate}
        onClick={add}
        className="min-h-6 rounded border border-border-strong px-2 py-1 text-[11px] font-medium text-ink-secondary hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {t("nodes.controls.addFilter")}
      </button>
      {quoted.length > 0 && <p className={noteClass}>{t("nodes.controls.excluded.quote", { columns: quoted.join(", ") })}</p>}
      {unsupported.length > 0 && <p className={noteClass}>{t("nodes.controls.excluded.type", { columns: unsupported.join(", ") })}</p>}
    </div>
  );
}
