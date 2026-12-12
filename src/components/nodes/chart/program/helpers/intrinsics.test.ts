import { describe, expect, it } from "vitest";
import { INTRINSICS } from "./intrinsics";

describe("intrinsics: rows without a value", () => {
  const rows = [
    { region: "Norte", valor: null },
    { region: "Sur", valor: "" },
    { region: "Este", valor: 5 },
  ];

  it("resumirPorCategoria leaves out a null or empty value instead of counting it as 0", () => {
    expect(INTRINSICS.resumirPorCategoria(rows, "region", "valor", "sum")).toEqual([{ categoria: "Este", valor: 5 }]);
    expect(INTRINSICS.resumirPorCategoria(rows.slice(0, 2), "region", "valor", "sum")).toEqual([]);
  });

  it("celdasDelCartograma fails with the columns error when no cell has numbers", () => {
    const nulls = [{ gx: null, gy: null, v: null, e: "A" }];
    expect(() => INTRINSICS.celdasDelCartograma(nulls, "gx", "gy", "v", "e")).toThrow();
  });
});
