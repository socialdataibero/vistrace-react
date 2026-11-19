import { describe, expect, it } from "vitest";
import {
  RADIO_MAX_OPTIONS,
  RANGE_SELECT_MAX_DISTINCT,
  classifyColumnType,
  columnExclusionReason,
  defaultWidgetForKind,
  isWidgetAllowedForKind,
  listFilterableColumns,
  sortOptionValues,
  widgetsForKind,
} from "./columnKinds";
import { FILTER_WIDGETS } from "./types";
import type { ColumnKind } from "./types";

describe("classifyColumnType", () => {
  const table: Array<[string, ColumnKind]> = [
    // text
    ["VARCHAR", "text"],
    ["varchar", "text"],
    ["VARCHAR(255)", "text"],
    ["TEXT", "text"],
    ["STRING", "text"],
    ["CHAR", "text"],
    ["BPCHAR", "text"],
    // integers, signed and unsigned
    ["TINYINT", "integer"],
    ["SMALLINT", "integer"],
    ["INTEGER", "integer"],
    ["INT", "integer"],
    ["BIGINT", "integer"],
    ["HUGEINT", "integer"],
    ["UTINYINT", "integer"],
    ["USMALLINT", "integer"],
    ["UINTEGER", "integer"],
    ["UBIGINT", "integer"],
    ["UHUGEINT", "integer"],
    ["INT1", "integer"],
    ["INT2", "integer"],
    ["INT4", "integer"],
    ["INT8", "integer"],
    ["  bigint  ", "integer"],
    // decimals
    ["DOUBLE", "decimal"],
    ["FLOAT", "decimal"],
    ["REAL", "decimal"],
    ["FLOAT4", "decimal"],
    ["FLOAT8", "decimal"],
    ["DECIMAL", "decimal"],
    ["DECIMAL(10,2)", "decimal"],
    ["DECIMAL(18, 3)", "decimal"],
    ["decimal(4,0)", "decimal"],
    ["NUMERIC(12,4)", "decimal"],
    ["NUMERIC", "decimal"],
    // dates and timestamps
    ["DATE", "date"],
    ["TIMESTAMP", "timestamp"],
    ["DATETIME", "timestamp"],
    ["TIMESTAMP WITH TIME ZONE", "timestamp"],
    ["TIMESTAMPTZ", "timestamp"],
    ["TIMESTAMP_S", "timestamp"],
    ["TIMESTAMP_MS", "timestamp"],
    ["TIMESTAMP_US", "timestamp"],
    ["timestamp  with  time zone", "timestamp"],
    // booleans
    ["BOOLEAN", "boolean"],
    ["BOOL", "boolean"],
    ["LOGICAL", "boolean"],
    // not filterable
    ["TIMESTAMP_NS", "unsupported"],
    ["TIME", "unsupported"],
    ["TIMETZ", "unsupported"],
    ["TIME WITH TIME ZONE", "unsupported"],
    ["INTERVAL", "unsupported"],
    ["JSON", "unsupported"],
    ["GEOMETRY", "unsupported"],
    ["BLOB", "unsupported"],
    ["UUID", "unsupported"],
    ["BIT", "unsupported"],
    ["VARCHAR[]", "unsupported"],
    ["INTEGER[]", "unsupported"],
    ["DECIMAL(10,2)[]", "unsupported"],
    ["INTEGER[3]", "unsupported"],
    ["STRUCT(a INTEGER, b VARCHAR)", "unsupported"],
    ["MAP(VARCHAR, INTEGER)", "unsupported"],
    ["UNION(a INTEGER, b VARCHAR)", "unsupported"],
    ["ENUM('a', 'b')", "unsupported"],
    ["DATE[]", "unsupported"],
    ["", "unsupported"],
    ["   ", "unsupported"],
  ];

  it.each(table)("%j is %s", (type, kind) => {
    expect(classifyColumnType(type)).toBe(kind);
  });

  it("treats a missing type as unsupported", () => {
    expect(classifyColumnType(undefined)).toBe("unsupported");
    expect(classifyColumnType(null)).toBe("unsupported");
  });
});

describe("widgets per kind", () => {
  it("lists the widgets each kind allows, in catalog order", () => {
    expect(widgetsForKind("text")).toEqual(["select", "radio", "checkbox", "toggle", "search"]);
    expect(widgetsForKind("integer")).toEqual(["select", "radio", "checkbox", "atLeast", "atMost", "range"]);
    expect(widgetsForKind("decimal")).toEqual(["select", "radio", "checkbox", "atLeast", "atMost", "range"]);
    expect(widgetsForKind("date")).toEqual(["dateRange"]);
    expect(widgetsForKind("timestamp")).toEqual(["dateRange"]);
    expect(widgetsForKind("boolean")).toEqual(["select", "radio", "checkbox", "toggle"]);
    expect(widgetsForKind("unsupported")).toEqual([]);
  });

  it("isWidgetAllowedForKind matches widgetsForKind", () => {
    const kinds: ColumnKind[] = ["text", "integer", "decimal", "date", "timestamp", "boolean", "unsupported"];
    for (const kind of kinds) {
      for (const widget of FILTER_WIDGETS) {
        expect(isWidgetAllowedForKind(widget, kind)).toBe(widgetsForKind(kind).includes(widget));
      }
    }
  });

  it("chooses the default widget by kind and distinct count", () => {
    expect(RANGE_SELECT_MAX_DISTINCT).toBe(200);
    expect(RADIO_MAX_OPTIONS).toBe(8);
    expect(defaultWidgetForKind("text")).toBe("select");
    expect(defaultWidgetForKind("integer", 200)).toBe("range");
    expect(defaultWidgetForKind("integer", 1)).toBe("range");
    expect(defaultWidgetForKind("integer", 201)).toBe("atLeast");
    expect(defaultWidgetForKind("integer")).toBe("atLeast");
    expect(defaultWidgetForKind("integer", null)).toBe("atLeast");
    expect(defaultWidgetForKind("decimal", 3)).toBe("atLeast");
    expect(defaultWidgetForKind("date")).toBe("dateRange");
    expect(defaultWidgetForKind("timestamp")).toBe("dateRange");
    expect(defaultWidgetForKind("boolean")).toBe("select");
    expect(defaultWidgetForKind("unsupported")).toBeNull();
  });
});

describe("which columns are offered", () => {
  it("says why a column is excluded", () => {
    expect(columnExclusionReason({ name: "lengua", type: "VARCHAR" })).toBeNull();
    expect(columnExclusionReason({ name: "año con espacio", type: "BIGINT" })).toBeNull();
    expect(columnExclusionReason({ name: 'dice "hola"', type: "VARCHAR" })).toBe("quoteInName");
    expect(columnExclusionReason({ name: "geom", type: "GEOMETRY" })).toBe("unsupportedType");
    expect(columnExclusionReason({ name: "", type: "VARCHAR" })).toBe("emptyName");
  });

  it("lists filterable columns with their kind, in source order", () => {
    expect(
      listFilterableColumns([
        { name: "lengua", type: "VARCHAR" },
        { name: "geom", type: "GEOMETRY" },
        { name: 'a"b', type: "VARCHAR" },
        { name: "anio", type: "BIGINT" },
        { name: "pct", type: "DOUBLE" },
        { name: "fecha", type: "DATE" },
        { name: "flag", type: "BOOLEAN" },
      ])
    ).toEqual([
      { name: "lengua", type: "VARCHAR", kind: "text" },
      { name: "anio", type: "BIGINT", kind: "integer" },
      { name: "pct", type: "DOUBLE", kind: "decimal" },
      { name: "fecha", type: "DATE", kind: "date" },
      { name: "flag", type: "BOOLEAN", kind: "boolean" },
    ]);
  });
});

describe("sortOptionValues", () => {
  it("sorts numeric options by value (the options query orders them as text)", () => {
    expect(sortOptionValues(["10", "2", "-1", "1.5"], "integer")).toEqual(["-1", "1.5", "2", "10"]);
    expect(sortOptionValues(["10.5", "9.25"], "decimal")).toEqual(["9.25", "10.5"]);
  });

  it("keeps the order of other kinds and does not modify the input", () => {
    const input = Object.freeze(["b", "a"]);
    expect(sortOptionValues(input, "text")).toEqual(["b", "a"]);
    expect(sortOptionValues(["true", "false"], "boolean")).toEqual(["true", "false"]);
  });
});
