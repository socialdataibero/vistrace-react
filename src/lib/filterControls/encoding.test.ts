import { describe, expect, it } from "vitest";
import { executeControls } from "@/engine/executors/controls";
import type { DAGNode, ExecutionContext } from "@/engine/types";
import type { ControlDefinition, ControlsConfig } from "@/types/nodes";
import { normalizeAIGraphPlan } from "@/lib/aiGraph";
import * as encoding from "./encoding";
import {
  OPEN_DATE_MAX,
  OPEN_DATE_MIN,
  OPEN_MAX,
  OPEN_MIN,
  OPEN_TIMESTAMP_MAX,
  TIMESTAMP_END_OF_DAY,
  clearAllControls,
  clearControl,
  countActiveControls,
  createControl,
  dateEndStoredForOtherKind,
  decodeControl,
  effectiveOnValue,
  emptyWidgetState,
  encodeControl,
  engineTypeForWidget,
  executionSignature,
  getWidgetStateIssue,
  inferWidget,
  isControlActive,
  isExactIntegerOption,
  isFilterWidget,
  parseDateInput,
  parseNumberInput,
  reconfigureControl,
  resolveWidget,
  toggleCheckboxValue,
} from "./encoding";
import { FILTER_WIDGETS } from "./types";
import type { ColumnKind, FilterControl, FilterWidget, WidgetState } from "./types";

// ---------------------------------------------------------------------------------------------------------
// The real executor, with a stub context: the step reads from "_node_up".
// ---------------------------------------------------------------------------------------------------------

const BASE = 'SELECT * FROM "_node_up"';

const stubContext: ExecutionContext = {
  executeQuery: async () => {
    throw new Error("the controls executor must not run queries");
  },
  getNodeResult: () => null,
  getNodeConfig: () => undefined,
  getNodeType: () => undefined,
  getUpstreamNodes: () => ["up"],
};

function sqlFor(controls: ControlDefinition[]): Promise<string> {
  const node: DAGNode = {
    id: "f",
    type: "controls",
    config: { controls } satisfies ControlsConfig,
    inputIds: ["up"],
    result: null,
    status: "idle",
    pageId: "p",
  };
  return executeControls(node, stubContext);
}

/** True when the REAL executor writes a condition for this control alone. */
async function executorAddsCondition(control: ControlDefinition): Promise<boolean> {
  return (await sqlFor([control])) !== BASE;
}

const ABSENT = Symbol("absent");

function base(widget: FilterWidget, extras: Partial<FilterControl> = {}): FilterControl {
  return { id: "c1", type: engineTypeForWidget(widget), column: "col", widget, ...extras };
}

interface EncodeCase {
  name: string;
  kind: ColumnKind;
  state: WidgetState;
  extras?: Partial<FilterControl>;
  stored: unknown;
  /** The exact WHERE clause the executor writes, or null when it writes none. */
  where: string | null;
  issue?: string;
}

const MAX = "1.7976931348623157e+308";

const CASES: EncodeCase[] = [
  // select / radio -> dropdown
  { name: "select text", kind: "text", state: { widget: "select", value: "Náhuatl" }, stored: "Náhuatl", where: `"col" = 'Náhuatl'` },
  { name: "select text with a quote", kind: "text", state: { widget: "select", value: "O'Brien" }, stored: "O'Brien", where: `"col" = 'O''Brien'` },
  { name: "select keeps an option exactly (inner spaces)", kind: "text", state: { widget: "select", value: " San Luis " }, stored: " San Luis ", where: `"col" = ' San Luis '` },
  { name: "select integer option", kind: "integer", state: { widget: "select", value: "150" }, stored: "150", where: `"col" = '150'` },
  { name: "select decimal option", kind: "decimal", state: { widget: "select", value: "29.99" }, stored: "29.99", where: `"col" = '29.99'` },
  { name: "select boolean true", kind: "boolean", state: { widget: "select", value: "true" }, stored: "true", where: `"col" = 'true'` },
  { name: "select boolean false", kind: "boolean", state: { widget: "select", value: "false" }, stored: "false", where: `"col" = 'false'` },
  { name: "select all (null)", kind: "text", state: { widget: "select", value: null }, stored: ABSENT, where: null },
  { name: "select empty string", kind: "text", state: { widget: "select", value: "" }, stored: ABSENT, where: null },
  { name: "select blank string", kind: "text", state: { widget: "select", value: "   " }, stored: ABSENT, where: null },
  { name: "radio text", kind: "text", state: { widget: "radio", value: "Maya" }, stored: "Maya", where: `"col" = 'Maya'` },
  { name: "radio integer", kind: "integer", state: { widget: "radio", value: "2020" }, stored: "2020", where: `"col" = '2020'` },
  { name: "radio boolean", kind: "boolean", state: { widget: "radio", value: "false" }, stored: "false", where: `"col" = 'false'` },
  { name: "radio all", kind: "boolean", state: { widget: "radio", value: null }, stored: ABSENT, where: null },
  // checkbox -> dropdown with an array: IN
  { name: "checkbox one value", kind: "text", state: { widget: "checkbox", values: ["Maya"] }, stored: ["Maya"], where: `"col" IN ('Maya')` },
  { name: "checkbox several values, in the given order", kind: "text", state: { widget: "checkbox", values: ["Zapoteco", "Maya", "Náhuatl"] }, stored: ["Zapoteco", "Maya", "Náhuatl"], where: `"col" IN ('Zapoteco', 'Maya', 'Náhuatl')` },
  { name: "checkbox with quotes inside values", kind: "text", state: { widget: "checkbox", values: ["O'Brien", "d'Arc"] }, stored: ["O'Brien", "d'Arc"], where: `"col" IN ('O''Brien', 'd''Arc')` },
  { name: "checkbox keeps an option exactly (inner spaces)", kind: "text", state: { widget: "checkbox", values: [" San Luis "] }, stored: [" San Luis "], where: `"col" IN (' San Luis ')` },
  { name: "checkbox booleans", kind: "boolean", state: { widget: "checkbox", values: ["true", "false"] }, stored: ["true", "false"], where: `"col" IN ('true', 'false')` },
  { name: "checkbox integers stay text", kind: "integer", state: { widget: "checkbox", values: ["150", "2020"] }, stored: ["150", "2020"], where: `"col" IN ('150', '2020')` },
  { name: "checkbox decimals stay text", kind: "decimal", state: { widget: "checkbox", values: ["29.99"] }, stored: ["29.99"], where: `"col" IN ('29.99')` },
  { name: "checkbox drops duplicates", kind: "text", state: { widget: "checkbox", values: ["a", "b", "a"] }, stored: ["a", "b"], where: `"col" IN ('a', 'b')` },
  { name: "checkbox drops blank items", kind: "text", state: { widget: "checkbox", values: ["", "a", " ", "\t"] }, stored: ["a"], where: `"col" IN ('a')` },
  { name: "checkbox nothing checked", kind: "text", state: { widget: "checkbox", values: [] }, stored: ABSENT, where: null },
  { name: "checkbox only blank items", kind: "text", state: { widget: "checkbox", values: [" ", ""] }, stored: ABSENT, where: null },
  // toggle -> dropdown
  { name: "toggle on, boolean column, default onValue", kind: "boolean", state: { widget: "toggle", on: true }, stored: "true", where: `"col" = 'true'` },
  { name: "toggle on, boolean column, onValue false", kind: "boolean", extras: { onValue: "false" }, state: { widget: "toggle", on: true }, stored: "false", where: `"col" = 'false'` },
  { name: "toggle on, text column with onValue", kind: "text", extras: { onValue: "Sí" }, state: { widget: "toggle", on: true }, stored: "Sí", where: `"col" = 'Sí'` },
  { name: "toggle on, onValue with a quote", kind: "text", extras: { onValue: "d'Arc" }, state: { widget: "toggle", on: true }, stored: "d'Arc", where: `"col" = 'd''Arc'` },
  { name: "toggle off", kind: "boolean", state: { widget: "toggle", on: false }, stored: ABSENT, where: null },
  { name: "toggle on, text column without onValue", kind: "text", state: { widget: "toggle", on: true }, stored: ABSENT, where: null, issue: "missingOnValue" },
  { name: "toggle on, blank onValue", kind: "text", extras: { onValue: "  " }, state: { widget: "toggle", on: true }, stored: ABSENT, where: null, issue: "missingOnValue" },
  { name: "toggle on, blank onValue on boolean falls back to true", kind: "boolean", extras: { onValue: " " }, state: { widget: "toggle", on: true }, stored: "true", where: `"col" = 'true'` },
  // search -> text
  { name: "search", kind: "text", state: { widget: "search", text: "san" }, stored: "san", where: `"col" LIKE '%san%'` },
  { name: "search is trimmed", kind: "text", state: { widget: "search", text: "  San Juan  " }, stored: "San Juan", where: `"col" LIKE '%San Juan%'` },
  { name: "search with a quote", kind: "text", state: { widget: "search", text: "O'B" }, stored: "O'B", where: `"col" LIKE '%O''B%'` },
  { name: "search with wildcards stays literal text in the config", kind: "text", state: { widget: "search", text: "100%_x" }, stored: "100%_x", where: `"col" LIKE '%100%_x%'` },
  { name: "search empty", kind: "text", state: { widget: "search", text: "" }, stored: ABSENT, where: null },
  { name: "search spaces", kind: "text", state: { widget: "search", text: " \t " }, stored: ABSENT, where: null },
  // atMost -> slider scalar
  { name: "atMost integer", kind: "integer", state: { widget: "atMost", value: 150 }, stored: 150, where: `"col" <= 150` },
  { name: "atMost from box text", kind: "integer", state: { widget: "atMost", value: " 150 " }, stored: 150, where: `"col" <= 150` },
  { name: "atMost decimal text", kind: "decimal", state: { widget: "atMost", value: "29.99" }, stored: 29.99, where: `"col" <= 29.99` },
  { name: "atMost zero is a value", kind: "integer", state: { widget: "atMost", value: 0 }, stored: 0, where: `"col" <= 0` },
  { name: "atMost negative zero becomes zero", kind: "decimal", state: { widget: "atMost", value: -0 }, stored: 0, where: `"col" <= 0` },
  { name: "atMost negative", kind: "decimal", state: { widget: "atMost", value: "-2.5" }, stored: -2.5, where: `"col" <= -2.5` },
  { name: "atMost tiny", kind: "decimal", state: { widget: "atMost", value: 1e-7 }, stored: 1e-7, where: `"col" <= 1e-7` },
  { name: "atMost empty", kind: "integer", state: { widget: "atMost", value: "" }, stored: ABSENT, where: null },
  { name: "atMost spaces", kind: "integer", state: { widget: "atMost", value: "   " }, stored: ABSENT, where: null },
  { name: "atMost null", kind: "integer", state: { widget: "atMost", value: null }, stored: ABSENT, where: null },
  { name: "atMost undefined", kind: "integer", state: { widget: "atMost", value: undefined }, stored: ABSENT, where: null },
  { name: "atMost NaN", kind: "integer", state: { widget: "atMost", value: Number.NaN }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost Infinity", kind: "integer", state: { widget: "atMost", value: Number.POSITIVE_INFINITY }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost -Infinity", kind: "integer", state: { widget: "atMost", value: Number.NEGATIVE_INFINITY }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost text Infinity", kind: "integer", state: { widget: "atMost", value: "Infinity" }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost overflowing text", kind: "integer", state: { widget: "atMost", value: "1e309" }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost letters", kind: "integer", state: { widget: "atMost", value: "abc" }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost hex text is not a number", kind: "integer", state: { widget: "atMost", value: "0x10" }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atMost comma decimal is not a number", kind: "decimal", state: { widget: "atMost", value: "1,5" }, stored: ABSENT, where: null, issue: "invalidNumber" },
  // atLeast -> slider [n, OPEN_MAX]
  { name: "atLeast integer", kind: "integer", state: { widget: "atLeast", value: 100 }, stored: [100, OPEN_MAX], where: `"col" BETWEEN 100 AND ${MAX}` },
  { name: "atLeast decimal text", kind: "decimal", state: { widget: "atLeast", value: "1.5" }, stored: [1.5, OPEN_MAX], where: `"col" BETWEEN 1.5 AND ${MAX}` },
  { name: "atLeast exponent text", kind: "decimal", state: { widget: "atLeast", value: "2e3" }, stored: [2000, OPEN_MAX], where: `"col" BETWEEN 2000 AND ${MAX}` },
  { name: "atLeast empty", kind: "integer", state: { widget: "atLeast", value: "" }, stored: ABSENT, where: null },
  { name: "atLeast NaN", kind: "decimal", state: { widget: "atLeast", value: Number.NaN }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "atLeast Infinity", kind: "decimal", state: { widget: "atLeast", value: Number.POSITIVE_INFINITY }, stored: ABSENT, where: null, issue: "invalidNumber" },
  // range -> slider [a, b]
  { name: "range both ends", kind: "integer", state: { widget: "range", from: 1990, to: 2025 }, stored: [1990, 2025], where: `"col" BETWEEN 1990 AND 2025` },
  { name: "range from box text", kind: "integer", state: { widget: "range", from: "1990", to: " 2025 " }, stored: [1990, 2025], where: `"col" BETWEEN 1990 AND 2025` },
  { name: "range equal ends", kind: "integer", state: { widget: "range", from: 5, to: 5 }, stored: [5, 5], where: `"col" BETWEEN 5 AND 5` },
  { name: "range open start", kind: "integer", state: { widget: "range", from: null, to: 2025 }, stored: [OPEN_MIN, 2025], where: `"col" BETWEEN -${MAX} AND 2025` },
  { name: "range open end", kind: "decimal", state: { widget: "range", from: 0.5, to: "" }, stored: [0.5, OPEN_MAX], where: `"col" BETWEEN 0.5 AND ${MAX}` },
  { name: "range both open", kind: "integer", state: { widget: "range", from: null, to: null }, stored: ABSENT, where: null },
  { name: "range both blank text", kind: "integer", state: { widget: "range", from: " ", to: "" }, stored: ABSENT, where: null },
  { name: "range crossed", kind: "integer", state: { widget: "range", from: 2025, to: 1990 }, stored: ABSENT, where: null, issue: "crossedRange" },
  { name: "range NaN end", kind: "integer", state: { widget: "range", from: 1, to: Number.NaN }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "range Infinity start", kind: "integer", state: { widget: "range", from: Number.NEGATIVE_INFINITY, to: 3 }, stored: ABSENT, where: null, issue: "invalidNumber" },
  { name: "range letters", kind: "integer", state: { widget: "range", from: "x", to: "" }, stored: ABSENT, where: null, issue: "invalidNumber" },
  // dateRange -> date [from, to]
  { name: "dateRange DATE both", kind: "date", state: { widget: "dateRange", from: "1990-01-01", to: "2025-12-31" }, stored: ["1990-01-01", "2025-12-31"], where: `"col" BETWEEN '1990-01-01' AND '2025-12-31'` },
  { name: "dateRange DATE same day", kind: "date", state: { widget: "dateRange", from: "2024-02-29", to: "2024-02-29" }, stored: ["2024-02-29", "2024-02-29"], where: `"col" BETWEEN '2024-02-29' AND '2024-02-29'` },
  { name: "dateRange DATE trimmed", kind: "date", state: { widget: "dateRange", from: " 2024-01-01 ", to: null }, stored: ["2024-01-01", OPEN_DATE_MAX], where: `"col" BETWEEN '2024-01-01' AND '9999-12-31'` },
  { name: "dateRange DATE open start", kind: "date", state: { widget: "dateRange", from: "", to: "2024-03-31" }, stored: [OPEN_DATE_MIN, "2024-03-31"], where: `"col" BETWEEN '0001-01-01' AND '2024-03-31'` },
  { name: "dateRange TIMESTAMP both", kind: "timestamp", state: { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }, stored: ["2024-01-01", "2024-03-31 23:59:59.999999"], where: `"col" BETWEEN '2024-01-01' AND '2024-03-31 23:59:59.999999'` },
  { name: "dateRange TIMESTAMP open end", kind: "timestamp", state: { widget: "dateRange", from: "2024-01-01", to: null }, stored: ["2024-01-01", OPEN_TIMESTAMP_MAX], where: `"col" BETWEEN '2024-01-01' AND '9999-12-31 23:59:59.999999'` },
  { name: "dateRange TIMESTAMP open start", kind: "timestamp", state: { widget: "dateRange", from: null, to: "2024-03-31" }, stored: [OPEN_DATE_MIN, "2024-03-31 23:59:59.999999"], where: `"col" BETWEEN '0001-01-01' AND '2024-03-31 23:59:59.999999'` },
  { name: "dateRange both open", kind: "date", state: { widget: "dateRange", from: null, to: "" }, stored: ABSENT, where: null },
  { name: "dateRange spaces", kind: "timestamp", state: { widget: "dateRange", from: "  ", to: " " }, stored: ABSENT, where: null },
  { name: "dateRange crossed", kind: "date", state: { widget: "dateRange", from: "2025-01-01", to: "2024-01-01" }, stored: ABSENT, where: null, issue: "crossedRange" },
  { name: "dateRange impossible day", kind: "date", state: { widget: "dateRange", from: "2023-02-29", to: null }, stored: ABSENT, where: null, issue: "invalidDate" },
  { name: "dateRange wrong separator", kind: "date", state: { widget: "dateRange", from: "2024/01/01", to: null }, stored: ABSENT, where: null, issue: "invalidDate" },
  { name: "dateRange with a time", kind: "date", state: { widget: "dateRange", from: null, to: "2024-01-01 10:00" }, stored: ABSENT, where: null, issue: "invalidDate" },
  { name: "dateRange injection attempt", kind: "date", state: { widget: "dateRange", from: "2024-01-01' OR 1=1 --", to: null }, stored: ABSENT, where: null, issue: "invalidDate" },
];

describe("encodeControl + the real executor", () => {
  it.each(CASES)("$name", async ({ kind, state, extras, stored, where, issue }) => {
    const input = Object.freeze(base(state.widget, { ...extras, value: "stale value" }));
    const encoded = encodeControl(input, state, kind);

    expect(encoded).not.toBe(input);
    expect(encoded.type).toBe(engineTypeForWidget(state.widget));
    expect(encoded.widget).toBe(state.widget);
    if (stored === ABSENT) {
      expect("value" in encoded).toBe(false);
    } else {
      expect(encoded.value).toEqual(stored);
      // numbers are stored as numbers, never as text
      if (typeof stored === "number") expect(typeof encoded.value).toBe("number");
    }

    const sql = await sqlFor([encoded]);
    expect(sql).toBe(where === null ? BASE : `${BASE} WHERE ${where}`);

    expect(isControlActive(encoded)).toBe(where !== null);
    expect(getWidgetStateIssue(input, state, kind)).toBe(issue ?? null);
  });

  it("covers every widget", () => {
    expect(new Set(CASES.map((testCase) => testCase.state.widget))).toEqual(new Set(FILTER_WIDGETS));
  });

  it("joins several active controls with AND in list order and skips inactive ones", async () => {
    const controls: FilterControl[] = [
      encodeControl(base("select", { id: "a", column: "lengua" }), { widget: "select", value: "Maya" }, "text"),
      encodeControl(base("search", { id: "b", column: "nombre" }), { widget: "search", text: "  " }, "text"),
      encodeControl(base("range", { id: "c", column: "anio" }), { widget: "range", from: 1990, to: 2025 }, "integer"),
      encodeControl(base("atLeast", { id: "d", column: "pct" }), { widget: "atLeast", value: "1" }, "decimal"),
    ];
    expect(await sqlFor(controls)).toBe(
      `${BASE} WHERE "lengua" = 'Maya' AND "anio" BETWEEN 1990 AND 2025 AND "pct" BETWEEN 1 AND ${MAX}`
    );
    expect(countActiveControls(controls)).toBe(3);
  });

  it("keeps every other field, including UI extras and legacy fields", () => {
    const input: FilterControl = {
      id: "keep",
      type: "slider",
      column: "pct",
      widget: "atLeast",
      label: "Hablantes",
      suffix: "% de hablantes o más",
      allLabel: "Todas",
      onValue: "x",
      options: ["a"],
      min: 0,
      max: 100,
    };
    const encoded = encodeControl(input, { widget: "atLeast", value: 1 }, "decimal");
    expect(encoded).toEqual({ ...input, value: [1, OPEN_MAX] });
  });

  it("writes the widget and the matching engine type when the widget changes", () => {
    const input: FilterControl = { id: "w", type: "dropdown", column: "anio", value: "2020" };
    const encoded = encodeControl(input, { widget: "range", from: 2000, to: null }, "integer");
    expect(encoded).toEqual({ id: "w", type: "slider", column: "anio", widget: "range", value: [2000, OPEN_MAX] });
  });

  it("never stores a value the JSON round trip would change", () => {
    for (const { kind, state, extras } of CASES) {
      const encoded = encodeControl(base(state.widget, extras), state, kind);
      expect(JSON.parse(JSON.stringify(encoded))).toEqual(encoded);
      expect(Object.values(encoded)).not.toContain(undefined);
    }
  });
});

describe("agreement with the executor", () => {
  it("isControlActive is true exactly when the real executor adds a condition, for every encoded value", async () => {
    const kinds: ColumnKind[] = ["text", "integer", "decimal", "date", "timestamp", "boolean", "unsupported"];
    const states: WidgetState[] = [
      ...CASES.map((testCase) => testCase.state),
      { widget: "toggle", on: true },
      { widget: "select", value: " " },
      { widget: "search", text: "\n" },
    ];
    let checked = 0;
    for (const kind of kinds) {
      for (const state of states) {
        for (const extras of [{}, { onValue: "true" }, { onValue: " " }]) {
          const encoded = encodeControl(base(state.widget, extras), state, kind);
          const viaJson = JSON.parse(JSON.stringify(encoded)) as FilterControl;
          for (const control of [encoded, viaJson]) {
            expect(isControlActive(control)).toBe(await executorAddsCondition(control));
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("isControlActive agrees with the real executor for any stored value, including legacy and hand-edited ones", async () => {
    const values: unknown[] = [
      undefined, null, "", " ", "\t", "x", " x ", 0, 1, -1, false, true, [], [1], [1, 2], [1, 2, 3], [1, null],
      [undefined, 2], ["", 2], [" ", 2], ["a", "b"], [" ", "b"], [0, 0], {}, Number.NaN,
      [" ", "\t"], ["", null, undefined], [null], [" a"], ["a", "a"], [false], ["2024-01-01", " "],
    ];
    const types = ["dropdown", "slider", "date", "text", "checkbox"] as ControlDefinition["type"][];
    let checked = 0;
    for (const type of types) {
      for (const column of ["col", ""]) {
        for (const value of values) {
          for (const extras of [{}, { caseInsensitive: true }]) {
            const control = { id: "g", type, column, value, ...extras } as ControlDefinition;
            expect(isControlActive(control)).toBe(await executorAddsCondition(control));
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBe(5 * 2 * values.length * 2);
  });

  it("a hand-edited slider value the executor reads with Number() shows the number it applies, and editing keeps the SQL", async () => {
    const shapes: Array<[unknown, WidgetState]> = [
      ["  ", { widget: "atMost", value: 0 }],
      ["0x10", { widget: "atMost", value: 16 }],
      ["0b11", { widget: "atMost", value: 3 }],
      [true, { widget: "atMost", value: 1 }],
      [false, { widget: "atMost", value: 0 }],
      [" 7 ", { widget: "atMost", value: 7 }],
      [[" ", 10], { widget: "range", from: 0, to: 10 }],
      [[true, "0x20"], { widget: "range", from: 1, to: 32 }],
      [["\t", OPEN_MAX], { widget: "atLeast", value: 0 }],
      [[OPEN_MIN, "0x10"], { widget: "range", from: null, to: 16 }],
    ];
    for (const [value, expected] of shapes) {
      const control = { id: "h", type: "slider", column: "col", value } as FilterControl;
      expect(isControlActive(control)).toBe(true);
      const decoded = decodeControl(control, "integer");
      expect(decoded).toEqual(expected);
      expect(await sqlFor([encodeControl(control, decoded as WidgetState, "integer")])).toBe(await sqlFor([control]));
    }
  });

  it("an absent value key, a missing controls list and an unknown type are inactive", () => {
    expect(isControlActive({ id: "a", type: "dropdown", column: "c" })).toBe(false);
    expect(isControlActive({ id: "a", type: "radio" as never, column: "c", value: "x" })).toBe(false);
    expect(countActiveControls(undefined)).toBe(0);
    expect(countActiveControls([])).toBe(0);
  });
});

describe("decodeControl", () => {
  const roundTrips: Array<[ColumnKind, WidgetState, WidgetState]> = [
    ["text", { widget: "select", value: "Maya" }, { widget: "select", value: "Maya" }],
    ["text", { widget: "select", value: null }, { widget: "select", value: null }],
    ["text", { widget: "select", value: "  " }, { widget: "select", value: null }],
    ["boolean", { widget: "radio", value: "true" }, { widget: "radio", value: "true" }],
    ["boolean", { widget: "toggle", on: true }, { widget: "toggle", on: true }],
    ["boolean", { widget: "toggle", on: false }, { widget: "toggle", on: false }],
    ["text", { widget: "toggle", on: true }, { widget: "toggle", on: false }],
    ["text", { widget: "search", text: "  san " }, { widget: "search", text: "san" }],
    ["text", { widget: "search", text: "" }, { widget: "search", text: "" }],
    ["integer", { widget: "atMost", value: "150" }, { widget: "atMost", value: 150 }],
    ["integer", { widget: "atMost", value: "" }, { widget: "atMost", value: null }],
    ["integer", { widget: "atMost", value: Number.NaN }, { widget: "atMost", value: null }],
    ["decimal", { widget: "atLeast", value: 1.5 }, { widget: "atLeast", value: 1.5 }],
    ["decimal", { widget: "atLeast", value: undefined }, { widget: "atLeast", value: null }],
    ["integer", { widget: "range", from: "1990", to: 2025 }, { widget: "range", from: 1990, to: 2025 }],
    ["integer", { widget: "range", from: null, to: 2025 }, { widget: "range", from: null, to: 2025 }],
    ["integer", { widget: "range", from: 1990, to: "" }, { widget: "range", from: 1990, to: null }],
    ["integer", { widget: "range", from: 9, to: 1 }, { widget: "range", from: null, to: null }],
    ["date", { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }, { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }],
    ["date", { widget: "dateRange", from: "2024-01-01", to: null }, { widget: "dateRange", from: "2024-01-01", to: null }],
    ["timestamp", { widget: "dateRange", from: null, to: "2024-03-31" }, { widget: "dateRange", from: null, to: "2024-03-31" }],
    ["timestamp", { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }, { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }],
    ["timestamp", { widget: "dateRange", from: "", to: "" }, { widget: "dateRange", from: null, to: null }],
    ["text", { widget: "checkbox", values: ["Maya", "Zapoteco"] }, { widget: "checkbox", values: ["Maya", "Zapoteco"] }],
    ["text", { widget: "checkbox", values: ["b", "a", "b"] }, { widget: "checkbox", values: ["b", "a"] }],
    ["text", { widget: "checkbox", values: [] }, { widget: "checkbox", values: [] }],
    ["boolean", { widget: "checkbox", values: ["false"] }, { widget: "checkbox", values: ["false"] }],
    ["integer", { widget: "checkbox", values: ["2020", "150"] }, { widget: "checkbox", values: ["2020", "150"] }],
  ];

  it.each(roundTrips)("%s %j decodes to %j, also after JSON, and re-encodes byte-identically", (kind, state, expected) => {
    const encoded = encodeControl(base(state.widget), state, kind);
    expect(decodeControl(encoded, kind)).toEqual(expected);
    const viaJson = JSON.parse(JSON.stringify(encoded)) as FilterControl;
    expect(decodeControl(viaJson, kind)).toEqual(expected);
    const decoded = decodeControl(viaJson, kind);
    expect(decoded).not.toBeNull();
    expect(JSON.stringify(encodeControl(viaJson, decoded as WidgetState, kind))).toBe(JSON.stringify(encoded));
  });

  it("returns null for an engine type the bar cannot show", () => {
    expect(decodeControl({ id: "u", type: "checkbox" as never, column: "c", value: "x" })).toBeNull();
  });

  it("does not modify the stored control", () => {
    const control = Object.freeze({ id: "f", type: "slider", column: "c", value: Object.freeze([1, 2]) }) as FilterControl;
    expect(() => decodeControl(control, "integer")).not.toThrow();
  });

  it("emptyWidgetState is the decoded state of a control without value", () => {
    for (const widget of FILTER_WIDGETS) {
      expect(decodeControl(base(widget), "integer")).toEqual(emptyWidgetState(widget));
    }
  });
});

describe("legacy and AI-made controls", () => {
  const legacy: Array<[string, ControlDefinition, FilterWidget | null, WidgetState | null]> = [
    ["dropdown", { id: "1", type: "dropdown", column: "c", value: "Maya", options: ["Maya", "Otro"] }, "select", { widget: "select", value: "Maya" }],
    ["dropdown without value", { id: "1", type: "dropdown", column: "c" }, "select", { widget: "select", value: null }],
    ["dropdown with a number value", { id: "1", type: "dropdown", column: "c", value: 2020 }, "select", { widget: "select", value: "2020" }],
    ["text", { id: "2", type: "text", column: "c", value: "san" }, "search", { widget: "search", text: "san" }],
    ["slider scalar", { id: "3", type: "slider", column: "c", value: 50, min: 0, max: 100 }, "atMost", { widget: "atMost", value: 50 }],
    ["slider scalar as text", { id: "3", type: "slider", column: "c", value: "50" }, "atMost", { widget: "atMost", value: 50 }],
    ["slider without value", { id: "3", type: "slider", column: "c", min: 0, max: 100 }, "atMost", { widget: "atMost", value: null }],
    ["slider array", { id: "4", type: "slider", column: "c", value: [10, 50], min: 0, max: 100 }, "range", { widget: "range", from: 10, to: 50 }],
    ["slider array to OPEN_MAX", { id: "5", type: "slider", column: "c", value: [10, OPEN_MAX] }, "atLeast", { widget: "atLeast", value: 10 }],
    ["slider array from OPEN_MIN", { id: "5", type: "slider", column: "c", value: [OPEN_MIN, 7] }, "range", { widget: "range", from: null, to: 7 }],
    ["slider array of garbage", { id: "5", type: "slider", column: "c", value: ["a", "b"] }, "range", { widget: "range", from: null, to: null }],
    ["date array", { id: "6", type: "date", column: "c", value: ["2024-01-01", "2024-03-31"] }, "dateRange", { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }],
    ["date scalar", { id: "7", type: "date", column: "c", value: "2024-01-15" }, "dateRange", { widget: "dateRange", from: "2024-01-15", to: "2024-01-15" }],
    ["date with times", { id: "7", type: "date", column: "c", value: ["2024-01-01T00:00:00Z", "2024-03-31 10:00:00"] }, "dateRange", { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }],
    ["date without value", { id: "8", type: "date", column: "c" }, "dateRange", { widget: "dateRange", from: null, to: null }],
    ["unknown type", { id: "9", type: "checkbox" as never, column: "c", value: "x" }, null, null],
    ["dropdown with an array", { id: "10", type: "dropdown", column: "c", value: ["a", "b"] }, "checkbox", { widget: "checkbox", values: ["a", "b"] }],
    ["dropdown with an array of numbers", { id: "10", type: "dropdown", column: "c", value: [1, 2.5] }, "checkbox", { widget: "checkbox", values: ["1", "2.5"] }],
    ["dropdown with blank items", { id: "10", type: "dropdown", column: "c", value: [" ", "a", null, ""] }, "checkbox", { widget: "checkbox", values: ["a"] }],
    ["dropdown with an empty array", { id: "10", type: "dropdown", column: "c", value: [] }, "checkbox", { widget: "checkbox", values: [] }],
  ];

  it.each(legacy)("%s", (_name, control, widget, state) => {
    const before = JSON.stringify(control);
    expect(inferWidget(control)).toBe(widget);
    expect(resolveWidget(control)).toBe(widget);
    expect(decodeControl(control, "integer")).toEqual(state);
    expect(JSON.stringify(control)).toBe(before);
  });

  it("a stored widget that disagrees with the engine type or the value shape is ignored", () => {
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "select", value: 3 })).toBe("atMost");
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "atLeast", value: 3 })).toBe("atMost");
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "atLeast", value: [1, 5] })).toBe("range");
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "atMost", value: [1, 5] })).toBe("range");
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "range", value: [1, OPEN_MAX] })).toBe("range");
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "atLeast" })).toBe("atLeast");
    expect(resolveWidget({ id: "a", type: "slider", column: "c", widget: "range" })).toBe("range");
    expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget: "toggle", value: "true" })).toBe("toggle");
    expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget: "radio" })).toBe("radio");
    expect(resolveWidget({ id: "a", type: "text", column: "c", widget: "search", value: "x" })).toBe("search");
    expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget: "nope" as never })).toBe("select");
  });

  it("a dropdown with an array value is always shown as checkbox, and checkbox with a scalar as select", () => {
    for (const widget of ["select", "radio", "toggle", "checkbox", undefined] as const) {
      expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget, value: ["x"] })).toBe("checkbox");
      expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget, value: [" "] })).toBe("checkbox");
    }
    expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget: "checkbox", value: "x" })).toBe("select");
    expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget: "checkbox" })).toBe("checkbox");
    expect(resolveWidget({ id: "a", type: "dropdown", column: "c", widget: "checkbox", value: "  " })).toBe("checkbox");
  });

  it("an unusable old or AI-made value shows as empty, and editing writes the canonical form", async () => {
    const blankText: FilterControl = { id: "t", type: "text", column: "n", value: "   " };
    expect(decodeControl(blankText, "text")).toEqual({ widget: "search", text: "" });
    expect(encodeControl(blankText, { widget: "search", text: "ab" }, "text")).toEqual({ id: "t", type: "text", column: "n", widget: "search", value: "ab" });
    expect(await sqlFor([blankText])).toBe(BASE);

    const partial: FilterControl = { id: "s", type: "slider", column: "n", value: [5, ""] };
    expect(decodeControl(partial, "integer")).toEqual({ widget: "range", from: null, to: null });
    expect(encodeControl(partial, { widget: "range", from: 1, to: null }, "integer")).toEqual({ id: "s", type: "slider", column: "n", widget: "range", value: [1, OPEN_MAX] });
    expect(await sqlFor([partial])).toBe(BASE);

    const blankDate: FilterControl = { id: "d", type: "date", column: "f", value: ["2024-01-01", " "] };
    expect(decodeControl(blankDate, "date")).toEqual({ widget: "dateRange", from: null, to: null });
    expect(clearControl(blankDate)).toEqual({ id: "d", type: "date", column: "f", widget: "dateRange" });

    const blankList: FilterControl = { id: "l", type: "dropdown", column: "c", value: [" ", ""] };
    expect(decodeControl(blankList, "text")).toEqual({ widget: "checkbox", values: [] });
    expect(encodeControl(blankList, { widget: "checkbox", values: ["a"] }, "text")).toEqual({ id: "l", type: "dropdown", column: "c", widget: "checkbox", value: ["a"] });
  });

  it("reads controls made by the AI assistant (normalizeAIGraphPlan) without rewriting them", async () => {
    const plan = normalizeAIGraphPlan(
      {
        nodes: [
          {
            id: "f",
            type: "controls",
            config: {
              controls: [
                { id: "a", type: "dropdown", column: "lengua", value: "Maya", options: ["Maya", 3] },
                { id: "b", type: "slider", column: "anio", value: [1990, 2025], min: "1900", max: 2030 },
                { id: "c", type: "text", column: "nombre" },
                { id: "d", type: "slider", column: "pct", value: 5 },
                { id: "e", type: "date", column: "fecha", value: "2024-01-01" },
                { id: "x", type: "select", column: "nope", value: "y" },
              ],
            },
          },
        ],
        edges: [],
      },
      []
    );
    const config = plan?.nodes[0]?.config as ControlsConfig;
    const controls = config.controls as FilterControl[];
    expect(controls.map((control) => control.id)).toEqual(["a", "b", "c", "d", "e"]);
    const before = JSON.stringify(controls);

    expect(controls.map((control) => resolveWidget(control))).toEqual(["select", "range", "search", "atMost", "dateRange"]);
    expect(controls.map((control) => isControlActive(control))).toEqual([true, true, false, true, true]);
    for (const control of controls) expect(isControlActive(control)).toBe(await executorAddsCondition(control));
    expect(decodeControl(controls[1], "integer")).toEqual({ widget: "range", from: 1990, to: 2025 });
    expect(await sqlFor(controls)).toBe(
      `${BASE} WHERE "lengua" = 'Maya' AND "anio" BETWEEN 1990 AND 2025 AND "pct" <= 5 AND "fecha" = '2024-01-01'`
    );
    expect(JSON.stringify(controls)).toBe(before);

    // the AI keeps a `value: undefined` key on the "nombre" control: clearing and signatures cope with it
    expect("value" in controls[2]).toBe(true);
    expect(clearControl(controls[2])).toEqual({ id: "c", type: "text", column: "nombre", widget: "search" });
    expect(executionSignature(controls)).not.toContain('"c"');
  });
});

describe("clearControl / clearAllControls", () => {
  it("removes the value key, writes the resolved widget and keeps the rest", () => {
    const control: FilterControl = { id: "r", type: "slider", column: "anio", value: [1990, 2025], label: "Año", min: 0 };
    const cleared = clearControl(control);
    expect(cleared).toEqual({ id: "r", type: "slider", column: "anio", label: "Año", min: 0, widget: "range" });
    expect("value" in cleared).toBe(false);
    expect(resolveWidget(cleared)).toBe("range");
    expect(control.value).toEqual([1990, 2025]);
  });

  it("returns the same object when there is no value key, so untouched controls stay byte-identical", () => {
    const control: FilterControl = { id: "n", type: "dropdown", column: "c" };
    expect(clearControl(control)).toBe(control);
  });

  it("a cleared list of several values stays a checkbox", () => {
    expect(clearControl({ id: "k", type: "dropdown", column: "c", value: ["a", "b"] })).toEqual({ id: "k", type: "dropdown", column: "c", widget: "checkbox" });
  });

  it("does not invent a widget for an unknown engine type", () => {
    const control = { id: "u", type: "checkbox", column: "c", value: "x" } as unknown as FilterControl;
    expect(clearControl(control)).toEqual({ id: "u", type: "checkbox", column: "c" });
  });

  it("clears everything in one list, keeping identity of untouched entries", async () => {
    const untouched: FilterControl = { id: "a", type: "text", column: "c" };
    const list: FilterControl[] = [untouched, { id: "b", type: "dropdown", column: "d", value: "x" }];
    const cleared = clearAllControls(list);
    expect(cleared[0]).toBe(untouched);
    expect(cleared[1]).toEqual({ id: "b", type: "dropdown", column: "d", widget: "select" });
    expect(countActiveControls(cleared)).toBe(0);
    expect(await sqlFor(cleared)).toBe(BASE);
  });
});

describe("createControl / reconfigureControl", () => {
  it("creates an inactive control with the engine type of the widget", () => {
    for (const widget of FILTER_WIDGETS) {
      const control = createControl("id1", "col", widget);
      const flag = widget === "search" ? { caseInsensitive: true } : {};
      expect(control).toEqual({ id: "id1", type: engineTypeForWidget(widget), column: "col", widget, ...flag });
      expect(isControlActive(control)).toBe(false);
    }
  });

  it("a new search ignores case: the executor uses ILIKE once it has a value", async () => {
    const created = createControl("s", "nombre", "search");
    expect(created).toEqual({ id: "s", type: "text", column: "nombre", widget: "search", caseInsensitive: true });
    const typed = encodeControl(created, { widget: "search", text: " Ana " }, "text");
    expect(typed).toEqual({ id: "s", type: "text", column: "nombre", widget: "search", caseInsensitive: true, value: "Ana" });
    expect(await sqlFor([typed])).toBe(`${BASE} WHERE "nombre" ILIKE '%Ana%'`);
  });

  it("switching to «Buscar texto» adds the flag; switching away removes it; same widget keeps it as it is", async () => {
    const select: FilterControl = { id: "x", type: "dropdown", column: "a", widget: "select", value: "v" };
    const toSearch = reconfigureControl(select, { widget: "search" });
    expect(toSearch).toEqual({ id: "x", type: "text", column: "a", widget: "search", caseInsensitive: true });
    expect(reconfigureControl(toSearch, { widget: "select" })).toEqual({ id: "x", type: "dropdown", column: "a", widget: "select" });
    expect(reconfigureControl(toSearch, { column: "b", widget: "search" })).toEqual({ id: "x", type: "text", column: "b", widget: "search", caseInsensitive: true });

    // A search saved before the flag existed keeps LIKE when moved to another text column.
    const old: FilterControl = { id: "o", type: "text", column: "a", value: "Ana" };
    const moved = reconfigureControl(old, { column: "b", widget: "search" });
    expect(moved).toEqual({ id: "o", type: "text", column: "b", widget: "search" });
    expect(await sqlFor([encodeControl(moved, { widget: "search", text: "Ana" }, "text")])).toBe(`${BASE} WHERE "b" LIKE '%Ana%'`);
    // Typing in the bar never adds or removes the flag.
    expect(encodeControl(old, { widget: "search", text: "" }, "text")).toEqual({ id: "o", type: "text", column: "a", widget: "search" });
    const insensitive: FilterControl = { ...old, caseInsensitive: true };
    expect(encodeControl(insensitive, { widget: "search", text: "" }, "text").caseInsensitive).toBe(true);
    expect(clearControl(insensitive).caseInsensitive).toBe(true);
  });

  it("changing the column or the widget clears the value and keeps the texts", () => {
    const control: FilterControl = { id: "x", type: "dropdown", column: "a", widget: "select", value: "v", label: "L", allLabel: "Todas" };
    expect(reconfigureControl(control, { column: "b" })).toEqual({ id: "x", type: "dropdown", column: "b", widget: "select", label: "L", allLabel: "Todas" });
    expect(reconfigureControl(control, { widget: "range" })).toEqual({ id: "x", type: "slider", column: "a", widget: "range", label: "L", allLabel: "Todas" });
    expect(control.value).toBe("v");
  });

  it("reconfiguring a legacy control writes its resolved widget", () => {
    const legacy: FilterControl = { id: "x", type: "slider", column: "a", value: [1, 2] };
    expect(reconfigureControl(legacy, { column: "b" })).toEqual({ id: "x", type: "slider", column: "b", widget: "range" });
  });
});

describe("executionSignature", () => {
  const a: FilterControl = { id: "a", type: "dropdown", column: "c", widget: "select", value: "x", label: "L" };
  const b: FilterControl = { id: "b", type: "slider", column: "n", widget: "range", value: [1, 2] };
  const off: FilterControl = { id: "o", type: "text", column: "t", widget: "search" };

  it("is the JSON of {id, type, column, value} of the active controls, in order", () => {
    expect(executionSignature([a, off, b])).toBe(
      JSON.stringify([
        { id: "a", type: "dropdown", column: "c", value: "x" },
        { id: "b", type: "slider", column: "n", value: [1, 2] },
      ])
    );
    expect(executionSignature([])).toBe("[]");
    expect(executionSignature(undefined)).toBe("[]");
  });

  it("ignores texts and inactive controls, changes with values, columns and order", () => {
    const sig = executionSignature([a, b]);
    expect(executionSignature([{ ...a, label: "Otro", allLabel: "x", suffix: "y" }, b, off])).toBe(sig);
    expect(executionSignature([{ ...a, value: "y" }, b])).not.toBe(sig);
    expect(executionSignature([{ ...a, column: "z" }, b])).not.toBe(sig);
    expect(executionSignature([b, a])).not.toBe(sig);
  });

  it("counts the controls the executor uses, so an unusable value does not change it", () => {
    expect(executionSignature([a, { id: "w", type: "text", column: "t", value: "   " }])).toBe(executionSignature([a]));
    expect(executionSignature([a, { id: "w", type: "slider", column: "n", value: [5, ""] }])).toBe(executionSignature([a]));
    expect(executionSignature([{ id: "l", type: "dropdown", column: "c", value: [" "] }])).toBe("[]");
    expect(executionSignature([{ id: "l", type: "dropdown", column: "c", value: ["x", "y"] }])).toBe(
      JSON.stringify([{ id: "l", type: "dropdown", column: "c", value: ["x", "y"] }])
    );
  });

  it("includes the case flag of text controls (it changes LIKE to ILIKE) and nothing else of it", () => {
    const search: FilterControl = { id: "s", type: "text", column: "t", widget: "search", value: "ana" };
    const plain = executionSignature([search]);
    expect(executionSignature([{ ...search, caseInsensitive: true }])).not.toBe(plain);
    expect(executionSignature([{ ...search, caseInsensitive: false }])).toBe(plain);
    expect(executionSignature([{ ...search, caseInsensitive: true, value: undefined }])).toBe("[]");
    expect(executionSignature([{ ...a, caseInsensitive: true }])).toBe(executionSignature([a]));
  });

  it("is stable across a JSON round trip", () => {
    const list = [a, b, off];
    expect(executionSignature(JSON.parse(JSON.stringify(list)))).toBe(executionSignature(list));
  });
});

describe("small helpers and constants", () => {
  it("open bounds are finite, JSON-safe and print as the executor expects", () => {
    expect(OPEN_MAX).toBe(Number.MAX_VALUE);
    expect(OPEN_MIN).toBe(-Number.MAX_VALUE);
    expect(JSON.parse(JSON.stringify([OPEN_MIN, OPEN_MAX]))).toEqual([OPEN_MIN, OPEN_MAX]);
    expect(`${OPEN_MAX}`).toBe(MAX);
    expect(OPEN_DATE_MIN).toBe("0001-01-01");
    expect(OPEN_DATE_MAX).toBe("9999-12-31");
    expect(TIMESTAMP_END_OF_DAY).toBe(" 23:59:59.999999");
    expect(OPEN_TIMESTAMP_MAX).toBe("9999-12-31 23:59:59.999999");
    // Stage 2: the step passes every row through when no filter has a value; the stage-1 switch is gone.
    expect("NO_ACTIVE_FILTER_BLOCKS_DOWNSTREAM" in encoding).toBe(false);
  });

  it("maps widgets to engine types", () => {
    expect(FILTER_WIDGETS.map(engineTypeForWidget)).toEqual([
      "dropdown", "dropdown", "dropdown", "dropdown", "text", "slider", "slider", "slider", "date",
    ]);
    expect(FILTER_WIDGETS).toEqual(["select", "radio", "checkbox", "toggle", "search", "atLeast", "atMost", "range", "dateRange"]);
    expect(FILTER_WIDGETS.every(isFilterWidget)).toBe(true);
    expect(isFilterWidget("nope")).toBe(false);
    expect(isFilterWidget(undefined)).toBe(false);
  });

  it("parseNumberInput accepts plain decimal numbers only", () => {
    expect(parseNumberInput(3)).toBe(3);
    expect(parseNumberInput("  -3.5 ")).toBe(-3.5);
    expect(parseNumberInput(".5")).toBe(0.5);
    expect(parseNumberInput("5.")).toBe(5);
    expect(parseNumberInput("+7")).toBe(7);
    expect(parseNumberInput("1E3")).toBe(1000);
    expect(parseNumberInput(-0)).toBe(0);
    expect(Object.is(parseNumberInput("-0"), 0)).toBe(true);
    for (const bad of ["", " ", "abc", "1,5", "0x1", "1e", "--1", "Infinity", "NaN", "1e400", null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(parseNumberInput(bad as never)).toBeNull();
    }
  });

  it("parseDateInput accepts real YYYY-MM-DD dates only", () => {
    expect(parseDateInput("2024-02-29")).toBe("2024-02-29");
    expect(parseDateInput(" 0001-01-01 ")).toBe("0001-01-01");
    for (const bad of ["", "  ", null, undefined, "2023-02-29", "2024-13-01", "2024-00-10", "2024-1-1", "20240101", "2024-01-01T00:00"]) {
      expect(parseDateInput(bad)).toBeNull();
    }
  });

  it("effectiveOnValue defaults to true on BOOLEAN columns only", () => {
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c" }, "boolean")).toBe("true");
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c", onValue: "false" }, "boolean")).toBe("false");
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c" }, "text")).toBeNull();
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c" }, undefined)).toBeNull();
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c", onValue: " Sí " }, "text")).toBe(" Sí ");
  });

  it("effectiveOnValue never gives a BOOLEAN column anything but \"true\" / \"false\" (DuckDB rejects other text)", () => {
    for (const onValue of ["Sí", "sí", "si", "Activo", "TRUE", " true", "1"]) {
      expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c", onValue }, "boolean")).toBe("true");
      const stored = encodeControl({ id: "t", type: "dropdown", column: "c", onValue }, { widget: "toggle", on: true }, "boolean");
      expect(stored.value).toBe("true");
    }
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c", onValue: "true" }, "boolean")).toBe("true");
    expect(effectiveOnValue({ id: "t", type: "dropdown", column: "c", onValue: "Activo" }, "text")).toBe("Activo");
  });

  it("isExactIntegerOption accepts only integer option texts a stored number gives back unchanged", () => {
    for (const ok of ["0", "1990", "-5", String(Number.MAX_SAFE_INTEGER), String(-Number.MAX_SAFE_INTEGER)]) {
      expect(isExactIntegerOption(ok)).toBe(true);
    }
    for (const bad of ["9007199254740992", "9007199254740993", "-9007199254740993", "01", "1.0", "1e3", "", "abc", "1.5"]) {
      expect(isExactIntegerOption(bad)).toBe(false);
    }
  });

  it("dateEndStoredForOtherKind flags a bare end date running against a TIMESTAMP column", () => {
    const date = (value: unknown): FilterControl => ({ id: "d", type: "date", column: "c", widget: "dateRange", value });
    expect(dateEndStoredForOtherKind(date(["2024-01-01", "2024-01-31"]), "timestamp")).toBe(true);
    expect(dateEndStoredForOtherKind(date("2024-01-31"), "timestamp")).toBe(true);
    expect(dateEndStoredForOtherKind(date(["2024-01-01", `2024-01-31${TIMESTAMP_END_OF_DAY}`]), "timestamp")).toBe(false);
    expect(dateEndStoredForOtherKind(date(["2024-01-01", OPEN_DATE_MAX]), "timestamp")).toBe(false);
    expect(dateEndStoredForOtherKind(date(["2024-01-01", OPEN_TIMESTAMP_MAX]), "timestamp")).toBe(false);
    expect(dateEndStoredForOtherKind(date(["2024-01-01", "2024-01-31"]), "date")).toBe(false);
    expect(dateEndStoredForOtherKind(date(["2024-01-01", `2024-01-31${TIMESTAMP_END_OF_DAY}`]), "date")).toBe(false);
    expect(dateEndStoredForOtherKind({ id: "d", type: "date", column: "c", widget: "dateRange" }, "timestamp")).toBe(false);
    expect(dateEndStoredForOtherKind({ id: "d", type: "dropdown", column: "c", value: "2024-01-31" }, "timestamp")).toBe(false);
    // Editing the control re-encodes it with the whole last day.
    const reencoded = encodeControl(date(["2024-01-01", "2024-01-31"]), { widget: "dateRange", from: "2024-01-01", to: "2024-01-31" }, "timestamp");
    expect(dateEndStoredForOtherKind(reencoded, "timestamp")).toBe(false);
  });
});

describe("toggleCheckboxValue", () => {
  const listed = ["Maya", "Náhuatl", "Zapoteco"];

  it("adds and removes a value, keeping the order of the listed options", () => {
    expect(toggleCheckboxValue([], "Zapoteco", true, listed)).toEqual(["Zapoteco"]);
    expect(toggleCheckboxValue(["Zapoteco"], "Maya", true, listed)).toEqual(["Maya", "Zapoteco"]);
    expect(toggleCheckboxValue(["Maya", "Zapoteco"], "Náhuatl", true, listed)).toEqual(["Maya", "Náhuatl", "Zapoteco"]);
    expect(toggleCheckboxValue(["Maya", "Náhuatl", "Zapoteco"], "Náhuatl", false, listed)).toEqual(["Maya", "Zapoteco"]);
    expect(toggleCheckboxValue(["Maya"], "Maya", false, listed)).toEqual([]);
  });

  it("never duplicates, and keeps checked values that are not listed after the listed ones", () => {
    expect(toggleCheckboxValue(["Maya"], "Maya", true, listed)).toEqual(["Maya"]);
    expect(toggleCheckboxValue(["Otro", "Maya", "Otro"], "Zapoteco", true, listed)).toEqual(["Maya", "Zapoteco", "Otro"]);
  });

  it("writes an IN with the listed order through encodeControl", async () => {
    const control: FilterControl = { id: "k", type: "dropdown", column: "col", widget: "checkbox" };
    const values = toggleCheckboxValue(toggleCheckboxValue([], "Zapoteco", true, listed), "Maya", true, listed);
    expect(await sqlFor([encodeControl(control, { widget: "checkbox", values }, "text")])).toBe(`${BASE} WHERE "col" IN ('Maya', 'Zapoteco')`);
  });
});
