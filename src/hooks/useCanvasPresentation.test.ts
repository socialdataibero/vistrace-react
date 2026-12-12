import { describe, expect, it } from "vitest";
import { presentationExitUrl } from "./useCanvasPresentation";

describe("presentationExitUrl", () => {
  it("drops the presentation parameters and keeps the page and the rest of the address", () => {
    expect(presentationExitUrl("http://localhost:4200/?mode=present&page=p2&frame=f1&nodes=a,b&x=1#top")).toBe(
      "http://localhost:4200/?page=p2&x=1#top",
    );
  });

  it("leaves an address without them as it was", () => {
    expect(presentationExitUrl("http://localhost:4200/")).toBe("http://localhost:4200/");
  });
});
