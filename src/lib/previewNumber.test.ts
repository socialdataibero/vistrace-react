import { describe, expect, it } from "vitest";
import { formatPreviewNumber } from "@/lib/previewNumber";

describe("formatPreviewNumber", () => {
  it("keeps three decimals of a rounded DOUBLE", () => {
    expect(formatPreviewNumber(0.135, "DOUBLE")).toBe((0.135).toLocaleString(undefined, { maximumFractionDigits: 6 }));
    expect(formatPreviewNumber(0.135, "DOUBLE")).not.toBe((0.14).toLocaleString());
  });

  it("pads to the DECIMAL scale", () => {
    expect(formatPreviewNumber(2.5, "DECIMAL(10,3)")).toBe((2.5).toLocaleString(undefined, { minimumFractionDigits: 3 }));
  });

  it("hides floating point noise", () => {
    expect(formatPreviewNumber(0.1 + 0.2, "DOUBLE")).toBe((0.3).toLocaleString());
  });
});
