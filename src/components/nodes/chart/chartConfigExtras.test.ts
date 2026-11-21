import { describe, expect, it } from "vitest";
import { chartExtrasPatch, readChartExtras } from "./chartConfigExtras";

describe("readChartExtras", () => {
  it("defaults when there is no config", () => {
    expect(readChartExtras(undefined)).toEqual({ legend: "auto" });
    expect(readChartExtras(null)).toEqual({ legend: "auto" });
    expect(readChartExtras("texto")).toEqual({ legend: "auto" });
    expect(readChartExtras({})).toEqual({ legend: "auto" });
  });

  it("ignores a subtitle that is not a string or is blank", () => {
    expect(readChartExtras({ subtitle: 42 })).toEqual({ legend: "auto" });
    expect(readChartExtras({ subtitle: { a: 1 } })).toEqual({ legend: "auto" });
    expect(readChartExtras({ subtitle: "   " })).toEqual({ legend: "auto" });
    expect(readChartExtras({ subtitle: "" })).toEqual({ legend: "auto" });
  });

  it("reads «auto» for any legend value other than exactly «hidden»", () => {
    for (const legend of ["auto", "HIDDEN", "oculta", true, 1, null, undefined]) {
      expect(readChartExtras({ legend }).legend).toBe("auto");
    }
  });

  it("reads valid values", () => {
    expect(readChartExtras({ subtitle: "Datos 2024", legend: "hidden" })).toEqual({ subtitle: "Datos 2024", legend: "hidden" });
    expect(readChartExtras({ subtitle: " con espacios " }).subtitle).toBe(" con espacios ");
  });
});

describe("chartExtrasPatch", () => {
  it("passes the stored values through", () => {
    expect(chartExtrasPatch({ subtitle: "Sub" })).toEqual({ subtitle: "Sub" });
    expect(chartExtrasPatch({ legend: "hidden" })).toEqual({ legend: "hidden" });
  });

  it("removes a blank subtitle and an automatic legend", () => {
    const blank = chartExtrasPatch({ subtitle: "  " });
    expect(blank).toHaveProperty("subtitle", undefined);
    expect(chartExtrasPatch({ subtitle: undefined })).toHaveProperty("subtitle", undefined);
    const auto = chartExtrasPatch({ legend: "auto" });
    expect(auto).toHaveProperty("legend", undefined);
    expect(chartExtrasPatch({ legend: undefined })).toHaveProperty("legend", undefined);
  });

  it("only touches the keys it was given", () => {
    expect(Object.keys(chartExtrasPatch({ subtitle: "x" }))).toEqual(["subtitle"]);
    expect(Object.keys(chartExtrasPatch({ legend: "hidden" }))).toEqual(["legend"]);
    expect(chartExtrasPatch({})).toEqual({});
  });
});
