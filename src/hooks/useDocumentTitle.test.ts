import { describe, expect, it } from "vitest";
import { documentTitle } from "./useDocumentTitle";

describe("documentTitle", () => {
  it("puts the canvas title before the app name", () => {
    expect(documentTitle("Brecha escolar")).toBe("Brecha escolar · vistrace");
  });

  it("falls back to the app name for blank titles", () => {
    expect(documentTitle("   ")).toBe("vistrace");
    expect(documentTitle(null)).toBe("vistrace");
  });
});
