/**
 * Language-free description of what a stored control does, for the status line and the read-only views.
 * The UI turns `{ label, kind, values }` into Spanish through the catalog (for example «Lengua: Náhuatl»,
 * «Año: de 1990 a 2025», «Hablantes (%): 1 o más», «Nombre contiene «san»»).
 */
import {
  OPEN_DATE_MAX,
  OPEN_DATE_MIN,
  OPEN_MAX,
  OPEN_MIN,
  OPEN_TIMESTAMP_MAX,
  TIMESTAMP_END_OF_DAY,
  checkedValues,
  executorNumber,
  isControlActive,
  resolveWidget,
} from "./encoding";
import type { ColumnKind, FilterControl, FilterDescription } from "./types";

/** The text before the control: `label` trimmed, or the column name when the label is absent or blank. */
export function controlLabel(control: FilterControl): string {
  const label = typeof control.label === "string" ? control.label.trim() : "";
  return label.length > 0 ? label : control.column;
}

/** A slider bound as the executor applies it (`Number(v)`), or its text when that is not a finite number. */
function numberOrText(value: unknown): number | string {
  return executorNumber(value) ?? String(value);
}

/**
 * Describes the control exactly as the executor applies it (engine type and value, not the widget):
 * dropdown → equals, or anyOf (each listed value once) when the value is an array; text → contains; slider scalar → atMost; slider array → between, or atLeast / atMost
 * when one side is open; date array → between, or from / to when one side is open; date scalar → equals.
 * A control the executor ignores, an unknown engine type, or a range open on both sides is
 * `inactive` with no values. On non-text columns the end-of-day time of a timestamp end is hidden.
 */
export function describeControl(control: FilterControl, kind?: ColumnKind): FilterDescription {
  const result: FilterDescription = {
    label: controlLabel(control),
    column: control.column,
    widget: resolveWidget(control),
    kind: "inactive",
    values: [],
  };
  if (!isControlActive(control)) return result;
  const { value } = control;
  const list = Array.isArray(value) ? (value as unknown[]) : null;

  switch (control.type) {
    case "dropdown":
      return list ? { ...result, kind: "anyOf", values: checkedValues(list) } : { ...result, kind: "equals", values: [String(value)] };
    case "text":
      return { ...result, kind: "contains", values: [String(value)] };
    case "slider": {
      if (!list) return { ...result, kind: "atMost", values: [numberOrText(value)] };
      const from = numberOrText(list[0]);
      const to = numberOrText(list[1]);
      const fromOpen = from === OPEN_MIN;
      const toOpen = to === OPEN_MAX;
      if (fromOpen && toOpen) return result;
      if (fromOpen) return { ...result, kind: "atMost", values: [to] };
      if (toOpen) return { ...result, kind: "atLeast", values: [from] };
      return { ...result, kind: "between", values: [from, to] };
    }
    case "date": {
      const display = (item: unknown) => {
        const text = String(item);
        return kind !== "text" && text.endsWith(TIMESTAMP_END_OF_DAY) ? text.slice(0, -TIMESTAMP_END_OF_DAY.length) : text;
      };
      if (!list) return { ...result, kind: "equals", values: [display(value)] };
      const from = String(list[0]).trim();
      const to = String(list[1]).trim();
      const fromOpen = from === OPEN_DATE_MIN;
      const toOpen = to === OPEN_DATE_MAX || to === OPEN_TIMESTAMP_MAX;
      if (fromOpen && toOpen) return result;
      if (fromOpen) return { ...result, kind: "to", values: [display(to)] };
      if (toOpen) return { ...result, kind: "from", values: [display(from)] };
      return { ...result, kind: "between", values: [display(from), display(to)] };
    }
    default:
      return result;
  }
}
