import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import type { ChartConfig } from "@/types/nodes";
import ChartSettingsFields from "./ChartSettingsFields";
import { DIRECT_CHART_IDS, applicableSettings, type ChartSettings, type DirectChartId } from "./chartSettings";

const classes = { fieldClass: "f", labelClass: "l", sectionHeadingClass: "h" };

function setup(chart: DirectChartId, config: Partial<ChartConfig> = {}, settings: ChartSettings = {}) {
  const onChange = vi.fn();
  const view = render(
    <ChartSettingsFields nodeId="n1" chart={chart} config={config as ChartConfig} settings={settings} onChange={onChange} {...classes} />
  );
  return { onChange, ...view };
}

const labels = (container: HTMLElement) => Array.from(container.querySelectorAll("label")).map((l) => l.textContent);
const control = (name: string) => screen.getByLabelText(name) as HTMLSelectElement;

describe("ChartSettingsFields controls per type", () => {
  it("shows exactly the controls of applicableSettings for every direct type", () => {
    for (const chart of DIRECT_CHART_IDS) {
      for (const colorColumn of [undefined, "c"]) {
        const { container, unmount } = setup(chart, { colorColumn });
        const expected = applicableSettings(chart, { colorColumn });
        const ids = Array.from(container.querySelectorAll("[id]")).map((el) => el.id);
        expect(ids).toEqual(expected.map((key) => `vt-chart-setting-n1-${key}`));
        unmount();
      }
    }
  });

  it("vertical-bar: four selects and the checkbox, with the section heading", () => {
    const { container } = setup("vertical-bar");
    expect(container.firstElementChild?.firstElementChild?.textContent).toBe(t("charts.settings.heading"));
    expect(labels(container)).toEqual([
      t("charts.settings.xLabels"), t("charts.settings.order"), t("charts.settings.aggregateBar"),
      t("charts.settings.grid"), t("charts.settings.showValues"),
    ]);
  });

  it("show values is hidden with a colour column", () => {
    const { container } = setup("vertical-bar", { colorColumn: "c" });
    expect(labels(container)).not.toContain(t("charts.settings.showValues"));
  });

  it("heatmap offers the aggregation only with a colour column, with the cell label", () => {
    const without = setup("heatmap");
    expect(labels(without.container)).not.toContain(t("charts.settings.aggregateCell"));
    without.unmount();
    const withColor = setup("heatmap", { colorColumn: "v" });
    expect(labels(withColor.container)).toContain(t("charts.settings.aggregateCell"));
  });

  it("dot-comparison uses the point label; line-chart only the grid", () => {
    const dot = setup("dot-comparison");
    expect(labels(dot.container)).toContain(t("charts.settings.aggregateDot"));
    dot.unmount();
    const line = setup("line-chart");
    expect(labels(line.container)).toEqual([t("charts.settings.grid")]);
  });

  it("grid-cartogram still shows its checkbox (nothing else applies)", () => {
    const { container } = render(
      <ChartSettingsFields nodeId="n" chart={"grid-cartogram"} config={{} as ChartConfig} settings={{}} onChange={() => {}} {...classes} />
    );
    expect(container.querySelector("input[type=checkbox]")).toBeTruthy();
  });
});

describe("ChartSettingsFields values and gestures", () => {
  it("the first option of every select is automatic, with the reducer named from the column", () => {
    setup("vertical-bar", { yColumn: "avg_price" });
    expect(control(t("charts.settings.xLabels")).options[0].value).toBe("");
    const aggregate = control(t("charts.settings.aggregateBar"));
    expect(aggregate.options[0].value).toBe("");
    expect(aggregate.options[0].textContent).toBe(t("charts.settings.aggregateAutoMean"));
    expect(Array.from(aggregate.options).map((o) => o.value)).toEqual(["", "sum", "mean", "median", "min", "max"]);
  });

  it("selects reflect the stored settings", () => {
    setup("vertical-bar", {}, { xLabels: "diagonal", order: "asc", aggregate: "max", grid: "off" });
    expect(control(t("charts.settings.xLabels")).value).toBe("diagonal");
    expect(control(t("charts.settings.order")).value).toBe("asc");
    expect(control(t("charts.settings.aggregateBar")).value).toBe("max");
    expect(control(t("charts.settings.grid")).value).toBe("off");
  });

  it("one change reports one next object", () => {
    const { onChange } = setup("vertical-bar", {}, { grid: "off" });
    fireEvent.change(control(t("charts.settings.xLabels")), { target: { value: "vertical" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ grid: "off", xLabels: "vertical" });
  });

  it("going back to automatic reports undefined when nothing is left", () => {
    const { onChange } = setup("vertical-bar", {}, { order: "desc" });
    fireEvent.change(control(t("charts.settings.order")), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it("the checkbox shows the default and a change to the default deletes the key", () => {
    const first = setup("vertical-bar");
    const box = screen.getByLabelText(t("charts.settings.showValues")) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(first.onChange).toHaveBeenCalledWith({ showValues: true });
    first.unmount();
    const second = setup("grid-cartogram");
    const cartogram = screen.getByLabelText(t("charts.settings.showValues")) as HTMLInputElement;
    expect(cartogram.checked).toBe(true);
    fireEvent.click(cartogram);
    expect(second.onChange).toHaveBeenCalledWith({ showValues: false });
    second.unmount();
    const third = setup("grid-cartogram", {}, { showValues: false });
    fireEvent.click(screen.getByLabelText(t("charts.settings.showValues")));
    expect(third.onChange).toHaveBeenCalledWith(undefined);
  });

  it("calls nothing on mount", () => {
    const { onChange } = setup("vertical-bar", {}, { grid: "on", showValues: true });
    expect(onChange).not.toHaveBeenCalled();
  });
});
