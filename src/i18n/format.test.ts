import { describe, expect, it } from "vitest";
import { formatList } from "./format";

describe("formatList", () => {
  it("joins items as a Spanish (es-MX) list with «y»", () => {
    expect(formatList([])).toBe("");
    expect(formatList(["Maya"])).toBe("Maya");
    expect(formatList(["Maya", "Náhuatl"])).toBe("Maya y Náhuatl");
    expect(formatList(["A", "B", "C"])).toBe("A, B y C");
    expect(formatList(["A", "B", "C", "5 más"])).toBe("A, B, C y 5 más");
  });

  it("keeps each item exactly as given and does not modify the input", () => {
    const items = Object.freeze([" San Luis ", "O'Brien"]);
    expect(formatList(items)).toBe(" San Luis  y O'Brien");
  });
});
