"use client";

import { t, tp } from "@/i18n";
import { CHECKBOX_INLINE_MAX, RADIO_MAX_OPTIONS, toggleCheckboxValue } from "@/lib/filterControls";
import {
  OptionsNotes,
  committedState,
  fieldClass,
  itemClass,
  labelClass,
  noteClass,
  optionText,
  stopCanvasKeys,
  textButtonClass,
  type WidgetProps,
} from "../shared";

function allText(props: WidgetProps): string {
  const custom = props.control.allLabel?.trim();
  return custom ? custom : t("nodes.controls.all");
}

/** The options to show: the data's, plus the stored value when the data no longer has it. */
function buildChoices(props: WidgetProps, value: string) {
  const { profile, kind } = props;
  const missing = value !== "" && !profile.options.includes(value);
  const choices = profile.options.map((option) => ({ value: option, text: optionText(option, kind) }));
  if (missing) {
    const shown = optionText(value, kind);
    choices.unshift({ value, text: profile.loading ? shown : t("nodes.controls.notInData", { value: shown }) });
  }
  return choices;
}

/** `select` (and `radio` with too many options): native select, first option = "all". Commits on change. */
export function SelectFilter(props: WidgetProps & { radioFallback?: boolean }) {
  const { control, widget, kind, profile, label, inputId, onCommit, radioFallback } = props;
  const state = committedState(control, widget, kind);
  const value = state.widget === "select" || state.widget === "radio" ? (state.value ?? "") : "";
  const choices = buildChoices(props, value);
  const notesId = `${inputId}-notes`;
  return (
    <div className={itemClass}>
      <label htmlFor={inputId} className={labelClass}>{label}</label>
      <select
        id={inputId}
        value={value}
        aria-describedby={notesId}
        onKeyDown={stopCanvasKeys}
        onChange={(event) => onCommit({ widget: widget === "radio" ? "radio" : "select", value: event.target.value || null })}
        className={fieldClass}
      >
        <option value="">{allText(props)}</option>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>{choice.text}</option>
        ))}
      </select>
      <div id={notesId} className="w-full">
        {radioFallback && <p className={noteClass}>{t("nodes.controls.options.radioFallback", { max: RADIO_MAX_OPTIONS })}</p>}
        <OptionsNotes profile={profile} />
      </div>
    </div>
  );
}

/** `radio`: native radios in a fieldset; the first one is "all". Falls back to a select above RADIO_MAX_OPTIONS. */
export function RadioFilter(props: WidgetProps) {
  const { control, widget, kind, profile, label, inputId, onCommit } = props;
  const state = committedState(control, widget, kind);
  const value = state.widget === "radio" || state.widget === "select" ? (state.value ?? "") : "";
  const choices = buildChoices(props, value);
  if (profile.options.length > RADIO_MAX_OPTIONS) return <SelectFilter {...props} radioFallback />;
  const all = [{ value: "", text: allText(props) }, ...choices];
  return (
    <fieldset className={`${itemClass} m-0 min-w-0 border-0 p-0`}>
      <legend className={`${labelClass} float-left mr-2 p-0`}>{label}</legend>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {all.map((choice, index) => {
          const id = `${inputId}-${index}`;
          return (
            <label key={choice.value || "__all"} htmlFor={id} className="inline-flex min-h-6 items-center gap-1 text-[11px] text-ink">
              <input
                id={id}
                type="radio"
                name={inputId}
                value={choice.value}
                checked={value === choice.value}
                onKeyDown={stopCanvasKeys}
                onChange={() => onCommit({ widget: "radio", value: choice.value || null })}
                className="accent-chosen-strong"
              />
              {choice.text}
            </label>
          );
        })}
      </div>
      <OptionsNotes profile={profile} />
    </fieldset>
  );
}

/**
 * `checkbox`: several values (the executor writes IN). A fieldset of native checkboxes, inline up to
 * CHECKBOX_INLINE_MAX items, otherwise in a box with its own scroll and a «{n} seleccionados» line. Every change
 * commits at once, values in the order of the list. A checked value missing from the data is listed first and
 * marked. Blank options are not offered: the executor ignores blank items.
 */
export function CheckboxFilter(props: WidgetProps) {
  const { control, widget, kind, profile, label, inputId, onCommit } = props;
  const state = committedState(control, widget, kind);
  const values = state.widget === "checkbox" ? state.values : [];
  const options = profile.options.filter((option) => option.trim().length > 0);
  const missing = values.filter((value) => !options.includes(value));
  const items = [
    ...missing.map((value) => {
      const shown = optionText(value, kind);
      return { value, text: profile.loading ? shown : t("nodes.controls.notInData", { value: shown }) };
    }),
    ...options.map((option) => ({ value: option, text: optionText(option, kind) })),
  ];
  const listed = items.map((item) => item.value);
  const checked = new Set(values);
  const scroll = items.length > CHECKBOX_INLINE_MAX;
  const boxId = (index: number) => `${inputId}-${index}`;

  const fieldsetId = `${inputId}-set`;
  const clear = () => {
    // The button disappears once nothing is checked: keep keyboard focus in the filter, on the first option
    // that stays listed (a value missing from the data is no longer listed once unchecked). With no data
    // option nothing stays listed, so the fieldset itself takes the focus.
    const target = options.length > 0 ? document.getElementById(boxId(missing.length)) : document.getElementById(fieldsetId);
    target?.focus();
    onCommit({ widget: "checkbox", values: [] });
  };

  return (
    <fieldset id={fieldsetId} tabIndex={-1} className={`${itemClass} m-0 min-w-0 border-0 p-0`}>
      <legend className={`${labelClass} float-left mr-2 p-0`}>{label}</legend>
      <div
        data-checkbox-scroll={scroll ? "" : undefined}
        className={
          scroll
            ? "flex max-h-32 w-full flex-col gap-y-1 overflow-y-auto rounded border border-border-strong bg-white px-1.5 py-1 @min-[26rem]:w-56"
            : "flex flex-wrap gap-x-3 gap-y-1"
        }
      >
        {items.map((item, index) => {
          const id = boxId(index);
          return (
            <label key={item.value} htmlFor={id} className="inline-flex min-h-6 items-center gap-1 text-[11px] text-ink">
              <input
                id={id}
                type="checkbox"
                value={item.value}
                checked={checked.has(item.value)}
                onKeyDown={stopCanvasKeys}
                onChange={(event) =>
                  onCommit({ widget: "checkbox", values: toggleCheckboxValue(values, item.value, event.target.checked, listed) })
                }
                className="h-4 w-4 accent-accent-strong"
              />
              {item.text}
            </label>
          );
        })}
      </div>
      {(scroll || values.length > 0) && (
        <span className="inline-flex flex-wrap items-center gap-2">
          {scroll && <span className={noteClass}>{tp("nodes.controls.checkbox.selected", values.length)}</span>}
          {values.length > 0 && (
            <button
              type="button"
              aria-label={t("nodes.controls.checkbox.clear", { label })}
              onClick={clear}
              className={textButtonClass}
            >
              {t("nodes.controls.clear")}
            </button>
          )}
        </span>
      )}
      <OptionsNotes profile={profile} />
    </fieldset>
  );
}
