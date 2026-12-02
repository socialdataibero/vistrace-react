import { describe, expect, it } from "vitest";
import { profileLabel } from "@/lib/columnProfile";

describe("profileLabel", () => {
  it("counts every loaded row when all rows are loaded", () => {
    expect(profileLabel(11, "category", "categories", 11, 11)).toBe("11 categories");
  });

  it("says the profile covers only the loaded rows of a larger result", () => {
    expect(profileLabel(1, "category", "categories", 250, 87507)).toBe("1 category in first 250 rows");
  });
});
