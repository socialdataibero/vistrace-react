"use client";

import { t } from "@/i18n";
import { effectiveOnValue } from "@/lib/filterControls";
import { committedState, errorClass, fieldClass, itemClass, labelClass, noteClass, optionText, stopCanvasKeys, type WidgetProps } from "../shared";
import { useDraft } from "../useDraft";

/** `toggle`: a checkbox with role="switch"; on stores `onValue`. Commits on change. */
export function ToggleFilter({ control, widget, kind, label, inputId, onCommit }: WidgetProps) {
  const state = committedState(control, widget, kind);
  const on = state.widget === "toggle" && state.on;
  const onValue = effectiveOnValue(control, kind);
  const hintId = `${inputId}-hint`;
  return (
    <div className={itemClass}>
      <label htmlFor={inputId} className={labelClass}>{label}</label>
      <span className="inline-flex min-h-6 items-center gap-1.5">
        <input
          id={inputId}
          type="checkbox"
          role="switch"
          checked={on}
          disabled={!on && onValue === null}
          aria-describedby={onValue === null ? hintId : undefined}
          onKeyDown={stopCanvasKeys}
          onChange={(event) => onCommit({ widget: "toggle", on: event.target.checked })}
          className="h-4 w-4 accent-accent-strong"
        />
        {onValue !== null && <span className="text-[11px] text-ink-muted">{optionText(onValue, kind)}</span>}
      </span>
      {onValue === null && <p id={hintId} className={`${errorClass} w-full`}>{t("nodes.controls.issues.missingOnValue")}</p>}
    </div>
  );
}

const SEARCH_DELAY_MS = 400;

/**
 * `search`: commits after a 400 ms pause, on Enter or on blur; Escape clears a non-empty box. The hint says
 * whether case counts (`caseInsensitive`, set in «Configurar»; typing here never changes it).
 */
export function SearchFilter({ control, widget, kind, label, inputId, onCommit, onPendingChange }: WidgetProps) {
  const state = committedState(control, widget, kind);
  const committed = state.widget === "search" ? state.text : "";
  const { draft, change, flush } = useDraft<string>({
    committed,
    committedKey: committed,
    onCommit: (text) => onCommit({ widget: "search", text }),
    onPendingChange,
    // The stored text is trimmed: keep "San " in the box while the person goes on typing.
    sameValue: (text, stored) => stored !== "" && text.trim() === stored,
  });
  const helpId = `${inputId}-help`;
  const hasWildcards = /[%_]/.test(draft);
  return (
    <div className={itemClass}>
      <label htmlFor={inputId} className={labelClass}>{label}</label>
      <input
        id={inputId}
        type="search"
        value={draft}
        aria-describedby={helpId}
        onChange={(event) => change(event.target.value, { delay: SEARCH_DELAY_MS })}
        onBlur={flush}
        onKeyDown={(event) => {
          stopCanvasKeys(event);
          if (event.key === "Enter") {
            event.preventDefault();
            flush();
          } else if (event.key === "Escape" && draft !== "") {
            event.preventDefault();
            event.stopPropagation();
            change("", { immediate: true });
          }
        }}
        className={fieldClass}
      />
      <p id={helpId} className={`${noteClass} flex w-full flex-col`}>
        <span>{t(control.caseInsensitive === true ? "nodes.controls.search.caseInsensitive" : "nodes.controls.search.caseSensitive")}</span>
        {hasWildcards && <span>{t("nodes.controls.search.wildcards")}</span>}
      </p>
    </div>
  );
}
