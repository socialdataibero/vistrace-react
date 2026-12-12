"use client";

import { useState } from "react";
import { t } from "@/i18n";
import {
  RANGE_SELECT_MAX_DISTINCT,
  dateEndStoredForOtherKind,
  getWidgetStateIssue,
  isExactIntegerOption,
  parseNumberInput,
  type WidgetState,
} from "@/lib/filterControls";
import {
  OptionsNotes,
  committedState,
  errorClass,
  fieldClass,
  itemClass,
  labelClass,
  noteClass,
  sameNumberText,
  stopCanvasKeys,
  type WidgetProps,
} from "../shared";
import { useDraft } from "../useDraft";
import { NUMBER_DELAY_MS } from "./NumberFilter";

interface Bounds {
  from: string;
  to: string;
}

function text(value: unknown): string {
  return typeof value === "number" ? String(value) : typeof value === "string" ? value : "";
}

const boundsKey = (bounds: Bounds) => `${bounds.from}\u0001${bounds.to}`;

/** The option string that holds `value` (so 1990 matches "1990"), or the text itself. */
function matchOption(options: readonly string[], value: string): string {
  const parsed = parseNumberInput(value);
  if (parsed === null) return value;
  return options.find((option) => parseNumberInput(option) === parsed) ?? value;
}

function useBoundsDraft(props: WidgetProps, toState: (bounds: Bounds) => WidgetState, committed: Bounds) {
  const { control, kind, onCommit, onPendingChange } = props;
  const hasIssue = (bounds: Bounds) => getWidgetStateIssue(control, toState(bounds), kind) !== null;
  const draft = useDraft<Bounds>({
    committed,
    committedKey: boundsKey(committed),
    onCommit: (bounds) => onCommit(toState(bounds)),
    onPendingChange,
    keepDraft: hasIssue,
    sameValue: (typed, stored) =>
      (["from", "to"] as const).every((side) => typed[side] === stored[side] || sameNumberText(typed[side], stored[side])),
  });
  const issue = !draft.pending ? getWidgetStateIssue(control, toState(draft.draft), kind) : null;
  // Chrome hands over "" for a half-typed number or date: remember which side, so it is not mistaken for a
  // cleared box (that would widen the range). Such a side is kept out of the stored filter.
  const [unfinished, setUnfinished] = useState<Record<keyof Bounds, boolean>>({ from: false, to: false });
  const anyUnfinished = unfinished.from || unfinished.to;
  const typeInto = (side: keyof Bounds, value: string, badInput: boolean, delay: number) => {
    const next = { ...unfinished, [side]: badInput };
    setUnfinished(next);
    const stillUnfinished = next.from || next.to;
    // While a side is half-typed, nothing is committed or left pending (a timer, or unmounting, would store
    // its "" and widen the range): the other side waits until both are finished.
    draft.change({ ...draft.draft, [side]: value }, { delay: stillUnfinished ? null : delay });
    if (stillUnfinished) draft.take();
  };
  // Undo or «Quitar filtros» replaced the stored range: the half-typed side is gone, so is its warning.
  const [seenKey, setSeenKey] = useState(boundsKey(committed));
  if (seenKey !== boundsKey(committed)) {
    setSeenKey(boundsKey(committed));
    if (anyUnfinished) setUnfinished({ from: false, to: false });
  }
  const flush = () => {
    if (anyUnfinished) draft.take();
    else draft.flush();
  };
  return { ...draft, flush, issue, unfinished, anyUnfinished, typeInto, setUnfinished };
}

function RangeFields({
  props,
  inputType,
  draft,
  onChange,
  onFlush,
  issueId,
  invalid,
  unfinished,
  extra,
}: {
  props: WidgetProps;
  inputType: "number" | "date";
  draft: Bounds;
  onChange: (side: keyof Bounds, value: string, badInput: boolean) => void;
  onFlush: () => void;
  issueId: string;
  invalid: boolean;
  unfinished?: Record<keyof Bounds, boolean>;
  extra?: { min?: string; max?: string; step?: number | "any" };
}) {
  const { inputId } = props;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {(["from", "to"] as const).map((side) => (
        <span key={side} className="inline-flex items-center gap-1">
          <label htmlFor={`${inputId}-${side}`} className="text-[11px] text-ink-secondary">
            {t(side === "from" ? "nodes.controls.from" : "nodes.controls.to")}
          </label>
          <input
            id={`${inputId}-${side}`}
            type={inputType}
            inputMode={inputType === "number" ? "decimal" : undefined}
            step={extra?.step}
            min={extra?.min}
            max={extra?.max}
            value={draft[side]}
            aria-invalid={invalid || unfinished?.[side] ? true : undefined}
            aria-describedby={issueId}
            onChange={(event) => onChange(side, event.target.value, event.target.validity?.badInput === true)}
            onBlur={onFlush}
            onKeyDown={(event) => {
              stopCanvasKeys(event);
              if (event.key === "Enter") {
                event.preventDefault();
                onFlush();
              }
            }}
            className={`${fieldClass} ${inputType === "number" ? "w-24 @min-[26rem]:w-24" : ""}`}
          />
        </span>
      ))}
    </span>
  );
}

/**
 * `range`: «Desde» / «Hasta». Integer columns with ≤ RANGE_SELECT_MAX_DISTINCT distinct values (known over all
 * the rows) use two selects of those values, first option «Sin límite», committing on change; otherwise two
 * number boxes committing after a pause, on Enter or on blur. A crossed range stores nothing and says why.
 */
export function RangeFilter(props: WidgetProps) {
  const { control, widget, kind, profile, label, inputId } = props;
  const state = committedState(control, widget, kind);
  const committed: Bounds = state.widget === "range" ? { from: text(state.from), to: text(state.to) } : { from: "", to: "" };
  const toState = (bounds: Bounds): WidgetState => ({ widget: "range", from: bounds.from, to: bounds.to });
  const { draft, change, flush, issue, unfinished, anyUnfinished, typeInto, setUnfinished } = useBoundsDraft(props, toState, committed);
  const issueId = `${inputId}-issue`;
  // Integers beyond 2^53 cannot be stored exactly (the stored bound is a number): never offer them as exact
  // choices, and say that typed bounds may be rounded.
  const inexact = kind === "integer" && !profile.loading && profile.options.some((option) => !isExactIntegerOption(option));
  const useSelects =
    kind === "integer" &&
    !inexact &&
    profile.source === "query" &&
    !profile.loading &&
    !profile.truncated &&
    profile.distinctCount !== null &&
    profile.distinctCount <= RANGE_SELECT_MAX_DISTINCT &&
    profile.options.length > 0;

  return (
    <fieldset className={`${itemClass} m-0 min-w-0 border-0 p-0`}>
      <legend className={`${labelClass} float-left mr-2 p-0`}>{label}</legend>
      {useSelects ? (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          {(["from", "to"] as const).map((side) => {
            const value = draft[side] === "" ? "" : matchOption(profile.options, draft[side]);
            const missing = value !== "" && !profile.options.includes(value);
            return (
              <span key={side} className="inline-flex items-center gap-1">
                <label htmlFor={`${inputId}-${side}`} className="text-[11px] text-ink-secondary">
                  {t(side === "from" ? "nodes.controls.from" : "nodes.controls.to")}
                </label>
                <select
                  id={`${inputId}-${side}`}
                  value={value}
                  aria-invalid={issue ? true : undefined}
                  aria-describedby={issueId}
                  onKeyDown={stopCanvasKeys}
                  onChange={(event) => {
                    setUnfinished({ from: false, to: false });
                    change({ ...draft, [side]: event.target.value }, { immediate: true });
                  }}
                  className={fieldClass}
                >
                  <option value="">{t("nodes.controls.noLimit")}</option>
                  {missing && <option value={value}>{t("nodes.controls.notInData", { value })}</option>}
                  {profile.options.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </span>
            );
          })}
        </span>
      ) : (
        <RangeFields
          props={props}
          inputType="number"
          draft={draft}
          invalid={issue !== null}
          unfinished={unfinished}
          issueId={issueId}
          extra={{ step: kind === "integer" ? 1 : "any" }}
          onChange={(side, value, badInput) => typeInto(side, value, badInput, NUMBER_DELAY_MS)}
          onFlush={flush}
        />
      )}
      <div id={issueId} className="w-full">
        {anyUnfinished ? (
          <p role="alert" className={errorClass}>{t("nodes.controls.issues.unfinishedNumber")}</p>
        ) : (
          issue && <p role="alert" className={errorClass}>{t(`nodes.controls.issues.${issue}`)}</p>
        )}
        {useSelects ? null : profile.loading ? <OptionsNotes profile={profile} /> : null}
        {inexact && <p className={noteClass}>{t("nodes.controls.number.inexact")}</p>}
      </div>
    </fieldset>
  );
}

const DATE_DELAY_MS = 600;

/** `dateRange`: two `<input type="date">` «Desde» / «Hasta», bounded by the data when known. */
export function DateRangeFilter(props: WidgetProps) {
  const { control, widget, kind, profile, label, inputId } = props;
  const state = committedState(control, widget, kind);
  const committed: Bounds = state.widget === "dateRange" ? { from: state.from ?? "", to: state.to ?? "" } : { from: "", to: "" };
  const toState = (bounds: Bounds): WidgetState => ({ widget: "dateRange", from: bounds.from, to: bounds.to });
  const { draft, flush, issue, unfinished, anyUnfinished, typeInto } = useBoundsDraft(props, toState, committed);
  const issueId = `${inputId}-issue`;
  return (
    <fieldset className={`${itemClass} m-0 min-w-0 border-0 p-0`}>
      <legend className={`${labelClass} float-left mr-2 p-0`}>{label}</legend>
      <RangeFields
        props={props}
        inputType="date"
        draft={draft}
        invalid={issue !== null}
        unfinished={unfinished}
        issueId={issueId}
        extra={{
          min: typeof profile.min === "string" ? profile.min : undefined,
          max: typeof profile.max === "string" ? profile.max : undefined,
        }}
        onChange={(side, value, badInput) => typeInto(side, value, badInput, DATE_DELAY_MS)}
        onFlush={flush}
      />
      <div id={issueId} className="w-full">
        {anyUnfinished ? (
          <p role="alert" className={errorClass}>{t("nodes.controls.issues.unfinishedDate")}</p>
        ) : (
          issue && <p role="alert" className={errorClass}>{t(`nodes.controls.issues.${issue}`)}</p>
        )}
        {dateEndStoredForOtherKind(control, kind) && <p className={`${noteClass} text-warning-ink`}>{t("nodes.controls.date.otherKind")}</p>}
      </div>
    </fieldset>
  );
}
