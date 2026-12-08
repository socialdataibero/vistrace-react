import { cobj, type CleanChart, type CleanEntry, type CleanExpr } from "./cleanAst";

/**
 * Tidy rules of the clean tree and the key order of `Plot.plot`. Each rule drops a Plot default or a key with no
 * effect; the equivalence suites check that the drawing is unchanged. Every function is a pure tree rewrite.
 */

type Obj = Extract<CleanExpr, { kind: "obj" }>;
type Call = Extract<CleanExpr, { kind: "call" }>;
type KeyEntry = { key: string; value: CleanExpr };

const MARGINS = ["marginTop", "marginRight", "marginBottom", "marginLeft"] as const;
const AXES = ["fx", "x", "y", "color"] as const;
const TRANSFORMS = new Set(["group", "groupX", "groupY", "groupZ", "bin", "binX", "binY"]);
/**
 * Marks with no stroke width of their own: Plot takes 1 as the implied width and writes no attribute for it, so
 * `strokeWidth: 1` changes nothing. Marks with their own default (dot and line 1.5, text 3, box 2) are left out:
 * there the 1 is a real choice.
 */
const IMPLIED_STROKE_WIDTH_MARKS = new Set<string>(["areaY", "barX", "barY", "cell", "link", "rectY", "ruleX", "ruleY", "tickX"]);
/** The order of the keys of an axis object; keys not listed keep their place. */
const AXIS_KEY_ORDER = ["axis", "domain", "type", "reverse", "tickRotate", "label", "tickFormat", "ticks"];
const TEXT_DEFAULTS: [string, string | number][] = [
  ["dy", 0],
  ["textAnchor", "middle"],
  ["lineAnchor", "middle"],
];

function isKey(en: CleanEntry, key: string): en is KeyEntry {
  return "key" in en && en.key === key;
}

function isLit(e: CleanExpr | undefined, value: string | number | boolean | null): boolean {
  return e !== undefined && e.kind === "lit" && e.value === value;
}

function get(o: Obj, key: string): CleanExpr | undefined {
  return (o.entries.find((en) => isKey(en, key)) as KeyEntry | undefined)?.value;
}

function without(o: Obj, drop: (en: KeyEntry) => boolean): Obj {
  return { kind: "obj", entries: o.entries.filter((en) => !("key" in en && drop(en))) };
}

/** `tickRotate: 0` is left out of an axis. */
export function dropZeroTickRotate(axis: Obj): Obj {
  return without(axis, (en) => en.key === "tickRotate" && isLit(en.value, 0));
}

/** A colour scale that is exactly `{ legend: false, marginLeft: n }` does nothing. */
export function isNoOpColour(color: Obj): boolean {
  if (color.entries.length !== 2) return false;
  const legend = get(color, "legend");
  const margin = get(color, "marginLeft");
  return isLit(legend, false) && margin !== undefined && margin.kind === "lit" && typeof margin.value === "number";
}

/** `Plot.mark(rows, { ...Plot.binX(o, { x }), fill })` becomes `Plot.mark(rows, Plot.binX(o, { x, fill }))`. */
export function foldBinSpread(mark: CleanExpr): CleanExpr {
  if (mark.kind !== "call" || mark.args.length !== 2) return mark;
  const options = mark.args[1];
  if (options.kind !== "obj") return mark;
  const spreads = options.entries.filter((en) => "spread" in en) as { spread: CleanExpr }[];
  if (spreads.length !== 1) return mark;
  const bin = spreads[0].spread;
  if (bin.kind !== "call" || !TRANSFORMS.has(bin.callee) || !bin.callee.startsWith("bin") || bin.args.length !== 2) return mark;
  const inputs = bin.args[1];
  if (inputs.kind !== "obj") return mark;
  const rest = options.entries.filter((en) => !("spread" in en));
  const folded: Call = { kind: "call", callee: bin.callee, args: [bin.args[0], cobj([...inputs.entries, ...rest])] };
  return { ...mark, args: [mark.args[0], folded] };
}

/** Four equal literal margins become one `margin`. Returns the margin entries in print order. */
export function marginEntries(plot: Obj): KeyEntry[] {
  const values = MARGINS.map((k) => get(plot, k));
  const first = values[0];
  if (first && first.kind === "lit" && values.every((v) => v !== undefined && v.kind === "lit" && v.value === first.value)) {
    return [{ key: "margin", value: first }];
  }
  return MARGINS.flatMap((k) => {
    const v = get(plot, k);
    return v ? [{ key: k, value: v }] : [];
  });
}

/** `background: "transparent"` draws nothing. */
export function dropTransparentBackground(style: CleanExpr): CleanExpr {
  if (style.kind !== "obj") return style;
  return without(style, (en) => en.key === "background" && isLit(en.value, "transparent"));
}

/** An axis with `axis: null` draws no label. */
export function dropLabelUnderNullAxis(axis: Obj): Obj {
  if (!axis.entries.some((en) => isKey(en, "axis") && isLit(en.value, null))) return axis;
  return without(axis, (en) => en.key === "label");
}

/** With a top-level `grid: true`, the axis-level `grid: true` repeats it. */
export function dropAxisGrid(axis: Obj): Obj {
  return without(axis, (en) => en.key === "grid" && isLit(en.value, true));
}

/** Inside `Plot.text` (and its transform), `dy: 0` and the middle anchors are Plot's defaults. */
export function dropTextDefaults(mark: CleanExpr, inText = false): CleanExpr {
  if (mark.kind !== "call") return mark;
  const text = inText || mark.callee === "text";
  const args = mark.args.map((a) => {
    const inner = dropTextDefaults(a, text);
    if (!text || inner.kind !== "obj") return inner;
    return without(inner, (en) => TEXT_DEFAULTS.some(([k, v]) => k === en.key && isLit(en.value, v)));
  });
  return { ...mark, args };
}

/** In a group or bin transform, an input whose output reducer is `"count"` is never read. */
export function dropCountInputs(e: CleanExpr): CleanExpr {
  if (e.kind !== "call") return e;
  let args = e.args.map(dropCountInputs);
  const [outputs, inputs] = args;
  if (TRANSFORMS.has(e.callee) && outputs?.kind === "obj" && inputs?.kind === "obj") {
    const counted = new Set(outputs.entries.filter((en): en is KeyEntry => "key" in en && isLit(en.value, "count")).map((en) => en.key));
    args = [outputs, without(inputs, (en) => counted.has(en.key)), ...args.slice(2)];
  }
  return { ...e, args };
}

/** `Plot.dodgeY({ …, anchor: "a" })` becomes `Plot.dodgeY("a", { … })`. */
export function anchorFirst(e: CleanExpr): CleanExpr {
  if (e.kind !== "call") return e;
  let args = e.args.map(anchorFirst);
  if ((e.callee === "dodgeX" || e.callee === "dodgeY") && args.length === 1 && args[0].kind === "obj") {
    const options = args[0];
    const anchor = options.entries.find((en) => isKey(en, "anchor")) as KeyEntry | undefined;
    if (anchor && anchor.value.kind === "lit" && typeof anchor.value.value === "string") {
      args = [anchor.value, { kind: "obj", entries: options.entries.filter((en) => en !== anchor) }];
    }
  }
  return { ...e, args };
}

/** `strokeWidth: 1` in a mark (and its transform) whose stroke width defaults to Plot's implied 1. */
export function dropImpliedStrokeWidth(mark: CleanExpr, inMark = false): CleanExpr {
  if (mark.kind !== "call") return mark;
  const implied = inMark || IMPLIED_STROKE_WIDTH_MARKS.has(mark.callee);
  if (!implied) return mark;
  const args = mark.args.map((a) => {
    const inner = dropImpliedStrokeWidth(a, true);
    return inner.kind === "obj" ? without(inner, (en) => en.key === "strokeWidth" && isLit(en.value, 1)) : inner;
  });
  return { ...mark, args };
}

/**
 * The known keys of an axis in one order (fx like x and y); other keys stay where they are. Plot reads the keys of an
 * object in no particular order, so only the text changes.
 */
export function orderAxisKeys(axis: Obj): Obj {
  const rank = (en: CleanEntry) => ("key" in en ? AXIS_KEY_ORDER.indexOf(en.key) : -1);
  const known = axis.entries.filter((en) => rank(en) >= 0).sort((a, b) => rank(a) - rank(b));
  let next = 0;
  return { kind: "obj", entries: axis.entries.map((en) => (rank(en) >= 0 ? known[next++] : en)) };
}

function tidyMark(mark: CleanExpr): CleanExpr {
  return dropImpliedStrokeWidth(dropTextDefaults(anchorFirst(dropCountInputs(foldBinSpread(mark)))));
}

function tidyAxis(key: (typeof AXES)[number], value: CleanExpr, gridOn: boolean): CleanExpr | undefined {
  if (value.kind !== "obj") return value;
  if (key === "color") return isNoOpColour(value) || value.entries.length === 0 ? undefined : value;
  let axis = orderAxisKeys(dropLabelUnderNullAxis(dropZeroTickRotate(value)));
  if (gridOn && key !== "fx") axis = dropAxisGrid(axis);
  return axis.entries.length === 0 ? undefined : axis;
}

/**
 * The `Plot.plot` options in a fixed order (width, height, margins, style, grid, fx, x, y, color, marks), with every
 * rule applied. `grid` is printed only when on; an axis left empty is left out.
 */
export function tidyPlotOptions(plot: Obj): Obj {
  const entries: KeyEntry[] = [];
  const push = (key: string, value: CleanExpr | undefined) => {
    if (value !== undefined) entries.push({ key, value });
  };
  push("width", get(plot, "width"));
  push("height", get(plot, "height"));
  entries.push(...marginEntries(plot));
  const style = get(plot, "style");
  push("style", style && dropTransparentBackground(style));
  const gridOn = isLit(get(plot, "grid"), true);
  if (gridOn) push("grid", get(plot, "grid"));
  for (const key of AXES) {
    const value = get(plot, key);
    push(key, value && tidyAxis(key, value, gridOn));
  }
  const marks = get(plot, "marks");
  push("marks", marks && marks.kind === "arr" ? { kind: "arr", items: marks.items.map(tidyMark) } : marks);
  const known = new Set<string>(["width", "height", "grid", "style", "marks", ...MARGINS, ...AXES]);
  const unknown = plot.entries.find((en) => !("key" in en) || !known.has(en.key));
  if (unknown) throw new Error(`Unexpected Plot.plot option: ${"key" in unknown ? unknown.key : "a spread"}`);
  return { kind: "obj", entries };
}

export function tidyChart(chart: CleanChart): CleanChart {
  const plot = chart.plot;
  if (plot.kind !== "call" || plot.callee !== "plot" || plot.args.length !== 1 || plot.args[0].kind !== "obj") {
    throw new Error("The chart is not one Plot.plot call with an options object");
  }
  return { prep: chart.prep, plot: { ...plot, args: [tidyPlotOptions(plot.args[0])] } };
}
