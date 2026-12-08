import { describe, expect, it } from "vitest";
import { carr, ccall, ccode, clit, cobj, cref } from "./cleanAst";

describe("cleanAst builders", () => {
  it("builds each node kind", () => {
    expect(clit("a")).toEqual({ kind: "lit", value: "a" });
    expect(clit(null)).toEqual({ kind: "lit", value: null });
    expect(cref("width")).toEqual({ kind: "ref", name: "width" });
    expect(ccode("d3.sum(g)")).toEqual({ kind: "code", text: "d3.sum(g)" });
    expect(carr([clit(1)])).toEqual({ kind: "arr", items: [{ kind: "lit", value: 1 }] });
  });

  it("keeps the insertion order of a record and accepts entry lists with spreads", () => {
    const fromRecord = cobj({ b: clit(1), a: clit(2) });
    expect(fromRecord).toMatchObject({ kind: "obj", entries: [{ key: "b" }, { key: "a" }] });
    const spread = cobj([{ spread: cref("datos") }, { key: "x", value: clit("c") }]);
    expect(spread).toMatchObject({ kind: "obj", entries: [{ spread: { kind: "ref", name: "datos" } }, { key: "x" }] });
  });

  it("builds calls from varargs or from an array", () => {
    const a = ccall("barY", cref("datos"), cobj({ x: clit("p") }));
    const b = ccall("barY", [cref("datos"), cobj({ x: clit("p") })]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ kind: "call", callee: "barY" });
    expect(ccall("plot", cobj({}))).toMatchObject({ args: [{ kind: "obj", entries: [] }] });
  });
});
