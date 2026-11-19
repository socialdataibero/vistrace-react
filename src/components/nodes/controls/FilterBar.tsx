"use client";

import type { ReactNode } from "react";
import { LuX } from "react-icons/lu";
import IconButton from "@/components/ui/IconButton";
import { t } from "@/i18n";
import {
  controlLabel,
  isWidgetAllowedForKind,
  resolveWidget,
  type ColumnKind,
  type FilterControl,
  type FilterWidget,
  type WidgetState,
} from "@/lib/filterControls";
import { itemClass, labelClass, noteClass, textButtonClass, type WidgetProps } from "./shared";
import { useColumnProfile } from "./useColumnProfile";
import { CheckboxFilter, RadioFilter, SelectFilter } from "./widgets/ChoiceFilter";
import { NumberFilter } from "./widgets/NumberFilter";
import { DateRangeFilter, RangeFilter } from "./widgets/RangeFilter";
import { SearchFilter, ToggleFilter } from "./widgets/ToggleSearchFilter";

export interface FilterBarProps {
  nodeId: string;
  controls: FilterControl[];
  /** Kind of each upstream column by name (unsupported kinds included). */
  columnKinds: ReadonlyMap<string, ColumnKind>;
  upstreamSql: string | null;
  /** `upstreamResultVersion` of the upstream result (profile cache identity). */
  upstreamVersion: number;
  upstreamRows: readonly Record<string, unknown>[] | undefined;
  onCommitState: (controlId: string, index: number, state: WidgetState, kind: ColumnKind) => void;
  onRemove: (controlId: string, index: number) => void;
  onChooseColumn: (controlId: string) => void;
  onPendingChange: (controlId: string, pending: boolean) => void;
}

function WidgetFor(props: WidgetProps) {
  switch (props.widget) {
    case "select":
      return <SelectFilter {...props} />;
    case "radio":
      return <RadioFilter {...props} />;
    case "checkbox":
      return <CheckboxFilter {...props} />;
    case "toggle":
      return <ToggleFilter {...props} />;
    case "search":
      return <SearchFilter {...props} />;
    case "atLeast":
    case "atMost":
      return <NumberFilter {...props} />;
    case "range":
      return <RangeFilter {...props} />;
    case "dateRange":
      return <DateRangeFilter {...props} />;
  }
}

function ProblemItem({ label, message, actions }: { label: string; message: string; actions: ReactNode }) {
  return (
    <div className={`${itemClass} rounded border border-dashed border-border-strong px-2 py-1`}>
      <span className={labelClass}>{label}</span>
      <p className={`${noteClass} text-warning-ink`}>{message}</p>
      <span className="inline-flex flex-wrap items-center gap-1">{actions}</span>
    </div>
  );
}

function FilterItem({
  control,
  index,
  props,
}: {
  control: FilterControl;
  index: number;
  props: FilterBarProps;
}) {
  const kind = props.columnKinds.get(control.column);
  const widget: FilterWidget | null = resolveWidget(control);
  const profile = useColumnProfile({
    upstreamSql: props.upstreamSql,
    upstreamVersion: props.upstreamVersion,
    upstreamRows: props.upstreamRows,
    column: control.column,
    kind: widget === null ? undefined : kind,
  });
  const label = controlLabel(control);
  const removeButton = (
    <IconButton
      label={t("nodes.controls.removeFilter", { n: index + 1 })}
      icon={LuX}
      size="sm"
      onClick={() => props.onRemove(control.id, index)}
      className="text-danger-ink"
    />
  );

  if (widget === null) {
    return <ProblemItem label={label || t("nodes.controls.unsupportedType")} message={t("nodes.controls.unsupportedType")} actions={removeButton} />;
  }
  if (kind === undefined) {
    return (
      <ProblemItem
        label={label}
        message={t("nodes.controls.missingColumn.message", { column: control.column })}
        actions={
          <>
            <button type="button" className={textButtonClass} onClick={() => props.onChooseColumn(control.id)}>
              {t("nodes.controls.missingColumn.choose")}
            </button>
            {removeButton}
          </>
        }
      />
    );
  }
  if (!isWidgetAllowedForKind(widget, kind)) {
    return (
      <ProblemItem
        label={label}
        message={t("nodes.controls.incompatible", { widget: t(`nodes.controls.widgets.${widget}`), column: control.column })}
        actions={
          <>
            <button type="button" className={textButtonClass} onClick={() => props.onChooseColumn(control.id)}>
              {t("nodes.controls.goToConfigure")}
            </button>
            {removeButton}
          </>
        }
      />
    );
  }
  return (
    <WidgetFor
      control={control}
      widget={widget}
      kind={kind}
      profile={profile}
      label={label}
      inputId={`vt-filter-${props.nodeId}-${control.id}`}
      onCommit={(state) => props.onCommitState(control.id, index, state, kind)}
      onPendingChange={(pending) => props.onPendingChange(control.id, pending)}
    />
  );
}

/** «Usar filtros»: one wrapping bar, each item `Etiqueta [control]`. */
export default function FilterBar(props: FilterBarProps) {
  return (
    <div role="group" aria-label={t("nodes.controls.bar.label")} data-filter-bar="" className="flex flex-wrap items-start gap-x-4 gap-y-2">
      {props.controls.map((control, index) => (
        <FilterItem key={control.id || index} control={control} index={index} props={props} />
      ))}
    </div>
  );
}
