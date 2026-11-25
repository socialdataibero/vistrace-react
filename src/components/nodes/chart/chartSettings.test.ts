import { describe, expect, it } from "vitest";
import {
  DIRECT_CHART_IDS,
  applicableSettings,
  automaticReducer,
  readChartSettings,
  resolveDirectChart,
  resolveSettings,
  withSetting,
  type DirectChartId,
  type SettingKey,
} from "./chartSettings";

describe("resolveDirectChart", () => {
  it("accepts the 19 direct ids", () => {
    expect(DIRECT_CHART_IDS).toHaveLength(19);
    for (const id of DIRECT_CHART_IDS) expect(resolveDirectChart(id)).toBe(id);
  });

  it("maps every alias of F11", () => {
    const expected: Record<string, DirectChartId> = {
      bar: "vertical-bar", barY: "vertical-bar", barX: "horizontal-bar", line: "line-chart",
      area: "area-chart", histogram: "histogram", scatter: "scatterplot",
      "color-scatterplot": "scatterplot", dot: "dot-comparison", box: "box-plot", link: "link-chart",
    };
    for (const [alias, id] of Object.entries(expected)) expect(resolveDirectChart(alias)).toBe(id);
  });

  it("returns null for grid, stackedBar, other charts and empty input", () => {
    for (const id of ["grid", "stackedBar", "pie", "treemap", "constructor", "__proto__", "", "x"]) {
      expect(resolveDirectChart(id)).toBeNull();
    }
    expect(resolveDirectChart(undefined)).toBeNull();
  });
});

describe("readChartSettings", () => {
  it("reads a valid object", () => {
    const s = { xLabels: "diagonal", order: "asc", aggregate: "median", grid: "off", showValues: true };
    expect(readChartSettings({ chartSettings: s })).toEqual(s);
  });

  it("drops garbage, wrong types and extra keys", () => {
    expect(readChartSettings(undefined)).toEqual({});
    expect(readChartSettings(null)).toEqual({});
    expect(readChartSettings("x")).toEqual({});
    expect(readChartSettings({})).toEqual({});
    expect(readChartSettings({ chartSettings: "x" })).toEqual({});
    expect(readChartSettings({ chartSettings: [1] })).toEqual({});
    expect(
      readChartSettings({
        chartSettings: { xLabels: "up", order: 1, aggregate: "mode", grid: true, showValues: "yes", extra: 1 },
      })
    ).toEqual({});
    expect(readChartSettings({ chartSettings: { order: "desc", extra: 1, showValues: false } })).toEqual({
      order: "desc",
      showValues: false,
    });
  });

  it("never throws on hostile getters", () => {
    const hostile = {
      get chartSettings(): unknown {
        throw new Error("boom");
      },
    };
    expect(readChartSettings(hostile)).toEqual({});
  });
});

describe("withSetting", () => {
  it("sets a value and keeps the others", () => {
    expect(withSetting({}, "vertical-bar", "order", "desc")).toEqual({ order: "desc" });
    expect(withSetting({ order: "desc" }, "vertical-bar", "grid", "off")).toEqual({ order: "desc", grid: "off" });
  });

  it("deletes the key on automatic and returns undefined when empty", () => {
    expect(withSetting({ order: "desc", grid: "off" }, "vertical-bar", "order", "")).toEqual({ grid: "off" });
    expect(withSetting({ order: "desc" }, "vertical-bar", "order", "")).toBeUndefined();
    expect(withSetting({}, "vertical-bar", "aggregate", "")).toBeUndefined();
  });

  it("deletes showValues when it equals the type default", () => {
    expect(withSetting({ showValues: true }, "vertical-bar", "showValues", false)).toBeUndefined();
    expect(withSetting({}, "vertical-bar", "showValues", true)).toEqual({ showValues: true });
    expect(withSetting({ showValues: false }, "grid-cartogram", "showValues", true)).toBeUndefined();
    expect(withSetting({}, "grid-cartogram", "showValues", false)).toEqual({ showValues: false });
  });

  it("ignores invalid values and does not mutate the input", () => {
    const current = { order: "asc" as const };
    expect(withSetting(current, "vertical-bar", "xLabels", "sideways" as never)).toEqual({ order: "asc" });
    expect(withSetting(current, "vertical-bar", "grid", "off")).toEqual({ order: "asc", grid: "off" });
    expect(current).toEqual({ order: "asc" });
  });
});

describe("applicableSettings (table of 3.2)", () => {
  const cases: Array<[DirectChartId, boolean, SettingKey[]]> = [
    ["vertical-bar", false, ["xLabels", "order", "aggregate", "grid", "showValues"]],
    ["vertical-bar", true, ["xLabels", "order", "aggregate", "grid"]],
    ["horizontal-bar", false, ["order", "aggregate", "grid", "showValues"]],
    ["horizontal-bar", true, ["order", "aggregate", "grid"]],
    ["grouped-bar", true, ["xLabels", "aggregate", "grid", "showValues"]],
    ["stacked-bar", true, ["xLabels", "order", "aggregate", "grid"]],
    ["histogram", false, ["grid"]],
    ["temporal-histogram", false, ["grid"]],
    ["line-chart", false, ["grid"]],
    ["multi-series-line", true, ["grid"]],
    ["area-chart", false, ["grid"]],
    ["scatterplot", false, ["grid"]],
    ["bubble-chart", false, ["grid"]],
    ["beeswarm", false, ["grid"]],
    ["dot-comparison", false, ["xLabels", "order", "aggregate", "grid", "showValues"]],
    ["box-plot", false, ["xLabels", "grid"]],
    ["faceted-dodge", false, ["xLabels", "grid"]],
    ["barcode-strip-plot", false, ["grid"]],
    ["heatmap", true, ["xLabels", "aggregate", "grid"]],
    ["heatmap", false, ["xLabels", "grid"]],
    ["grid-cartogram", false, ["showValues"]],
    ["link-chart", false, ["grid"]],
  ];
  for (const [chart, color, keys] of cases) {
    it(`${chart} ${color ? "with" : "without"} colour`, () => {
      expect(applicableSettings(chart, { colorColumn: color ? "c" : undefined })).toEqual(keys);
    });
  }

  it("covers every direct chart", () => {
    const seen = new Set(cases.map((c) => c[0]));
    for (const id of DIRECT_CHART_IDS) expect(seen.has(id)).toBe(true);
  });
});

describe("automaticReducer", () => {
  it("applies today's name rule to Y, or X for horizontal-bar", () => {
    expect(automaticReducer("vertical-bar", { xColumn: "a", yColumn: "price" })).toBe("mean");
    expect(automaticReducer("vertical-bar", { xColumn: "price", yColumn: "ventas" })).toBe("sum");
    expect(automaticReducer("horizontal-bar", { xColumn: "avg_cost", yColumn: "a" })).toBe("mean");
    expect(automaticReducer("horizontal-bar", { xColumn: "ventas", yColumn: "price" })).toBe("sum");
    expect(automaticReducer("dot-comparison", { yColumn: "avg_rate" })).toBe("mean");
    expect(automaticReducer("stacked-bar", { yColumn: "total" })).toBe("sum");
  });

  it("is the median for the heatmap", () => {
    expect(automaticReducer("heatmap", { colorColumn: "price", yColumn: "price" })).toBe("median");
  });
});

describe("resolveSettings", () => {
  const fields = { xColumn: "a", yColumn: "price", colorColumn: undefined };

  it("resolves to today's look when nothing is stored", () => {
    expect(resolveSettings("vertical-bar", {}, fields)).toEqual({
      rotation: "auto", order: "auto", reducer: "mean", grid: true, showValues: false,
    });
    expect(resolveSettings("link-chart", {}, fields).grid).toBe(false);
    expect(resolveSettings("grid-cartogram", {}, fields)).toMatchObject({ grid: false, showValues: true });
    expect(resolveSettings("heatmap", {}, { ...fields, colorColumn: "v" }).reducer).toBe("median");
  });

  it("applies stored values where they apply", () => {
    const stored = { xLabels: "vertical", order: "asc", aggregate: "max", grid: "off", showValues: true } as const;
    expect(resolveSettings("vertical-bar", stored, fields)).toEqual({
      rotation: -90, order: "asc", reducer: "max", grid: false, showValues: true,
    });
    expect(resolveSettings("vertical-bar", { xLabels: "horizontal" }, fields).rotation).toBe(0);
    expect(resolveSettings("vertical-bar", { xLabels: "diagonal" }, fields).rotation).toBe(-45);
    expect(resolveSettings("link-chart", { grid: "on" }, fields).grid).toBe(true);
    expect(resolveSettings("grid-cartogram", { showValues: false }, fields).showValues).toBe(false);
  });

  it("ignores settings that do not apply", () => {
    const stored = { xLabels: "vertical", order: "desc", aggregate: "max", grid: "off", showValues: true } as const;
    expect(resolveSettings("line-chart", stored, fields)).toEqual({
      rotation: "auto", order: "auto", reducer: "mean", grid: false, showValues: false,
    });
    expect(resolveSettings("vertical-bar", { showValues: true }, { ...fields, colorColumn: "c" }).showValues).toBe(false);
    expect(resolveSettings("heatmap", { aggregate: "max" }, fields).reducer).toBe("median");
    expect(resolveSettings("grid-cartogram", { grid: "on" }, fields).grid).toBe(false);
  });
});
