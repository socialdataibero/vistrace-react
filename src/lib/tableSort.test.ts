import { describe, expect, it } from "vitest";
import { nextSortDirection } from "./tableSort";

describe("nextSortDirection", () => {
  it("starts a new column ascending", () => {
    expect(nextSortDirection(undefined, undefined, "edad")).toBe("asc");
    expect(nextSortDirection("sexo", "desc", "edad")).toBe("asc");
  });

  it("flips the same ascending column to descending and back", () => {
    expect(nextSortDirection("edad", "asc", "edad")).toBe("desc");
    expect(nextSortDirection("edad", "desc", "edad")).toBe("asc");
  });
});
