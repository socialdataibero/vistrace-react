import { describe, expect, it } from "vitest";
import {
  CODE_CHART_CONFIG,
  CODE_CHART_VARIANT,
  getNodeKindIcon,
  getNodeKindLabel,
  isCodeChartConfig,
  isCodeChartNode,
} from "./nodeKinds";
import { CODE_CHART_ICON, getNodeTypeIcon } from "./iconography";
import { getNodeTypeLabel } from "./utils";

describe("nodeKinds", () => {
  it("the initial config of a code chart step is the variant with custom code on", () => {
    expect(CODE_CHART_VARIANT).toBe("code");
    expect(CODE_CHART_CONFIG).toEqual({ variant: "code", customEnabled: true });
  });

  it("detects a code chart config only on plain objects with variant code", () => {
    expect(isCodeChartConfig({ variant: "code" })).toBe(true);
    expect(isCodeChartConfig({ variant: "code", customEnabled: false, customCode: "" })).toBe(true);
    expect(isCodeChartConfig(CODE_CHART_CONFIG)).toBe(true);
    expect(isCodeChartConfig({})).toBe(false);
    expect(isCodeChartConfig({ variant: "catalog" })).toBe(false);
    expect(isCodeChartConfig({ customEnabled: true, customCode: "Plot.plot({})" })).toBe(false);
    expect(isCodeChartConfig(undefined)).toBe(false);
    expect(isCodeChartConfig(null)).toBe(false);
    expect(isCodeChartConfig("code")).toBe(false);
    expect(isCodeChartConfig(3)).toBe(false);
    expect(isCodeChartConfig(["code"])).toBe(false);
    expect(isCodeChartConfig(Object.assign([], { variant: "code" }))).toBe(false);
  });

  it("a code chart node is a chart node with that config", () => {
    expect(isCodeChartNode({ type: "chart", config: { variant: "code" } })).toBe(true);
    expect(isCodeChartNode({ type: "chart", config: {} })).toBe(false);
    expect(isCodeChartNode({ type: "chart" })).toBe(false);
    expect(isCodeChartNode({ type: "table", config: { variant: "code" } })).toBe(false);
    expect(isCodeChartNode(null)).toBe(false);
    expect(isCodeChartNode(undefined)).toBe(false);
  });

  it("labels: the variant has its own name, everything else uses the type name", () => {
    expect(getNodeKindLabel("chart", { variant: "code" })).toBe("Crear gráfica desde código");
    expect(getNodeKindLabel("chart", {})).toBe(getNodeTypeLabel("chart"));
    expect(getNodeKindLabel("chart")).toBe("Crear gráfica");
    expect(getNodeKindLabel("table", { variant: "code" })).toBe(getNodeTypeLabel("table"));
    expect(getNodeKindLabel("unknown-type")).toBe("unknown-type");
  });

  it("icons: the variant has its own icon, everything else uses the type icon", () => {
    expect(getNodeKindIcon("chart", { variant: "code" })).toBe(CODE_CHART_ICON);
    expect(CODE_CHART_ICON).not.toBe(getNodeTypeIcon("chart"));
    expect(getNodeKindIcon("chart", {})).toBe(getNodeTypeIcon("chart"));
    expect(getNodeKindIcon("join")).toBe(getNodeTypeIcon("join"));
    expect(getNodeKindIcon("table", { variant: "code" })).toBe(getNodeTypeIcon("table"));
  });
});
