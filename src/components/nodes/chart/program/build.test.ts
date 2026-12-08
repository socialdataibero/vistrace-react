import { describe, expect, it } from "vitest";
import { arr, call, cond, lit, obj, ref, section, spread, stmt, sub } from "./build";
import { HELPER_NAMES } from "./helpers/catalog";

describe("program constructors", () => {
  it("builds nodes", () => {
    expect(lit(3)).toEqual({ kind: "lit", value: 3 });
    expect(ref("a")).toEqual({ kind: "ref", name: "a" });
    expect(arr([lit(1)])).toEqual({ kind: "arr", items: [lit(1)] });
    expect(sub(ref("a"), lit(1))).toEqual({ kind: "sub", left: ref("a"), right: lit(1) });
    expect(cond(lit(true), lit(1), lit(2))).toMatchObject({ kind: "cond" });
    expect(section([stmt("a", lit(1))])).toEqual({ statements: [{ name: "a", value: lit(1) }] });
  });

  it("obj accepts a record or entries, in order", () => {
    const fromRecord = obj({ a: lit(1), b: lit(2) });
    const fromEntries = obj([{ key: "a", value: lit(1) }, { key: "b", value: lit(2) }]);
    expect(fromRecord).toEqual(fromEntries);
    expect(obj([spread(ref("x"))])).toEqual({
      kind: "obj",
      entries: [{ spread: ref("x") }],
    });
  });

  it("call variants set the namespace", () => {
    expect(call.plot("barY", ref("d"))).toEqual({
      kind: "call",
      callee: { ns: "Plot", name: "barY" },
      args: [ref("d")],
    });
    expect(call.math("max", lit(1), lit(2)).kind).toBe("call");
    expect(call.helper("columna", ref("d"), lit("a"))).toMatchObject({
      callee: { ns: "helper", name: "columna" },
    });
    expect(call({ ns: "Math", name: "max" }, lit(1))).toMatchObject({ kind: "call" });
  });
});

describe("helper catalog", () => {
  it("has 32 unique names", () => {
    expect(HELPER_NAMES).toHaveLength(32);
    expect(new Set(HELPER_NAMES).size).toBe(32);
  });
});
