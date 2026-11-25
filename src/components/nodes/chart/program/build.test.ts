import { describe, expect, it } from "vitest";
import { arr, call, cond, lit, obj, ref, section, spread, stmt, sub } from "./build";
import {
  HELPER_DEPS,
  HELPER_NAMES,
  helperClosure,
  helpersUsedBy,
} from "./helpers/catalog";
import type { ChartProgram } from "./ast";

describe("program constructors", () => {
  it("builds nodes", () => {
    expect(lit(3)).toEqual({ kind: "lit", value: 3 });
    expect(ref("a")).toEqual({ kind: "ref", name: "a" });
    expect(arr([lit(1)])).toEqual({ kind: "arr", items: [lit(1)] });
    expect(sub(ref("a"), lit(1))).toEqual({ kind: "sub", left: ref("a"), right: lit(1) });
    expect(cond(lit(true), lit(1), lit(2))).toMatchObject({ kind: "cond" });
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
  it("has 32 unique names and deps among them", () => {
    expect(HELPER_NAMES).toHaveLength(32);
    expect(new Set(HELPER_NAMES).size).toBe(32);
    expect(Object.keys(HELPER_DEPS).sort()).toEqual([...HELPER_NAMES].sort());
    for (const deps of Object.values(HELPER_DEPS)) {
      for (const d of deps) expect(HELPER_NAMES).toContain(d);
    }
  });

  it("closure is transitive, ordered and deduplicated", () => {
    expect(helperClosure(["formatoDeEje"])).toEqual([
      "formatoDeEje",
      "formatoDeFechas",
      "formatoDeNumeros",
      "formatoDeCifra",
    ]);
    expect(helperClosure(["ordenPorValor", "ordenPorValor"])).toEqual([
      "columna",
      "ordenPorValor",
      "reducir",
    ]);
    expect(helperClosure([])).toEqual([]);
  });

  it("helpersUsedBy walks sections and plot", () => {
    const program: ChartProgram = {
      header: [],
      sections: [
        section([], [stmt("a", call.helper("margenParaCifras", ref("v")))]),
        section([], [stmt("b", obj({ f: cond(lit(true), call.helper("conFechas", ref("d")), lit(1)) }))]),
      ],
      plot: call.plot("plot", obj([spread(call.helper("textoDelPunto"))])),
    };
    expect(helpersUsedBy(program)).toEqual([
      "conFechas",
      "leerFechaIso",
      "margenParaCifras",
      "margenParaCifraCompacta",
      "textoDelPunto",
    ]);
  });
});
