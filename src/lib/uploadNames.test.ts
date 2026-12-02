import { describe, expect, it } from "vitest";
import { findUploadedTwin, uploadBaseName } from "@/lib/uploadNames";

describe("upload names", () => {
  it("derives the same base name as the server", () => {
    expect(uploadBaseName("Censo 2000-AGS.csv")).toBe("censo_2000_ags");
    expect(uploadBaseName("__.csv")).toBe("uploaded_data");
  });

  it("finds the newest table from an earlier upload of the same file", () => {
    expect(findUploadedTwin("censo2000_ags.csv", ["censo2000_ags", "other", "censo2000_ags_2"])).toBe("censo2000_ags_2");
    expect(findUploadedTwin("round9-sales.csv", ["round9_sales_32"])).toBe("round9_sales_32");
  });

  it("ignores tables that only share a prefix", () => {
    expect(findUploadedTwin("sales.csv", ["sales_by_region", "sales_2024x"])).toBeNull();
  });
});
