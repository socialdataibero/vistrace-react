/**
 * How the filter bar reads and writes the stored controls of a `controls` step.
 *
 * The executor (src/engine/executors/controls.ts) adds a condition only for a control it can use, and with no
 * condition at all the step passes every row of the previous step through. **Inactive = the `value` key is
 * absent.** `encodeControl` never stores "", null, [], an array with a hole, blank text, NaN or ±Infinity, so
 * a control written here has a value exactly when the executor turns it into a condition.
 *
 *   widget            engine type  active value                               executor SQL
 *   select / radio    dropdown     the option, exactly as the options query   "c" = 'v'
 *   checkbox          dropdown     [a, b, …] options, no duplicates           "c" IN ('a', 'b', …)
 *   toggle            dropdown     onValue (absent when off)                  "c" = 'v'
 *   search            text         the text, trimmed                          "c" LIKE '%v%' (ILIKE with
 *                                                                             caseInsensitive: true)
 *   atMost            slider       finite number                              "c" <= n
 *   atLeast           slider       [n, OPEN_MAX]                              "c" BETWEEN n AND 1.79…e+308
 *   range             slider       [a, b], open side = OPEN_MIN / OPEN_MAX    "c" BETWEEN a AND b
 *   dateRange         date         [from, to], open side = OPEN_DATE_*        "c" BETWEEN 'from' AND 'to'
 */
import type { ControlDefinition } from "@/types/nodes";
import { FILTER_WIDGETS } from "./types";
import type {
  ColumnKind,
  DateInput,
  EngineControlType,
  FilterControl,
  FilterWidget,
  NumberInput,
  WidgetState,
  WidgetStateIssue,
} from "./types";

/** Upper bound of an open numeric range. Finite and JSON-safe; prints as 1.7976931348623157e+308. */
export const OPEN_MAX = Number.MAX_VALUE;
/** Lower bound of an open numeric range. */
export const OPEN_MIN = -Number.MAX_VALUE;
/** Start of an open date range. */
export const OPEN_DATE_MIN = "0001-01-01";
/** End of an open date range on a DATE column. */
export const OPEN_DATE_MAX = "9999-12-31";
/** Appended to the end date of a TIMESTAMP column so the whole last day is included. */
export const TIMESTAMP_END_OF_DAY = " 23:59:59.999999";
/** End of an open date range on a TIMESTAMP column. */
export const OPEN_TIMESTAMP_MAX = `${OPEN_DATE_MAX}${TIMESTAMP_END_OF_DAY}`;

const ENGINE_TYPE_BY_WIDGET: Record<FilterWidget, EngineControlType> = {
  select: "dropdown",
  radio: "dropdown",
  checkbox: "dropdown",
  toggle: "dropdown",
  search: "text",
  atLeast: "slider",
  atMost: "slider",
  range: "slider",
  dateRange: "date",
};

/** The engine `type` a widget is stored with. */
export function engineTypeForWidget(widget: FilterWidget): EngineControlType {
  return ENGINE_TYPE_BY_WIDGET[widget];
}

/** True for one of the widget names of `FILTER_WIDGETS`. */
export function isFilterWidget(value: unknown): value is FilterWidget {
  return typeof value === "string" && (FILTER_WIDGETS as readonly string[]).includes(value);
}

const NUMBER_TEXT = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * A finite number, or null. Text must be a plain decimal number (optional sign, point and exponent; no
 * thousands separators, commas, hex, "Infinity" or "NaN"). Blank, NaN, ±Infinity and overflow give null.
 * -0 becomes 0, so the stored JSON and the executor's text agree.
 */
export function parseNumberInput(value: NumberInput): number | null {
  let parsed: number;
  if (typeof value === "number") {
    parsed = value;
  } else if (typeof value === "string") {
    const text = value.trim();
    if (!NUMBER_TEXT.test(text)) return null;
    parsed = Number(text);
  } else {
    return null;
  }
  if (!Number.isFinite(parsed)) return null;
  return parsed === 0 ? 0 : parsed;
}

const DATE_TEXT = /^(\d{4})-(\d{2})-(\d{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** A real calendar date "YYYY-MM-DD" (trimmed, year 0001–9999), or null for anything else. */
export function parseDateInput(value: DateInput): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const match = DATE_TEXT.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= daysInMonth ? text : null;
}

const isFilled = (item: unknown) => item !== undefined && item !== null && item !== "";
const isNonBlank = (item: unknown) => String(item ?? "").trim().length > 0;

/**
 * True exactly when the executor (src/engine/executors/controls.ts) adds a condition for this control: it has
 * a column and — dropdown: a scalar that is not blank after trimming, or an array with at least one non-blank
 * item (`IN`); text: not blank after trimming; slider: a scalar that is not undefined / null / "", or an array
 * of exactly 2 such items; date: a non-blank scalar, or an array of exactly 2 non-blank items. Unknown types
 * are inactive. The step runs either way: with no active control it passes every row through.
 */
export function isControlActive(control: ControlDefinition): boolean {
  if (!control.column) return false;
  const { value } = control;
  switch (control.type) {
    case "dropdown":
      return Array.isArray(value) ? value.some(isNonBlank) : isNonBlank(value);
    case "text":
      return isNonBlank(value);
    case "slider":
      return Array.isArray(value) ? value.length === 2 && value.every(isFilled) : isFilled(value);
    case "date":
      return Array.isArray(value) ? value.length === 2 && value.every(isNonBlank) : isNonBlank(value);
    default:
      return false;
  }
}

/** The items of a list value the executor puts in `IN (…)`, as text, each once, in stored order. */
export function checkedValues(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return uniqueNonBlank(value.filter(isNonBlank).map((item) => String(item)));
}

function uniqueNonBlank(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || value.trim().length === 0 || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

/**
 * The checked values of a checkbox after (un)checking `value`: each value once, in the order of `listed` (the
 * items as the bar lists them), then any checked value that is not listed, in its previous order. Never mutates.
 */
export function toggleCheckboxValue(current: readonly string[], value: string, checked: boolean, listed: readonly string[]): string[] {
  const set = new Set(current);
  if (checked) set.add(value);
  else set.delete(value);
  const listedSet = new Set(listed);
  const ordered = listed.filter((item) => set.has(item));
  const rest = current.filter((item) => set.has(item) && !listedSet.has(item));
  if (checked && !listedSet.has(value)) rest.push(value);
  return uniqueNonBlank([...ordered, ...rest]);
}

/** How many controls add a condition (0 for a missing list). */
export function countActiveControls(controls: readonly ControlDefinition[] | undefined): number {
  return (controls ?? []).filter(isControlActive).length;
}

/**
 * The widget an old or AI-made control is shown with, from its engine type and value shape only (the
 * `widget` field is not read): dropdown → select, or checkbox when the value is an array; text → search;
 * slider scalar or no value → atMost; slider array → atLeast when v[1] is OPEN_MAX, else range;
 * date → dateRange. Unknown type → null.
 */
export function inferWidget(control: ControlDefinition): FilterWidget | null {
  switch (control.type) {
    case "dropdown":
      return Array.isArray(control.value) ? "checkbox" : "select";
    case "text":
      return "search";
    case "slider":
      if (Array.isArray(control.value)) {
        return control.value.length >= 2 && Number(control.value[1]) === OPEN_MAX ? "atLeast" : "range";
      }
      return "atMost";
    case "date":
      return "dateRange";
    default:
      return null;
  }
}

/**
 * The widget to show: the stored `widget` when it belongs to the stored engine type and fits the stored
 * value's shape (so the widget always describes what the executor does), otherwise `inferWidget`. A dropdown
 * whose value is an array is always `checkbox` (the executor writes IN), whatever `widget` says. Never
 * rewrites the control.
 */
export function resolveWidget(control: FilterControl): FilterWidget | null {
  const inferred = inferWidget(control);
  if (inferred === null) return null;
  if (inferred === "checkbox") return inferred;
  const stored = control.widget;
  if (!isFilterWidget(stored) || ENGINE_TYPE_BY_WIDGET[stored] !== control.type) return inferred;
  if (!isControlActive(control)) return stored;
  const isArray = Array.isArray(control.value);
  switch (stored) {
    case "atMost":
      return isArray ? inferred : stored;
    case "atLeast":
      return inferred === "atLeast" ? stored : inferred;
    case "range":
      return isArray ? stored : inferred;
    case "checkbox":
      // A usable scalar is written as "=": show it as the list it is.
      return inferred;
    default:
      return stored;
  }
}

/**
 * The value a switch stores when on. BOOLEAN columns: `onValue` when it is exactly "true" or "false", else
 * "true" (any other text is a DuckDB conversion error). Other columns: `onValue` when not blank, else null.
 */
export function effectiveOnValue(control: FilterControl, kind: ColumnKind | undefined): string | null {
  if (kind === "boolean") return control.onValue === "false" ? "false" : "true";
  if (typeof control.onValue === "string" && control.onValue.trim().length > 0) return control.onValue;
  return null;
}

/**
 * True when an integer option text survives being stored as a number: a safe integer whose `String()` is the
 * same text. Above 2^53 the stored bound would be a neighbouring value, so such options must not be offered.
 */
export function isExactIntegerOption(option: string): boolean {
  if (!/^-?\d+$/.test(option)) return false;
  const parsed = Number(option);
  return Number.isSafeInteger(parsed) && String(parsed) === option;
}

/**
 * True when an active date control on a TIMESTAMP column ends at a bare "YYYY-MM-DD" (saved for a DATE column,
 * or by an older version): DuckDB reads it as midnight, so the rest of that day is left out. The control is not
 * rewritten; the bar says so and the next edit re-encodes it with the end of day.
 */
export function dateEndStoredForOtherKind(control: FilterControl, kind: ColumnKind | undefined): boolean {
  if (kind !== "timestamp" || control.type !== "date" || !isControlActive(control)) return false;
  const { value } = control;
  const end = Array.isArray(value) ? value[1] : value;
  const text = String(end ?? "").trim();
  return text !== OPEN_DATE_MAX && parseDateInput(text) !== null;
}

/** The "no filter" state of a widget (what `decodeControl` returns for a control without value). */
export function emptyWidgetState(widget: FilterWidget): WidgetState {
  switch (widget) {
    case "select":
    case "radio":
      return { widget, value: null };
    case "checkbox":
      return { widget, values: [] };
    case "toggle":
      return { widget, on: false };
    case "search":
      return { widget, text: "" };
    case "atLeast":
    case "atMost":
      return { widget, value: null };
    case "range":
      return { widget, from: null, to: null };
    case "dateRange":
      return { widget, from: null, to: null };
  }
}

/**
 * A stored slider bound as the executor applies it: `Number(v)` (so a hand-edited " ", "0x10" or true shows
 * the 0, 16 or 1 the SQL uses, never an empty box). Non-finite → null; the open side `open` → null.
 */
export function executorNumber(value: unknown): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed === 0 ? 0 : parsed;
}

function storedNumber(value: unknown, open: number): number | null {
  const parsed = executorNumber(value);
  return parsed === open ? null : parsed;
}

function storedDate(value: unknown, ...open: string[]): string | null {
  const text = String(value ?? "").trim();
  if (open.includes(text)) return null;
  return parseDateInput(text.slice(0, 10));
}

/**
 * The widget state of a stored control, in canonical form (see `WidgetState`), or null for an engine type
 * the bar cannot show. A control the executor ignores (no value, blank text, a partial range…) decodes to
 * `emptyWidgetState`, so the widget shows it empty and the next edit writes the canonical form. Open sides
 * (OPEN_MIN / OPEN_MAX / OPEN_DATE_* / OPEN_TIMESTAMP_MAX) decode to null; a timestamp end loses its
 * end-of-day time; a scalar date shows as from = to. Never modifies the control. `kind` is accepted for
 * symmetry with `encodeControl`; decoding does not depend on it.
 */
export function decodeControl(control: FilterControl, kind?: ColumnKind): WidgetState | null {
  void kind;
  const widget = resolveWidget(control);
  if (widget === null) return null;
  if (!isControlActive(control)) return emptyWidgetState(widget);
  const { value } = control;
  const list = Array.isArray(value) ? (value as unknown[]) : null;
  switch (widget) {
    case "select":
    case "radio":
      return { widget, value: String(value) };
    case "checkbox":
      return { widget, values: checkedValues(value) };
    case "toggle":
      return { widget, on: true };
    case "search":
      return { widget, text: String(value) };
    case "atMost":
      return { widget, value: list ? storedNumber(list[1], OPEN_MAX) : storedNumber(value, Number.NaN) };
    case "atLeast":
      return { widget, value: list ? storedNumber(list[0], OPEN_MIN) : null };
    case "range":
      return list
        ? { widget, from: storedNumber(list[0], OPEN_MIN), to: storedNumber(list[1], OPEN_MAX) }
        : { widget, from: null, to: storedNumber(value, Number.NaN) };
    case "dateRange":
      if (list) {
        return { widget, from: storedDate(list[0], OPEN_DATE_MIN), to: storedDate(list[1], OPEN_DATE_MAX, OPEN_TIMESTAMP_MAX) };
      }
      return { widget, from: storedDate(value), to: storedDate(value) };
  }
}

function hasInput(value: NumberInput | DateInput): boolean {
  if (value === null || value === undefined) return false;
  return typeof value === "string" ? value.trim().length > 0 : true;
}

/**
 * Why `state` cannot become an active filter although the person typed something (see `WidgetStateIssue`),
 * or null. When this returns non-null, `encodeControl` stores no value.
 */
export function getWidgetStateIssue(control: FilterControl, state: WidgetState, kind?: ColumnKind): WidgetStateIssue | null {
  switch (state.widget) {
    case "toggle":
      return state.on && effectiveOnValue(control, kind) === null ? "missingOnValue" : null;
    case "atLeast":
    case "atMost":
      return hasInput(state.value) && parseNumberInput(state.value) === null ? "invalidNumber" : null;
    case "range": {
      const from = parseNumberInput(state.from);
      const to = parseNumberInput(state.to);
      if ((hasInput(state.from) && from === null) || (hasInput(state.to) && to === null)) return "invalidNumber";
      return from !== null && to !== null && from > to ? "crossedRange" : null;
    }
    case "dateRange": {
      const from = parseDateInput(state.from);
      const to = parseDateInput(state.to);
      if ((hasInput(state.from) && from === null) || (hasInput(state.to) && to === null)) return "invalidDate";
      return from !== null && to !== null && from > to ? "crossedRange" : null;
    }
    default:
      return null;
  }
}

function valueFor(control: FilterControl, state: WidgetState, kind: ColumnKind | undefined): unknown {
  if (getWidgetStateIssue(control, state, kind) !== null) return undefined;
  switch (state.widget) {
    case "select":
    case "radio":
      return typeof state.value === "string" && state.value.trim().length > 0 ? state.value : undefined;
    case "checkbox": {
      const values = uniqueNonBlank(state.values);
      return values.length > 0 ? values : undefined;
    }
    case "toggle":
      return state.on ? (effectiveOnValue(control, kind) ?? undefined) : undefined;
    case "search": {
      const text = state.text.trim();
      return text.length > 0 ? text : undefined;
    }
    case "atMost":
      return parseNumberInput(state.value) ?? undefined;
    case "atLeast": {
      const from = parseNumberInput(state.value);
      return from === null ? undefined : [from, OPEN_MAX];
    }
    case "range": {
      const from = parseNumberInput(state.from);
      const to = parseNumberInput(state.to);
      if (from === null && to === null) return undefined;
      return [from ?? OPEN_MIN, to ?? OPEN_MAX];
    }
    case "dateRange": {
      const from = parseDateInput(state.from);
      const to = parseDateInput(state.to);
      if (from === null && to === null) return undefined;
      const isTimestamp = kind === "timestamp";
      const end = to === null ? (isTimestamp ? OPEN_TIMESTAMP_MAX : OPEN_DATE_MAX) : isTimestamp ? `${to}${TIMESTAMP_END_OF_DAY}` : to;
      return [from ?? OPEN_DATE_MIN, end];
    }
  }
}

/**
 * A new control that stores `state`: every other field is kept, `type` and `widget` are set from the
 * widget, and `value` is set only when the state is an active filter — otherwise the key is removed. The
 * result is JSON-stable, `isControlActive` and the executor agree on it, and `decodeControl` of it
 * re-encodes to the same JSON. `kind` decides the toggle's default onValue (boolean) and the timestamp end
 * of day; the widget is not checked against the kind (offer only `widgetsForKind`). Never mutates.
 */
export function encodeControl(control: FilterControl, state: WidgetState, kind?: ColumnKind): FilterControl {
  const next: FilterControl = { ...control, type: engineTypeForWidget(state.widget), widget: state.widget };
  delete next.value;
  const value = valueFor(control, state, kind);
  if (value !== undefined) next.value = value;
  return next;
}

/**
 * The control without its value. Writes the resolved widget so a cleared range is not later read as
 * atMost. Returns the same object when there is no `value` key, so untouched controls stay byte-identical.
 */
export function clearControl(control: FilterControl): FilterControl {
  if (!Object.prototype.hasOwnProperty.call(control, "value")) return control;
  const widget = resolveWidget(control);
  const next: FilterControl = { ...control };
  delete next.value;
  if (widget !== null) next.widget = widget;
  return next;
}

/** `clearControl` over a list, for «Quitar filtros» in one config update. New array, same order. */
export function clearAllControls(controls: readonly FilterControl[]): FilterControl[] {
  return controls.map(clearControl);
}

/**
 * A new, inactive control on `column` shown with `widget`. The caller provides a unique id. A new search
 * ignores case (`caseInsensitive: true`, the executor then uses ILIKE).
 */
export function createControl(id: string, column: string, widget: FilterWidget): FilterControl {
  const control: FilterControl = { id, type: engineTypeForWidget(widget), column, widget };
  if (widget === "search") control.caseInsensitive = true;
  return control;
}

/**
 * The control moved to another column and/or widget. The value is always removed (a value of one column
 * or widget means nothing for another); texts (label, allLabel, suffix, onValue) are kept. Switching to
 * «Buscar texto» from another widget stores `caseInsensitive: true`; switching away from it removes the flag;
 * a search that stays a search keeps the flag as it was (an old search without it keeps LIKE).
 */
export function reconfigureControl(control: FilterControl, patch: { column?: string; widget?: FilterWidget }): FilterControl {
  const previous = resolveWidget(control);
  const widget = patch.widget ?? previous;
  const next: FilterControl = { ...control };
  delete next.value;
  if (patch.column !== undefined) next.column = patch.column;
  if (widget !== null) {
    next.widget = widget;
    next.type = engineTypeForWidget(widget);
  }
  if (widget !== "search") delete next.caseInsensitive;
  else if (previous !== "search") next.caseInsensitive = true;
  return next;
}

/**
 * What decides the step's SQL: JSON of `{ id, type, column, value }` of every control the executor turns
 * into a condition, in order, plus `caseInsensitive: true` on text controls that have it (LIKE → ILIKE).
 * Texts and controls the executor ignores do not change it.
 */
export function executionSignature(controls: readonly FilterControl[] | undefined): string {
  return JSON.stringify(
    (controls ?? []).filter(isControlActive).map((control) => {
      const { id, type, column, value } = control;
      const caseInsensitive = type === "text" && control.caseInsensitive === true ? true : undefined;
      return { id, type, column, value, caseInsensitive };
    })
  );
}
