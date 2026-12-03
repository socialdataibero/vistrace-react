import { describe, expect, it } from "vitest";
import { profileLabel } from "@/lib/columnProfile";

describe("profileLabel", () => {
  it("counts every loaded row when all rows are loaded", () => {
    expect(profileLabel(11, "categoría", "categorías", 11, 11)).toBe("11 categorías");
  });

  it("says the profile covers only the loaded rows of a larger result", () => {
    expect(profileLabel(1, "categoría", "categorías", 250, 87507)).toBe("1 categoría en las primeras 250 filas");
  });
});
