"use client";

import { useState } from "react";
import { t } from "@/i18n";
import { getWidgetStateIssue, parseNumberInput, type WidgetState } from "@/lib/filterControls";
import {
  committedState,
  displayNumber,
  displayValue,
  errorClass,
  fieldClass,
  itemClass,
  labelClass,
  noteClass,
  sameNumberText,
  stopCanvasKeys,
  textButtonClass,
  type WidgetProps,
} from "../shared";
import { useDraft } from "../useDraft";

export const NUMBER_DELAY_MS = 600;
export const SLIDER_DELAY_MS = 300;

function numberText(value: unknown): string {
  return typeof value === "number" ? String(value) : typeof value === "string" ? value : "";
}

/**
 * `atLeast` / `atMost`: a number box and a native slider bound to the same draft. The box commits after a
 * 600 ms pause, on Enter or on blur; the slider after 300 ms or on release (pointerup / keyup).
 */
export function NumberFilter({ control, widget, kind, profile, label, inputId, onCommit, onPendingChange }: WidgetProps) {
  const mode = widget === "atMost" ? "atMost" : "atLeast";
  const state = committedState(control, mode, kind);
  const committed = state.widget === mode ? numberText(state.value) : "";
  const toState = (text: string): WidgetState => ({ widget: mode, value: text });
  const hasIssue = (text: string) => getWidgetStateIssue(control, toState(text), kind) !== null;
  // Chrome hands over "" for a half-typed number («40e», «-»): remember it, so it is not mistaken for a cleared box.
  const [unfinished, setUnfinished] = useState(false);
  const { draft, change, flush, take, pending } = useDraft<string>({
    committed,
    committedKey: committed,
    onCommit: (text) => onCommit(toState(text)),
    onPendingChange,
    keepDraft: hasIssue,
    sameValue: sameNumberText,
  });

  const commitBox = () => {
    if (unfinished) take();
    else flush();
  };
  // Undo or «Quitar filtros» replaced the stored value: the half-typed box is gone, so is its warning.
  const [seenCommitted, setSeenCommitted] = useState(committed);
  if (seenCommitted !== committed) {
    setSeenCommitted(committed);
    if (unfinished) setUnfinished(false);
  }

  const parsed = parseNumberInput(draft);
  const min = typeof profile.min === "number" ? profile.min : null;
  const max = typeof profile.max === "number" ? profile.max : null;
  const hasExtent = min !== null && max !== null && min < max;
  const step = kind === "integer" ? 1 : "any";
  const sliderValue = parsed === null ? (mode === "atLeast" ? min : max) : Math.min(Math.max(parsed, min ?? parsed), max ?? parsed);
  const outOfRange = parsed !== null && min !== null && max !== null && (parsed < min || parsed > max);
  const issue = !pending && hasIssue(draft) ? getWidgetStateIssue(control, toState(draft), kind) : null;
  const notesId = `${inputId}-notes`;
  const suffix = control.suffix?.trim();
  const sliderShown = sliderValue ?? min;
  // What a screen reader says for the slider: the number as the bar writes it, plus the text after it.
  const sliderText =
    sliderShown === null ? undefined : suffix ? t("nodes.controls.sliderValueWithSuffix", { value: displayNumber(sliderShown), suffix }) : displayNumber(sliderShown);

  return (
    <div className={itemClass}>
      <label htmlFor={inputId} className={labelClass}>{label}</label>
      <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
        <input
          id={inputId}
          type="number"
          inputMode="decimal"
          step={step}
          value={draft}
          aria-invalid={issue || unfinished ? true : undefined}
          aria-describedby={notesId}
          onChange={(event) => {
            const badInput = event.target.validity?.badInput === true;
            setUnfinished(badInput);
            // A half-typed number is kept out of the stored filter: no timer, and blur / Enter drop it.
            change(event.target.value, badInput ? { delay: null } : { delay: NUMBER_DELAY_MS });
            // Nothing pending for a half-typed number: unmounting now must not commit its "" and clear the filter.
            if (badInput) take();
          }}
          onBlur={commitBox}
          onKeyDown={(event) => {
            stopCanvasKeys(event);
            if (event.key === "Enter") {
              event.preventDefault();
              commitBox();
            }
          }}
          className={`${fieldClass} w-24 @min-[26rem]:w-24`}
        />
        {suffix && <span className="text-[11px] text-ink-secondary">{suffix}</span>}
        {(draft !== "" || committed !== "") && (
          <button
            type="button"
            aria-label={t("nodes.controls.clearValue", { label })}
            onClick={() => {
              // This button disappears once the value is cleared: keep keyboard focus in the filter.
              document.getElementById(inputId)?.focus();
              setUnfinished(false);
              change("", { immediate: true });
            }}
            className={textButtonClass}
          >
            {t("nodes.controls.clear")}
          </button>
        )}
      </span>
      {hasExtent && (
        <input
          type="range"
          aria-label={t("nodes.controls.slider", { label })}
          min={min}
          max={max}
          step={step}
          value={sliderShown ?? undefined}
          aria-valuetext={sliderText}
          onChange={(event) => {
            setUnfinished(false);
            change(event.target.value, { delay: SLIDER_DELAY_MS });
          }}
          onPointerUp={flush}
          onKeyDown={stopCanvasKeys}
          onKeyUp={flush}
          className="min-h-6 w-full accent-accent-strong @min-[26rem]:w-32"
        />
      )}
      <div id={notesId} className="w-full">
        {unfinished ? (
          <p role="alert" className={errorClass}>{t("nodes.controls.issues.unfinishedNumber")}</p>
        ) : (
          issue && <p role="alert" className={errorClass}>{t(`nodes.controls.issues.${issue}`)}</p>
        )}
        {outOfRange && min !== null && max !== null && (
          <p className={noteClass}>{t("nodes.controls.number.outOfRange", { min: displayValue(min), max: displayValue(max) })}</p>
        )}
      </div>
    </div>
  );
}
