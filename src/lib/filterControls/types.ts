/**
 * Types of the filter bar of the "Filtro interactivo" step (`controls`).
 *
 * The stored format is the protected `ControlsConfig { controls: ControlDefinition[] }`. The fields below
 * are optional UI-only extras that live on each control object: persistence copies configs as-is, so they
 * survive save, reload, versions, `.vistrace`, undo, copy/paste and sharing. The engine ignores them.
 *
 * Pure module: it may be imported by UI code only and imports nothing from the app except types.
 */
import type { ControlDefinition } from "@/types/nodes";

/** The control the person sees. Each one is stored with one engine `type` (see `ENGINE_TYPE_BY_WIDGET`). */
export type FilterWidget =
  | "select"
  | "radio"
  | "checkbox"
  | "toggle"
  | "search"
  | "atLeast"
  | "atMost"
  | "range"
  | "dateRange";

/** Every widget, in the order the «Tipo de control» list shows them. */
export const FILTER_WIDGETS: readonly FilterWidget[] = [
  "select",
  "radio",
  "checkbox",
  "toggle",
  "search",
  "atLeast",
  "atMost",
  "range",
  "dateRange",
];

/** The engine `type` values the protected executor understands. */
export type EngineControlType = ControlDefinition["type"];

/** One stored control: the engine fields plus optional UI-only extras. */
export interface FilterControl extends ControlDefinition {
  /** Text before the control; absent or blank = the column name. */
  label?: string;
  widget?: FilterWidget;
  /** Text of the "no filter" option of select/radio; absent = catalog default. */
  allLabel?: string;
  /** Text right after the number box of atLeast/atMost, e.g. "% de hablantes o más". */
  suffix?: string;
  /** Toggle: the value selected when the switch is on (default "true" on BOOLEAN columns). */
  onValue?: string;
  /**
   * Search (`text`): `true` makes the executor use ILIKE (ignores case, not accents). Absent = LIKE, as every
   * search saved before this flag existed. Only «Configurar» writes or removes it; typing in the bar never does.
   */
  caseInsensitive?: boolean;
}

/**
 * What a column's DuckDB type allows. `unsupported` columns are not offered (JSON, GEOMETRY, LIST, STRUCT,
 * TIME, INTERVAL, TIMESTAMP_NS…).
 */
export type ColumnKind = "text" | "integer" | "decimal" | "date" | "timestamp" | "boolean" | "unsupported";

/** Why a column is not offered in «Columna». */
export type ColumnExclusionReason = "emptyName" | "quoteInName" | "unsupportedType";

/**
 * A number as the UI may hold it: a number, or the raw text of a number box. `null`, `undefined`, blank text,
 * text that is not a plain decimal number, NaN and ±Infinity all mean "no number".
 */
export type NumberInput = number | string | null | undefined;

/** A date as `<input type="date">` gives it: "YYYY-MM-DD", or blank / null for "no date". */
export type DateInput = string | null | undefined;

/**
 * The state of one widget, independent of how it is stored. `encodeControl` accepts raw drafts (number boxes
 * as text, untrimmed search text); `decodeControl` always returns canonical values: numbers as finite
 * `number` or `null`, dates as "YYYY-MM-DD" or `null`, select/radio as the exact stored string or `null`
 * (= "all").
 */
export type WidgetState =
  | { widget: "select" | "radio"; value: string | null }
  /** Checked options, in the order they are listed; empty = "all". */
  | { widget: "checkbox"; values: string[] }
  | { widget: "toggle"; on: boolean }
  | { widget: "search"; text: string }
  | { widget: "atLeast" | "atMost"; value: NumberInput }
  | { widget: "range"; from: NumberInput; to: NumberInput }
  | { widget: "dateRange"; from: DateInput; to: DateInput };

/**
 * Why a widget state cannot be stored as an active filter even though the person entered something.
 * The UI shows these inline; a state with no input at all has no issue (it is simply "all").
 */
export type WidgetStateIssue =
  /** range / dateRange with both ends set and from > to. */
  | "crossedRange"
  /** A number box holds text that is not a finite number. */
  | "invalidNumber"
  /** A date box holds something that is not a real "YYYY-MM-DD" date. */
  | "invalidDate"
  /** A switch is on but there is no `onValue` and the column is not BOOLEAN. */
  | "missingOnValue";

/** The wording family of an active filter; the UI turns it into Spanish through the catalog. */
export type FilterDescriptionKind =
  | "equals"
  | "anyOf"
  | "contains"
  | "atLeast"
  | "atMost"
  | "between"
  | "from"
  | "to"
  | "inactive";

/** Structured, language-free description of what one control does right now. */
export interface FilterDescription {
  /** `label` trimmed, or the column name when the label is absent or blank. */
  label: string;
  column: string;
  /** The widget the control is shown with, or null for an engine type the bar cannot show. */
  widget: FilterWidget | null;
  kind: FilterDescriptionKind;
  /**
   * The operands, in reading order: one for equals / contains / atLeast / atMost / from / to, two for
   * between, one or more for anyOf (each value once, in stored order), none for inactive. Numbers stay numbers (format them with the format helpers); everything
   * else is the stored text (booleans are "true" / "false"; dates "YYYY-MM-DD").
   */
  values: Array<string | number>;
}
