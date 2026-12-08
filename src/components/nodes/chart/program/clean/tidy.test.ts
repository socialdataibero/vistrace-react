import { describe, expect, it } from "vitest";
import { carr, ccall, ccode, clit, cobj, cref, type CleanChart, type CleanExpr } from "./cleanAst";
import {
  anchorFirst,
  dropAxisGrid,
  dropCountInputs,
  dropImpliedStrokeWidth,
  dropLabelUnderNullAxis,
  dropTextDefaults,
  dropTransparentBackground,
  dropZeroTickRotate,
  foldBinSpread,
  isNoOpColour,
  marginEntries,
  orderAxisKeys,
  tidyChart,
} from "./tidy";

type Obj = Extract<CleanExpr, { kind: "obj" }>;
const o = (entries: Record<string, CleanExpr>) => cobj(entries) as Obj;
const s = clit;

function chartOf(options: Record<string, CleanExpr>): CleanChart {
  return { prep: [], plot: ccall("plot", cobj(options)) };
}

function optionsOf(chart: CleanChart): Obj {
  const plot = chart.plot as Extract<CleanExpr, { kind: "call" }>;
  return plot.args[0] as Obj;
}

describe("tidy rules (one before/after tree each)", () => {
  it("tickRotate 0 is left out", () => {
    expect(dropZeroTickRotate(o({ tickRotate: s(0), label: s(null) }))).toEqual(o({ label: s(null) }));
    expect(dropZeroTickRotate(o({ tickRotate: s(-45) }))).toEqual(o({ tickRotate: s(-45) }));
  });

  it("a colour scale of only legend false and a margin is a no-op", () => {
    expect(isNoOpColour(o({ legend: s(false), marginLeft: s(36) }))).toBe(true);
    expect(isNoOpColour(o({ legend: s(true), marginLeft: s(36) }))).toBe(false);
    expect(isNoOpColour(o({ legend: s(false), marginLeft: s(36), scheme: s("blues") }))).toBe(false);
    const tidy = tidyChart(chartOf({ color: o({ legend: s(false), marginLeft: s(36) }), marks: carr([]) }));
    expect(optionsOf(tidy).entries.map((e) => ("key" in e ? e.key : "..."))).toEqual(["marks"]);
  });

  it("the bin spread folds into the transform's inputs", () => {
    const before = ccall("rectY", cref("datos"), cobj([
      { spread: ccall("binX", o({ y: s("count") }), o({ x: s("ventas") })) },
      { key: "fill", value: s("#14b8a6") },
    ]));
    const after = ccall("rectY", cref("datos"), ccall("binX", o({ y: s("count") }), o({ x: s("ventas"), fill: s("#14b8a6") })));
    expect(foldBinSpread(before)).toEqual(after);
    const notBin = ccall("dot", cref("datos"), cobj([{ spread: ccall("groupX", o({ y: s("sum") }), o({ x: s("a") })) }]));
    expect(foldBinSpread(notBin)).toEqual(notBin);
  });

  it("four equal margins become one margin", () => {
    expect(marginEntries(o({ marginLeft: s(12), marginBottom: s(12), marginTop: s(12), marginRight: s(12) }))).toEqual([
      { key: "margin", value: s(12) },
    ]);
    expect(marginEntries(o({ marginLeft: s(44), marginBottom: s(59) }))).toEqual([
      { key: "marginBottom", value: s(59) },
      { key: "marginLeft", value: s(44) },
    ]);
    expect(marginEntries(o({ marginLeft: s(36), marginBottom: s(36), marginTop: s(36) })).map((e) => e.key)).toEqual([
      "marginTop",
      "marginBottom",
      "marginLeft",
    ]);
  });

  it("style drops background transparent", () => {
    expect(dropTransparentBackground(o({ fontSize: s("10px"), background: s("transparent") }))).toEqual(o({ fontSize: s("10px") }));
    expect(dropTransparentBackground(o({ background: s("white") }))).toEqual(o({ background: s("white") }));
  });

  it("an axis with axis null drops its label", () => {
    expect(dropLabelUnderNullAxis(o({ axis: s(null), label: s(null) }))).toEqual(o({ axis: s(null) }));
    expect(dropLabelUnderNullAxis(o({ label: s("x") }))).toEqual(o({ label: s("x") }));
  });

  it("with the top-level grid, the axis grid is dropped", () => {
    expect(dropAxisGrid(o({ grid: s(true), label: s("ventas") }))).toEqual(o({ label: s("ventas") }));
    const tidy = tidyChart(chartOf({ grid: s(true), x: o({ grid: s(true), label: s("ventas") }), marks: carr([]) }));
    expect(optionsOf(tidy)).toEqual(o({ grid: s(true), x: o({ label: s("ventas") }), marks: carr([]) }));
    const off = tidyChart(chartOf({ grid: s(false), x: o({ label: s("ventas") }), marks: carr([]) }));
    expect(optionsOf(off)).toEqual(o({ x: o({ label: s("ventas") }), marks: carr([]) }));
  });

  it("Plot.text and its transform drop dy 0 and the middle anchors", () => {
    const before = ccall("text", cref("datos"), o({
      x: s("x"), text: s("etiqueta"), dy: s(0), fontSize: s(9), textAnchor: s("middle"), lineAnchor: s("middle"), fill: s("#1a1a2e"),
    }));
    const after = ccall("text", cref("datos"), o({ x: s("x"), text: s("etiqueta"), fontSize: s(9), fill: s("#1a1a2e") }));
    expect(dropTextDefaults(before)).toEqual(after);
    const grouped = ccall("text", cref("datos"), ccall("groupX", o({ y: s("sum") }), o({ x: s("a"), dy: s(0), lineAnchor: s("bottom") })));
    expect(dropTextDefaults(grouped)).toEqual(ccall("text", cref("datos"), ccall("groupX", o({ y: s("sum") }), o({ x: s("a"), lineAnchor: s("bottom") }))));
    const notText = ccall("dot", cref("datos"), o({ dy: s(0) }));
    expect(dropTextDefaults(notText)).toEqual(notText);
  });

  it("an input whose reducer is count is dropped", () => {
    const before = ccall("cell", cref("datos"), ccall("group", o({ fill: s("count") }), o({
      x: s("a"), y: s("b"), fill: s("count"), inset: s(0.5), sort: o({ y: s("fill") }),
    })));
    const after = ccall("cell", cref("datos"), ccall("group", o({ fill: s("count") }), o({
      x: s("a"), y: s("b"), inset: s(0.5), sort: o({ y: s("fill") }),
    })));
    expect(dropCountInputs(before)).toEqual(after);
    const summed = ccall("group", o({ fill: s("sum") }), o({ fill: s("v") }));
    expect(dropCountInputs(summed)).toEqual(summed);
  });

  it("the dodge anchor moves to the first argument", () => {
    const before = ccall("dot", cref("datos"), ccall("dodgeY", o({ x: s("salario"), fill: s("nivel"), anchor: s("middle") })));
    const after = ccall("dot", cref("datos"), ccall("dodgeY", s("middle"), o({ x: s("salario"), fill: s("nivel") })));
    expect(anchorFirst(before)).toEqual(after);
    const already = ccall("dodgeX", s("middle"), o({ y: s("a") }));
    expect(anchorFirst(already)).toEqual(already);
  });
});

describe("tidy rules on stroke width and axis keys", () => {
  it("a stroke width of 1 is left out of the marks whose default is the implied 1", () => {
    const cell = ccall("cell", cref("datos"), o({ x: s("a"), fill: s("v"), inset: s(1), stroke: s("#ffffff"), strokeWidth: s(1), tip: s(true) }));
    expect(dropImpliedStrokeWidth(cell)).toEqual(ccall("cell", cref("datos"), o({ x: s("a"), fill: s("v"), inset: s(1), stroke: s("#ffffff"), tip: s(true) })));
    const grouped = ccall("barY", cref("datos"), ccall("groupX", o({ y: s("sum") }), o({ x: s("a"), strokeWidth: s(1) })));
    expect(dropImpliedStrokeWidth(grouped)).toEqual(ccall("barY", cref("datos"), ccall("groupX", o({ y: s("sum") }), o({ x: s("a") }))));
  });

  it("keeps a stroke width of 1 where the mark's own default is another width, and any other width", () => {
    for (const mark of ["dot", "line", "text", "tip", "boxY"] as const) {
      const kept = ccall(mark, cref("datos"), o({ x: s("a"), strokeWidth: s(1) }));
      expect(dropImpliedStrokeWidth(kept), mark).toEqual(kept);
    }
    const wide = ccall("cell", cref("datos"), o({ x: s("a"), strokeWidth: s(2) }));
    expect(dropImpliedStrokeWidth(wide)).toEqual(wide);
    const channel = ccall("cell", cref("datos"), o({ x: s("a"), strokeWidth: s("ancho") }));
    expect(dropImpliedStrokeWidth(channel)).toEqual(channel);
  });

  it("prints the known keys of every axis in one order and leaves other keys where they are", () => {
    expect(orderAxisKeys(o({ label: s(null), tickRotate: s(-45) }))).toEqual(o({ tickRotate: s(-45), label: s(null) }));
    expect(orderAxisKeys(o({ ticks: s(1), label: s("v"), tickFormat: s("f"), domain: cref("orden") }))).toEqual(
      o({ domain: cref("orden"), label: s("v"), tickFormat: s("f"), ticks: s(1) }),
    );
    expect(orderAxisKeys(o({ label: s("v"), nice: s(true), tickRotate: s(-45) }))).toEqual(o({ tickRotate: s(-45), nice: s(true), label: s("v") }));
    const tidy = tidyChart(chartOf({ fx: o({ label: s(null), tickRotate: s(-45) }), x: o({ tickRotate: s(-45), label: s(null) }), marks: carr([]) }));
    expect(optionsOf(tidy)).toEqual(o({ fx: o({ tickRotate: s(-45), label: s(null) }), x: o({ tickRotate: s(-45), label: s(null) }), marks: carr([]) }));
  });
});

describe("tidyChart", () => {
  it("puts the options in their fixed order and keeps the prep lines", () => {
    const chart: CleanChart = {
      prep: [{ name: "orden", value: ccode("d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.v), (d) => d.c)") }],
      plot: ccall("plot", cobj({
        width: cref("width"),
        height: cref("height"),
        marginLeft: s(44),
        marginBottom: s(59),
        grid: s(true),
        style: o({ fontSize: s("10px"), background: s("transparent") }),
        fx: o({ label: s(null), tickRotate: s(0) }),
        x: o({ domain: cref("orden"), tickRotate: s(-45), label: s(null) }),
        y: o({ label: s("price") }),
        color: o({ legend: s(true), marginLeft: s(44) }),
        marks: carr([ccall("ruleY", carr([s(0)]))]),
      })),
    };
    const tidy = tidyChart(chart);
    expect(tidy.prep).toBe(chart.prep);
    expect(optionsOf(tidy).entries.map((e) => ("key" in e ? e.key : "..."))).toEqual([
      "width", "height", "marginBottom", "marginLeft", "style", "grid", "fx", "x", "y", "color", "marks",
    ]);
    expect(optionsOf(tidy).entries[4]).toEqual({ key: "style", value: o({ fontSize: s("10px") }) });
    expect(optionsOf(tidy).entries[6]).toEqual({ key: "fx", value: o({ label: s(null) }) });
  });

  it("leaves out an axis left empty", () => {
    const tidy = tidyChart(chartOf({ x: o({ tickRotate: s(0) }), y: o({ label: s("v") }), marks: carr([]) }));
    expect(optionsOf(tidy)).toEqual(o({ y: o({ label: s("v") }), marks: carr([]) }));
  });

  it("does not change its input", () => {
    const chart = chartOf({ style: o({ fontSize: s("10px"), background: s("transparent") }), marks: carr([]) });
    const copy = JSON.parse(JSON.stringify(chart));
    tidyChart(chart);
    expect(chart).toEqual(copy);
  });

  it("refuses an option it does not know and a chart that is not Plot.plot", () => {
    expect(() => tidyChart(chartOf({ title: s("x"), marks: carr([]) }))).toThrow(/title/);
    expect(() => tidyChart({ prep: [], plot: ccall("dot", cref("datos")) })).toThrow();
  });
});
