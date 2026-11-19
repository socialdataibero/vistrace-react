import { describe, expect, it } from "vitest";
import { controlLabel, describeControl } from "./describe";
import { OPEN_DATE_MAX, OPEN_DATE_MIN, OPEN_MAX, OPEN_MIN, OPEN_TIMESTAMP_MAX, encodeControl } from "./encoding";
import type { FilterControl } from "./types";

const c = (control: Partial<FilterControl>): FilterControl => ({ id: "x", type: "dropdown", column: "col", ...control });

describe("controlLabel", () => {
  it("uses the trimmed label, or the column when the label is absent or blank", () => {
    expect(controlLabel(c({ label: "Lengua" }))).toBe("Lengua");
    expect(controlLabel(c({ label: "  Lengua  " }))).toBe("Lengua");
    expect(controlLabel(c({ label: "   " }))).toBe("col");
    expect(controlLabel(c({}))).toBe("col");
  });
});

describe("describeControl", () => {
  it("describes equality, toggles and searches", () => {
    expect(describeControl(c({ label: "Lengua", widget: "select", value: "Náhuatl" }), "text")).toEqual({
      label: "Lengua",
      column: "col",
      widget: "select",
      kind: "equals",
      values: ["Náhuatl"],
    });
    expect(describeControl(c({ widget: "toggle", value: "true" }), "boolean")).toMatchObject({ kind: "equals", widget: "toggle", values: ["true"] });
    expect(describeControl(c({ value: 2020 }), "integer")).toMatchObject({ kind: "equals", widget: "select", values: ["2020"] });
    expect(describeControl(c({ type: "text", label: "Nombre", value: "san" }), "text")).toMatchObject({
      label: "Nombre",
      kind: "contains",
      widget: "search",
      values: ["san"],
    });
  });

  it("describes several values as anyOf, each once, in stored order, whatever the widget says", () => {
    expect(describeControl(c({ label: "Lengua", widget: "checkbox", value: ["Maya", "Náhuatl"] }), "text")).toEqual({
      label: "Lengua",
      column: "col",
      widget: "checkbox",
      kind: "anyOf",
      values: ["Maya", "Náhuatl"],
    });
    expect(describeControl(c({ widget: "select", value: [" ", "b", "a", "b", null] }), "text")).toMatchObject({ kind: "anyOf", widget: "checkbox", values: ["b", "a"] });
    expect(describeControl(c({ value: [2020, 1990] }), "integer")).toMatchObject({ kind: "anyOf", values: ["2020", "1990"] });
    expect(describeControl(c({ value: ["true"] }), "boolean")).toMatchObject({ kind: "anyOf", values: ["true"] });
    expect(describeControl(c({ value: [" ", ""] }), "text")).toMatchObject({ kind: "inactive", values: [] });
    expect(describeControl(c({ value: [] }), "text")).toMatchObject({ kind: "inactive", values: [] });
  });

  it("describes numeric filters with numbers", () => {
    expect(describeControl(c({ type: "slider", widget: "atLeast", value: [1, OPEN_MAX] }), "decimal")).toMatchObject({ kind: "atLeast", values: [1] });
    expect(describeControl(c({ type: "slider", widget: "atMost", value: 150 }), "integer")).toMatchObject({ kind: "atMost", values: [150] });
    expect(describeControl(c({ type: "slider", value: "150" }), "integer")).toMatchObject({ kind: "atMost", values: [150] });
    expect(describeControl(c({ type: "slider", widget: "range", value: [1990, 2025] }), "integer")).toMatchObject({ kind: "between", widget: "range", values: [1990, 2025] });
    // Hand-edited values are described with the number the executor applies (Number(v)).
    expect(describeControl(c({ type: "slider", value: "  " }), "integer")).toMatchObject({ kind: "atMost", values: [0] });
    expect(describeControl(c({ type: "slider", value: "0x10" }), "integer")).toMatchObject({ kind: "atMost", values: [16] });
    expect(describeControl(c({ type: "slider", value: true }), "integer")).toMatchObject({ kind: "atMost", values: [1] });
    expect(describeControl(c({ type: "slider", value: [" ", 10] }), "integer")).toMatchObject({ kind: "between", values: [0, 10] });
    expect(describeControl(c({ type: "slider", widget: "range", value: [OPEN_MIN, 2025] }), "integer")).toMatchObject({ kind: "atMost", values: [2025] });
    expect(describeControl(c({ type: "slider", widget: "range", value: [1990, OPEN_MAX] }), "integer")).toMatchObject({ kind: "atLeast", values: [1990] });
  });

  it("describes date ranges, hiding the end-of-day time of timestamps", () => {
    const both = encodeControl(c({ type: "date" }), { widget: "dateRange", from: "2024-01-01", to: "2024-03-31" }, "timestamp");
    expect(describeControl(both, "timestamp")).toMatchObject({ kind: "between", widget: "dateRange", values: ["2024-01-01", "2024-03-31"] });
    expect(describeControl(c({ type: "date", value: ["2024-01-01", OPEN_DATE_MAX] }), "date")).toMatchObject({ kind: "from", values: ["2024-01-01"] });
    expect(describeControl(c({ type: "date", value: ["2024-01-01", OPEN_TIMESTAMP_MAX] }), "timestamp")).toMatchObject({ kind: "from", values: ["2024-01-01"] });
    expect(describeControl(c({ type: "date", value: [OPEN_DATE_MIN, "2024-03-31 23:59:59.999999"] }), "timestamp")).toMatchObject({ kind: "to", values: ["2024-03-31"] });
    expect(describeControl(c({ type: "date", value: [OPEN_DATE_MIN, "2024-03-31"] }), "date")).toMatchObject({ kind: "to", values: ["2024-03-31"] });
    expect(describeControl(c({ type: "date", value: "2024-01-15" }), "date")).toMatchObject({ kind: "equals", values: ["2024-01-15"] });
  });

  it("never alters a text column's literal value", () => {
    expect(describeControl(c({ type: "date", value: ["a", "2024-03-31 23:59:59.999999"] }), "text")).toMatchObject({
      kind: "between",
      values: ["a", "2024-03-31 23:59:59.999999"],
    });
  });

  it("is inactive when the executor would not use the control", () => {
    for (const control of [
      c({}),
      c({ value: "" }),
      c({ value: "   " }),
      c({ type: "slider", value: [1, null] }),
      c({ type: "date", value: [" ", "2024-01-01"] }),
      c({ column: "", value: "x" }),
    ]) {
      expect(describeControl(control, "text")).toMatchObject({ kind: "inactive", values: [] });
    }
    expect(describeControl(c({ type: "checkbox" as never, value: "x" }))).toEqual({
      label: "col",
      column: "col",
      widget: null,
      kind: "inactive",
      values: [],
    });
  });

  it("treats a range open on both sides as inactive", () => {
    expect(describeControl(c({ type: "slider", value: [OPEN_MIN, OPEN_MAX] }), "integer")).toMatchObject({ kind: "inactive", values: [] });
    expect(describeControl(c({ type: "date", value: [OPEN_DATE_MIN, OPEN_DATE_MAX] }), "date")).toMatchObject({ kind: "inactive", values: [] });
  });

  it("keeps a legacy value that is not a number as text instead of NaN", () => {
    expect(describeControl(c({ type: "slider", value: "abc" }), "integer")).toMatchObject({ kind: "atMost", values: ["abc"] });
  });
});
