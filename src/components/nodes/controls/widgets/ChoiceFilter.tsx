"use client";

import { t } from "@/i18n";
import { RADIO_MAX_OPTIONS } from "@/lib/filterControls";
import { OptionsNotes, committedState, fieldClass, itemClass, labelClass, noteClass, optionText, stopCanvasKeys, type WidgetProps } from "../shared";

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
                className="accent-accent-strong"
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
