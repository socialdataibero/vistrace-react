import { describe, expect, it } from "vitest";
import type { DAGNode } from "@/engine/types";
import { getBaseCanvasNodeHeight, getCanvasNodeWidth } from "@/lib/canvasLayout";
import {
  NEW_FLOW_GAP_Y,
  PLACEMENT_CLEARANCE,
  PLACEMENT_HEIGHT_FLOOR,
  collectPlacementPage,
  newStepSize,
  placeBlock,
  placeStep,
  type CanvasRect,
  type PlacementBlockStep,
  type PlacementPage,
  type PlacementPoint,
  type PlacementSize,
  type PlacementStep,
} from "@/lib/canvasPlacement";
import type { CanvasFrame } from "@/types/canvas";
import type { NodeType } from "@/types/nodes";

const ALL_TYPES: NodeType[] = [
  "from",
  "sql",
  "group",
  "join",
  "chart",
  "table",
  "distinct",
  "javascript",
  "controls",
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A page step from a raw row: [id, x, y, width, height, measuredHeight?]. */
function row(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  measuredHeight?: number
): PlacementStep {
  const step: PlacementStep = { id, x, y, width, height };
  if (measuredHeight !== undefined) step.measuredHeight = measuredHeight;
  return step;
}

/** A page step of a type without a nodeSizes entry: catalogue width × floor of its type. */
function typed(id: string, type: NodeType, x: number, y: number, measuredHeight?: number): PlacementStep {
  const size = newStepSize(type);
  return row(id, x, y, size.width, size.height, measuredHeight);
}

function page(
  steps: PlacementStep[] = [],
  frames: CanvasRect[] = [],
  emptyPagePosition: PlacementPoint = { x: 360, y: 298 }
): PlacementPage {
  return { steps, frames, emptyPagePosition };
}

/** Places one step of a type and adds it to the page (sequential examples). */
function addStep(
  target: PlacementPage,
  id: string,
  type: NodeType,
  options: { inputIds?: string[]; preferredPoint?: PlacementPoint; measuredHeight?: number } = {}
): PlacementPoint {
  const point = placeStep({
    page: target,
    size: newStepSize(type),
    inputIds: options.inputIds,
    preferredPoint: options.preferredPoint,
  });
  target.steps.push(typed(id, type, point.x, point.y, options.measuredHeight));
  return point;
}

function block(id: string, type: NodeType, inputs: Array<[string, number]> = []): PlacementBlockStep {
  return {
    id,
    size: newStepSize(type),
    inputs: inputs.map(([inputId, inputIndex]) => ({ id: inputId, inputIndex })),
  };
}

/** The owner's canvas, rows 1-10 of W6, with every measured height equal to its type's floor. */
function ownersCanvas(): PlacementPage {
  const p = page();
  addStep(p, "estados", "from", { measuredHeight: 436 });
  addStep(p, "indicadores", "from", { measuredHeight: 436 });
  addStep(p, "union", "join", { inputIds: ["estados"], measuredHeight: 683 });
  addStep(p, "verTabla", "table", { inputIds: ["union"], measuredHeight: 377 });
  addStep(p, "sql1", "sql", { inputIds: ["union"], measuredHeight: 547 });
  addStep(p, "chart1", "chart", { inputIds: ["sql1"], measuredHeight: 420 });
  addStep(p, "sql2", "sql", { inputIds: ["union"], measuredHeight: 547 });
  addStep(p, "chart2", "chart", { inputIds: ["sql2"], measuredHeight: 420 });
  addStep(p, "sql3", "sql", { inputIds: ["union"], measuredHeight: 547 });
  addStep(p, "chart3", "chart", { inputIds: ["sql3"], measuredHeight: 420 });
  return p;
}

/** The W2 chain: source → sql → group → chart, each measured at its floor. */
function w2Canvas(): PlacementPage {
  const p = page();
  addStep(p, "source", "from", { measuredHeight: 436 });
  addStep(p, "sql", "sql", { inputIds: ["source"], measuredHeight: 547 });
  addStep(p, "group", "group", { inputIds: ["sql"], measuredHeight: 792 });
  addStep(p, "chart", "chart", { inputIds: ["group"], measuredHeight: 420 });
  return p;
}

// ---------------------------------------------------------------------------
// Constants and floors (L4)
// ---------------------------------------------------------------------------

describe("placement constants", () => {
  it("keeps 48 of clearance and 160 between flows", () => {
    expect(PLACEMENT_CLEARANCE).toBe(48);
    expect(NEW_FLOW_GAP_Y).toBe(160);
  });
});

describe("PLACEMENT_HEIGHT_FLOOR", () => {
  it("is the floor column measured in the running app on 2026-12-09", () => {
    expect(PLACEMENT_HEIGHT_FLOOR).toEqual({
      from: 436,
      sql: 547,
      join: 683,
      table: 377,
      group: 792,
      distinct: 655,
      controls: 476,
      chart: 420,
      javascript: 563,
    });
  });

  it.each(ALL_TYPES)("is never below the catalogue height (%s)", (type) => {
    expect(PLACEMENT_HEIGHT_FLOOR[type]).toBeGreaterThanOrEqual(getBaseCanvasNodeHeight(type));
  });

  it.each(ALL_TYPES)("sizes a new %s step with its catalogue width and its floor", (type) => {
    expect(newStepSize(type)).toEqual({
      width: getCanvasNodeWidth(type),
      height: PLACEMENT_HEIGHT_FLOOR[type],
    });
  });
});

describe("collectPlacementPage", () => {
  const sqlNode = (id: string, pageId: string): DAGNode => ({
    id,
    type: "sql",
    config: { sql: "SELECT * FROM input" } as DAGNode["config"],
    inputIds: [],
    result: null,
    status: "idle",
    pageId,
  });
  const frame = (id: string, pageId: string, rect: CanvasRect): CanvasFrame => ({
    id,
    pageId,
    name: id,
    nodeIds: [],
    ...rect,
  });

  it("counts a step without nodeSizes with its floor and a resized step with its stored height", () => {
    const result = collectPlacementPage({
      nodes: {
        fresh: sqlNode("fresh", "p1"),
        resized: sqlNode("resized", "p1"),
        otherPage: sqlNode("otherPage", "p2"),
        unplaced: sqlNode("unplaced", "p1"),
      },
      pageId: "p1",
      nodePositions: {
        fresh: { x: 0, y: 0 },
        resized: { x: 1000, y: 0 },
        otherPage: { x: 0, y: 5000 },
      },
      nodeSizes: { resized: { width: 320, height: 500 } },
      frames: [
        frame("mine", "p1", { x: -100, y: -100, width: 50, height: 50 }),
        frame("theirs", "p2", { x: 0, y: 9000, width: 500, height: 500 }),
      ],
      emptyPagePosition: { x: 360, y: 298 },
    });

    expect(result.emptyPagePosition).toEqual({ x: 360, y: 298 });
    expect(result.steps.map((step) => step.id).sort()).toEqual(["fresh", "resized"]);
    const fresh = result.steps.find((step) => step.id === "fresh")!;
    const resized = result.steps.find((step) => step.id === "resized")!;
    expect(fresh).toMatchObject({ x: 0, y: 0, width: 320, height: 547 });
    expect(resized).toMatchObject({ x: 1000, y: 0, width: 320, height: 500 });
    // jsdom measures nothing: the live rectangle falls back to the stored or catalogue size.
    expect(fresh.measuredHeight).toBe(485);
    expect(resized.measuredHeight).toBe(500);
    expect(fresh.measuredHeight!).toBeLessThanOrEqual(fresh.height);
    expect(resized.measuredHeight!).toBeLessThanOrEqual(resized.height);
    expect(result.frames).toEqual([{ x: -100, y: -100, width: 50, height: 50 }]);

    // Effective heights 547 and 500: a new flow starts 160 below the lowest of them.
    const onlyFresh = { ...result, steps: [fresh], frames: [] };
    const onlyResized = { ...result, steps: [{ ...resized, x: 0 }], frames: [] };
    expect(placeStep({ page: onlyFresh, size: newStepSize("from") })).toEqual({ x: 0, y: 707 });
    expect(placeStep({ page: onlyResized, size: newStepSize("from") })).toEqual({ x: 0, y: 660 });
  });

  it("measures a mounted step: its live size counts, rounded", () => {
    const element = document.createElement("div");
    element.setAttribute("data-node-id", "mounted");
    Object.defineProperty(element, "offsetHeight", { configurable: true, value: 900 });
    Object.defineProperty(element, "offsetWidth", { configurable: true, value: 500.4 });
    document.body.appendChild(element);
    try {
      const result = collectPlacementPage({
        nodes: { input: sqlNode("input", "p1"), mounted: sqlNode("mounted", "p1") },
        pageId: "p1",
        nodePositions: { input: { x: -416, y: 0 }, mounted: { x: 0, y: 0 } },
        nodeSizes: { input: { width: 320, height: 436 } },
        frames: [],
        emptyPagePosition: { x: 360, y: 298 },
      });
      const mounted = result.steps.find((step) => step.id === "mounted")!;
      expect(mounted).toMatchObject({ x: 0, y: 0, width: 320, height: 547, measuredWidth: 500, measuredHeight: 900 });

      // A table from the input: its spot (0, 0) is taken by the mounted sql as it shows, 900 high → 948.
      expect(placeStep({ page: result, size: newStepSize("table"), inputIds: ["input"] })).toEqual({ x: 0, y: 948 });
      // A chart from the mounted sql goes right of its live width: 500 + 96.
      expect(placeStep({ page: result, size: newStepSize("chart"), inputIds: ["mounted"] })).toEqual({ x: 596, y: 0 });
    } finally {
      element.remove();
    }
  });
});

// ---------------------------------------------------------------------------
// Worked examples (section 7.2)
// ---------------------------------------------------------------------------

describe("placeStep worked examples", () => {
  it("W1 empty page", () => {
    expect(placeStep({ page: page([], [], { x: 360, y: 298 }), size: newStepSize("from") })).toEqual({
      x: 360,
      y: 298,
    });
  });

  it("W2 a chain with «+» keeps every top at 298", () => {
    const p = page();
    expect(addStep(p, "source", "from", { measuredHeight: 436 })).toEqual({ x: 360, y: 298 });
    expect(addStep(p, "sql", "sql", { inputIds: ["source"], measuredHeight: 547 })).toEqual({ x: 776, y: 298 });
    expect(addStep(p, "group", "group", { inputIds: ["sql"], measuredHeight: 792 })).toEqual({ x: 1192, y: 298 });
    expect(addStep(p, "chart", "chart", { inputIds: ["group"] })).toEqual({ x: 1608, y: 298 });
  });

  it("W3 three children of one source stack in its column", () => {
    const p = page();
    addStep(p, "source", "from", { measuredHeight: 436 });
    expect(addStep(p, "sql", "sql", { inputIds: ["source"], measuredHeight: 547 })).toEqual({ x: 776, y: 298 });
    expect(addStep(p, "table", "table", { inputIds: ["source"], measuredHeight: 377 })).toEqual({ x: 776, y: 893 });
    expect(addStep(p, "chart", "chart", { inputIds: ["source"] })).toEqual({ x: 776, y: 1318 });
  });

  it("W4 toolbar: connected, then two new flows; variant with the selection kept", () => {
    const p = page();
    addStep(p, "source", "from", { measuredHeight: 436 });
    expect(addStep(p, "sql", "sql", { inputIds: ["source"], measuredHeight: 201 })).toEqual({ x: 776, y: 298 });
    expect(addStep(p, "table", "table", { measuredHeight: 146 })).toEqual({ x: 360, y: 1005 });
    expect(addStep(p, "chart", "chart")).toEqual({ x: 360, y: 1542 });

    const v = page();
    addStep(v, "source", "from", { measuredHeight: 436 });
    addStep(v, "sql", "sql", { inputIds: ["source"], measuredHeight: 201 });
    expect(addStep(v, "table", "table", { inputIds: ["sql"] })).toEqual({ x: 1192, y: 298 });
    expect(addStep(v, "chart", "chart", { inputIds: ["table"] })).toEqual({ x: 1608, y: 298 });
  });

  it("W5 a second flow beside the W2 chain", () => {
    const p = w2Canvas();
    expect(addStep(p, "s2", "from", { measuredHeight: 436 })).toEqual({ x: 360, y: 1250 });
    expect(addStep(p, "s3", "from")).toEqual({ x: 360, y: 1846 });
    expect(addStep(p, "sql2", "sql", { inputIds: ["s2"], measuredHeight: 547 })).toEqual({ x: 776, y: 1250 });
    expect(addStep(p, "chart2", "chart", { inputIds: ["sql2"] })).toEqual({ x: 1192, y: 1250 });
  });

  it("W6 the owner's canvas, rows 1-10", () => {
    const p = ownersCanvas();
    const at = (id: string) => {
      const step = p.steps.find((s) => s.id === id)!;
      return { x: step.x, y: step.y };
    };
    expect(at("estados")).toEqual({ x: 360, y: 298 });
    expect(at("indicadores")).toEqual({ x: 360, y: 894 });
    expect(at("union")).toEqual({ x: 776, y: 298 });
    expect(at("verTabla")).toEqual({ x: 1192, y: 298 });
    expect(at("sql1")).toEqual({ x: 1192, y: 723 });
    expect(at("chart1")).toEqual({ x: 1608, y: 723 });
    expect(at("sql2")).toEqual({ x: 1192, y: 1318 });
    expect(at("chart2")).toEqual({ x: 1608, y: 1318 });
    expect(at("sql3")).toEqual({ x: 1192, y: 1913 });
    expect(at("chart3")).toEqual({ x: 1608, y: 1913 });
  });

  it("W7 a single chart from SQL 1 goes down its column past the assistant's chart", () => {
    const p = ownersCanvas();
    p.steps.push(typed("aiUnion", "join", 776, 2620), typed("aiChart", "chart", 1192, 2620));
    expect(placeStep({ page: p, size: newStepSize("chart"), inputIds: ["sql1"] })).toEqual({ x: 1608, y: 3088 });
  });

  it("W11 frames push a new flow; an empty frame too", () => {
    const step = row("s", 100, 100, 320, 436);
    const frame = { x: 72, y: 56, width: 400, height: 520 };
    expect(placeStep({ page: page([step], [frame]), size: newStepSize("from") })).toEqual({ x: 100, y: 736 });
    const empty = { x: 0, y: 800, width: 500, height: 300 };
    expect(placeStep({ page: page([step], [frame, empty]), size: newStepSize("from") })).toEqual({
      x: 100,
      y: 1260,
    });
  });

  it("W12 preferred point: moved down when taken, rounded when free", () => {
    const p = page([row("s", 400, 250, 320, 436)]);
    expect(placeStep({ page: p, size: newStepSize("from"), preferredPoint: { x: 440, y: 300 } })).toEqual({
      x: 440,
      y: 734,
    });
    expect(placeStep({ page: p, size: newStepSize("from"), preferredPoint: { x: 1000.4, y: 99.6 } })).toEqual({
      x: 1000,
      y: 100,
    });
  });

  it("W13 two inputs: x from the one further right, y from input 0", () => {
    const p = page([row("A", 100, 100, 320, 436), row("B", 600, 700, 320, 436)]);
    expect(placeStep({ page: p, size: newStepSize("join"), inputIds: ["A", "B"] })).toEqual({ x: 1016, y: 100 });
    expect(placeStep({ page: p, size: newStepSize("join"), inputIds: ["B", "A"] })).toEqual({ x: 1016, y: 700 });
  });

  it("W14 a measured height larger than the floor counts", () => {
    const p = page([row("in", -416, 0, 320, 436), row("sql", 0, 0, 320, 547, 600)]);
    expect(placeStep({ page: p, size: newStepSize("table"), inputIds: ["in"] })).toEqual({ x: 0, y: 648 });
  });

  it("W15 a measured height smaller than the floor does not shrink it", () => {
    const p = page([row("in", -416, 0, 320, 436), row("join", 0, 0, 320, 683, 304)]);
    expect(placeStep({ page: p, size: newStepSize("table"), inputIds: ["in"] })).toEqual({ x: 0, y: 731 });
  });

  it("exactly 48 apart is free; a hair closer is taken", () => {
    const at = (obstacle: PlacementStep) =>
      placeStep({ page: page([row("I", -416, 0, 320, 100), obstacle]), size: newStepSize("table"), inputIds: ["I"] });
    // Spot (0, 0), table 320×377. O ends at x -48: exactly 48 to the left.
    expect(at(row("O", -368, 200, 320, 100))).toEqual({ x: 0, y: 0 });
    // O starts at y 425 = 377 + 48: exactly 48 below.
    expect(at(row("O", 0, 425, 320, 100))).toEqual({ x: 0, y: 0 });
    // Half a pixel closer on the x axis: taken, the step goes 48 below O (300 + 48).
    expect(at(row("O", -367.5, 200, 320, 100))).toEqual({ x: 0, y: 348 });
  });

  const w16 = () =>
    page([row("a", 100, 50, 320, 377), row("b", 500, 150, 320, 377), row("c", 900, 250, 320, 377)]);

  it("W16 the jsdom canvas of InfiniteCanvas: a chart from the first table, a source", () => {
    expect(placeStep({ page: w16(), size: newStepSize("chart"), inputIds: ["a"] })).toEqual({ x: 516, y: 675 });
    expect(placeStep({ page: w16(), size: newStepSize("from") })).toEqual({ x: 100, y: 787 });
  });

  it("W16b a table from the first table is blocked only by the second", () => {
    expect(placeStep({ page: w16(), size: newStepSize("table"), inputIds: ["a"] })).toEqual({ x: 516, y: 575 });
  });

  it("W17 decimals from old canvases are rounded", () => {
    const p = page([row("in", 424.31, 410.96, 320, 436)]);
    expect(placeStep({ page: p, size: newStepSize("table"), inputIds: ["in"] })).toEqual({ x: 840, y: 411 });
  });

  it("W19 a long column ends without a cap", () => {
    const steps = [row("in", -416, 0, 320, 100)];
    for (let i = 0; i < 50; i += 1) steps.push(row(`s${i}`, 0, i * 110, 320, 100));
    expect(placeStep({ page: page(steps), size: newStepSize("table"), inputIds: ["in"] })).toEqual({
      x: 0,
      y: 5538,
    });
  });

  it("the search ends on a column of 2000 steps, each deciding the next y at most once", () => {
    const steps = [row("in", -416, 0, 320, 100)];
    for (let i = 0; i < 2000; i += 1) steps.push(row(`s${i}`, 0, i * 110 + (i % 3) * 0.25, 320, 100));
    const last = 1999 * 110 + (1999 % 3) * 0.25;
    expect(placeStep({ page: page(steps), size: newStepSize("table"), inputIds: ["in"] })).toEqual({
      x: 0,
      y: Math.ceil(last + 100 + 48),
    });
  });

  it("W20 a single sql from a framed step stays next to it", () => {
    const p = page([row("S", 360, 298, 320, 436)], [{ x: 332, y: 254, width: 400, height: 520 }]);
    expect(placeStep({ page: p, size: newStepSize("sql"), inputIds: ["S"] })).toEqual({ x: 776, y: 298 });
  });

  it("W23 a page whose only content is a frame", () => {
    const framed = page([], [{ x: 300, y: 200, width: 500, height: 400 }], { x: 360, y: 298 });
    expect(placeStep({ page: framed, size: newStepSize("from") })).toEqual({ x: 360, y: 760 });
    expect(placeStep({ page: page([], [], { x: 360, y: 298 }), size: newStepSize("from") })).toEqual({
      x: 360,
      y: 298,
    });
  });

  it("W25 unusable values are ignored", () => {
    const p = page(
      [
        row("A", 100, 100, 320, 436),
        row("N", Number.NaN, 300, 320, 436),
        row("I", 0, 2000, 320, Number.POSITIVE_INFINITY),
      ],
      [{ x: 0, y: Number.NaN, width: 400, height: 400 }]
    );
    expect(placeStep({ page: p, size: newStepSize("from") })).toEqual({ x: 100, y: 696 });
    expect(placeStep({ page: p, size: newStepSize("from"), preferredPoint: { x: Number.NaN, y: 5 } })).toEqual({
      x: 100,
      y: 696,
    });
    expect(placeStep({ page: p, size: newStepSize("from"), inputIds: ["N"] })).toEqual({ x: 100, y: 696 });
    expect(placeStep({ page: p, size: newStepSize("table"), inputIds: ["A"] })).toEqual({ x: 516, y: 100 });
  });

  it("W26 two sources first, then branches of the first (L9, option (a) kept)", () => {
    const p = page();
    expect(addStep(p, "S1", "from", { measuredHeight: 436 })).toEqual({ x: 360, y: 298 });
    expect(addStep(p, "S2", "from", { measuredHeight: 436 })).toEqual({ x: 360, y: 894 });
    expect(addStep(p, "sqlA", "sql", { inputIds: ["S1"], measuredHeight: 547 })).toEqual({ x: 776, y: 298 });
    // In S2's row, 96 to its right.
    expect(addStep(p, "tableA", "table", { inputIds: ["S1"], measuredHeight: 377 })).toEqual({ x: 776, y: 893 });
    // 424 below S2.
    expect(addStep(p, "sqlB", "sql", { inputIds: ["S2"] })).toEqual({ x: 776, y: 1318 });
  });

  it("W27 the floors at work", () => {
    const a = page();
    addStep(a, "S", "from", { measuredHeight: 436 });
    expect(addStep(a, "join", "join", { inputIds: ["S"], measuredHeight: 146 })).toEqual({ x: 776, y: 298 });
    expect(addStep(a, "table", "table", { inputIds: ["S"] })).toEqual({ x: 776, y: 1029 });

    const b = page();
    addStep(b, "estados", "from", { measuredHeight: 436 });
    addStep(b, "indicadores", "from", { measuredHeight: 436 });
    addStep(b, "union", "join", { inputIds: ["estados"], measuredHeight: 683 });
    expect(addStep(b, "verTabla", "table", { inputIds: ["union"], measuredHeight: 146 })).toEqual({
      x: 1192,
      y: 298,
    });
    expect(addStep(b, "sql1", "sql", { inputIds: ["union"] })).toEqual({ x: 1192, y: 723 });
  });
});

describe("placeBlock worked examples", () => {
  it("W6 row 11: the assistant's union and chart go to the strip below their span", () => {
    expect(
      placeBlock({
        page: ownersCanvas(),
        steps: [block("u", "join", [["estados", 0], ["indicadores", 1]]), block("c", "chart", [["u", 0]])],
      })
    ).toEqual({ u: { x: 776, y: 2620 }, c: { x: 1192, y: 2620 } });
  });

  it("W6 row 11: a lower step outside the block's span does not push the strip down", () => {
    const p = ownersCanvas();
    p.steps.push(row("lejos", -2000, 4000, 320, 436));
    expect(
      placeBlock({
        page: p,
        steps: [block("u", "join", [["estados", 0], ["indicadores", 1]]), block("c", "chart", [["u", 0]])],
      })
    ).toEqual({ u: { x: 776, y: 2620 }, c: { x: 1192, y: 2620 } });
  });

  it("block inputs listed out of inputIndex order: y still comes from input 0", () => {
    const p = page([row("A", 100, 100, 320, 436), row("B", 600, 700, 320, 436)]);
    expect(
      placeBlock({
        page: p,
        steps: [block("j", "join", [["B", 1], ["A", 0]]), block("c", "chart", [["j", 0]])],
      })
    ).toEqual({ j: { x: 1016, y: 100 }, c: { x: 1432, y: 100 } });
  });

  it("W8 the same plan on the W2 canvas", () => {
    expect(
      placeBlock({
        page: w2Canvas(),
        steps: [block("u", "join", [["source", 0], ["source", 1]]), block("c", "chart", [["u", 0]])],
      })
    ).toEqual({ u: { x: 776, y: 1250 }, c: { x: 1192, y: 1250 } });
  });

  it("W9 a block that fits stays in its row", () => {
    expect(
      placeBlock({
        page: page([row("sql", 100, 100, 320, 547)]),
        steps: [block("c", "chart", [["sql", 0]]), block("t", "table", [["c", 0]])],
      })
    ).toEqual({ c: { x: 516, y: 100 }, t: { x: 1372, y: 100 } });
  });

  it("W10 «Crear mapa» on the W2 canvas starts a new flow", () => {
    expect(
      placeBlock({
        page: w2Canvas(),
        steps: [
          block("map:geo", "from"),
          block("map:data", "from"),
          block("map:join", "join", [["map:geo", 0], ["map:data", 1]]),
          block("map:chart", "chart", [["map:join", 0]]),
        ],
      })
    ).toEqual({
      "map:geo": { x: 360, y: 1250 },
      "map:data": { x: 360, y: 1734 },
      "map:join": { x: 776, y: 1250 },
      "map:chart": { x: 1192, y: 1250 },
    });
  });

  it("W18 an assistant plan on an empty page", () => {
    expect(
      placeBlock({
        page: page([], [], { x: 120, y: 140 }),
        steps: [block("a", "from"), block("b", "table", [["a", 0]]), block("c", "table", [["a", 0]])],
      })
    ).toEqual({ a: { x: 120, y: 140 }, b: { x: 536, y: 140 }, c: { x: 536, y: 565 } });
  });

  it("W20 a block that hangs from a framed step fits next to it; same without the frame", () => {
    const steps = [block("sql", "sql", [["S", 0]]), block("chart", "chart", [["sql", 0]])];
    const expected = { sql: { x: 776, y: 298 }, chart: { x: 1192, y: 298 } };
    expect(
      placeBlock({
        page: page([row("S", 360, 298, 320, 436)], [{ x: 332, y: 254, width: 400, height: 520 }]),
        steps,
      })
    ).toEqual(expected);
    expect(placeBlock({ page: page([row("S", 360, 298, 320, 436)]), steps })).toEqual(expected);
  });

  it("W21 a block step with an input inside and an input on the page lies right of both", () => {
    expect(
      placeBlock({
        page: page([row("E1", 0, 0, 320, 436), row("E2", 2000, 0, 320, 436)]),
        steps: [block("t", "table", [["E1", 0]]), block("j", "join", [["t", 0], ["E2", 1]])],
      })
    ).toEqual({ t: { x: 416, y: 0 }, j: { x: 2416, y: 0 } });
  });

  it("W22 a root without inputs listed before the anchor goes below it", () => {
    expect(
      placeBlock({
        page: page([row("E", 360, 298, 320, 436)]),
        steps: [block("N", "from"), block("T", "table", [["E", 0]])],
      })
    ).toEqual({ T: { x: 776, y: 298 }, N: { x: 776, y: 723 } });
  });

  it("W24 the anchor sits where the rule puts it as a single step", () => {
    expect(
      placeBlock({
        page: page([row("S", 0, 0, 320, 436), row("q", 416, 0, 320, 547, 547)]),
        steps: [block("t", "table", [["S", 0]]), block("c", "chart", [["t", 0]])],
      })
    ).toEqual({ t: { x: 416, y: 595 }, c: { x: 832, y: 595 } });

    const second = page();
    addStep(second, "S", "from", { measuredHeight: 436 });
    addStep(second, "T", "from", { measuredHeight: 436 });
    expect(addStep(second, "q", "sql", { inputIds: ["S"], measuredHeight: 547 })).toEqual({ x: 776, y: 298 });
    expect(
      placeBlock({
        page: second,
        steps: [block("a", "sql", [["S", 0]]), block("b", "group", [["a", 0]]), block("c", "chart", [["b", 0]])],
      })
    ).toEqual({ a: { x: 776, y: 893 }, b: { x: 1192, y: 893 }, c: { x: 1608, y: 893 } });
  });

  it("a single block step is placed as a single step", () => {
    const p = page([row("sql", 100, 100, 320, 547)]);
    expect(placeBlock({ page: p, steps: [block("c", "chart", [["sql", 0]])] })).toEqual({
      c: placeStep({ page: p, size: newStepSize("chart"), inputIds: ["sql"] }),
    });
    expect(placeBlock({ page: p, steps: [block("c", "chart", [["sql", 0]])] })).toEqual({ c: { x: 516, y: 100 } });
  });
});

// ---------------------------------------------------------------------------
// Property tests (seeded, deterministic)
// ---------------------------------------------------------------------------

/** mulberry32: a small deterministic generator, so every run sees the same cases. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const int = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const BAD_VALUES = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
const NEW_SIZES: PlacementSize[] = ALL_TYPES.map((type) => newStepSize(type));

function coordinate(rng: Rng): number {
  const base = int(rng, -250, 500) * 8;
  return rng() < 0.2 ? base + Math.round(rng() * 1000) / 100 : base;
}

function randomPage(rng: Rng): PlacementPage {
  const withBad = rng() < 0.1;
  const steps: PlacementStep[] = [];
  const count = int(rng, 0, 14);
  for (let i = 0; i < count; i += 1) {
    const step: PlacementStep = {
      id: `p${i}`,
      x: coordinate(rng),
      y: coordinate(rng),
      width: rng() < 0.5 ? 320 : 760,
      height: int(rng, 146, 900),
    };
    if (rng() < 0.5) step.measuredHeight = int(rng, 100, 1000);
    if (rng() < 0.2) step.measuredWidth = int(rng, 200, 900);
    if (withBad && rng() < 0.3) {
      const field = pick(rng, ["x", "y", "width", "height", "measuredHeight", "measuredWidth"] as const);
      step[field] = pick(rng, BAD_VALUES);
    }
    steps.push(step);
  }
  const frames: CanvasRect[] = [];
  const frameCount = int(rng, 0, 2);
  for (let i = 0; i < frameCount; i += 1) {
    const frame: CanvasRect = {
      x: coordinate(rng),
      y: coordinate(rng),
      width: int(rng, 200, 1600),
      height: int(rng, 200, 1200),
    };
    if (withBad && rng() < 0.3) {
      frame[pick(rng, ["x", "y", "width", "height"] as const)] = pick(rng, BAD_VALUES);
    }
    frames.push(frame);
  }
  return { steps, frames, emptyPagePosition: { x: int(rng, 0, 600), y: int(rng, 0, 600) } };
}

const finite = (value: number | undefined): value is number => typeof value === "number" && Number.isFinite(value);
const usableStep = (s: PlacementStep) => finite(s.x) && finite(s.y) && finite(s.width) && finite(s.height);
const usableFrame = (f: CanvasRect) => finite(f.x) && finite(f.y) && finite(f.width) && finite(f.height);

function effective(s: PlacementStep): CanvasRect {
  return {
    x: s.x,
    y: s.y,
    width: Math.max(s.width, finite(s.measuredWidth) ? s.measuredWidth : 0),
    height: Math.max(s.height, finite(s.measuredHeight) ? s.measuredHeight : 0),
  };
}

function takes(candidate: CanvasRect, other: CanvasRect, clearance: number): boolean {
  return (
    candidate.x < other.x + other.width + clearance &&
    other.x < candidate.x + candidate.width + clearance &&
    candidate.y < other.y + other.height + clearance &&
    other.y < candidate.y + candidate.height + clearance
  );
}

function takenByPage(candidate: CanvasRect, p: PlacementPage, withFrames: boolean): boolean {
  const steps = p.steps.filter(usableStep).map(effective);
  if (steps.some((s) => takes(candidate, s, PLACEMENT_CLEARANCE))) return true;
  return withFrames && p.frames.filter(usableFrame).some((f) => takes(candidate, f, 0));
}

function reversed(p: PlacementPage): PlacementPage {
  return { ...p, steps: [...p.steps].reverse(), frames: [...p.frames].reverse() };
}

describe("placeStep properties (seeded)", () => {
  it("holds every property of section 7.2 on 3000 seeded cases", () => {
    for (let seed = 1; seed <= 3000; seed += 1) {
      const rng = mulberry32(seed);
      const p = randomPage(rng);
      const size = pick(rng, NEW_SIZES);
      const mode = pick(rng, ["inputs", "preferred", "none"] as const);
      const params: Parameters<typeof placeStep>[0] = { page: p, size };
      if (mode === "inputs" && p.steps.length > 0) {
        const ids = [pick(rng, p.steps).id];
        if (rng() < 0.4) ids.push(pick(rng, p.steps).id);
        params.inputIds = ids;
      } else if (mode === "preferred") {
        params.preferredPoint = {
          x: int(rng, -2000, 4000) + Math.round(rng() * 100) / 100,
          y: int(rng, -2000, 4000) + Math.round(rng() * 100) / 100,
        };
      }
      const before = structuredClone(p);
      const result = placeStep(params);
      const context = `seed ${seed}, mode ${mode}`;
      const rect = { ...result, ...size };

      // 4. integers
      expect(Number.isInteger(result.x), context).toBe(true);
      expect(Number.isInteger(result.y), context).toBe(true);
      // 2. existing steps never move
      expect(p, context).toEqual(before);
      // 3. same input, same output
      expect(placeStep(params), context).toEqual(result);
      expect(placeStep({ ...params, page: before }), context).toEqual(result);
      expect(placeStep({ ...params, page: reversed(p) }), context).toEqual(result);

      const usable = p.steps.filter(usableStep);
      const byId = new Map(usable.map((s) => [s.id, effective(s)]));
      const inputs = (params.inputIds ?? []).map((id) => byId.get(id)).filter((r): r is CanvasRect => !!r);
      const preferred =
        params.preferredPoint && finite(params.preferredPoint.x) && finite(params.preferredPoint.y)
          ? params.preferredPoint
          : null;
      const effectiveMode = inputs.length > 0 ? "inputs" : preferred ? "preferred" : "none";

      // 1. never taken by a step; frames only in the «none» mode
      expect(takenByPage(rect, p, effectiveMode === "none"), context).toBe(false);

      if (effectiveMode === "inputs") {
        // 5. right of the inputs, top aligned when free, first free place
        const x0 = Math.round(Math.max(...inputs.map((r) => r.x + r.width)) + 96);
        const y0 = Math.round(inputs[0].y);
        expect(result.x, context).toBe(x0);
        expect(result.y, context).toBeGreaterThanOrEqual(y0);
        if (!takenByPage({ x: x0, y: y0, ...size }, p, false)) {
          expect(result, context).toEqual({ x: x0, y: y0 });
        }
        if (result.y > y0) {
          expect(takenByPage({ x: result.x, y: result.y - 1, ...size }, p, false), context).toBe(true);
        }
      } else if (effectiveMode === "preferred") {
        // 6. preferred point
        expect(result.x, context).toBe(Math.round(preferred!.x));
        expect(result.y, context).toBeGreaterThanOrEqual(Math.round(preferred!.y));
        if (result.y > Math.round(preferred!.y)) {
          expect(takenByPage({ x: result.x, y: result.y - 1, ...size }, p, false), context).toBe(true);
        }
      } else {
        // 7. new flow
        const frames = p.frames.filter(usableFrame);
        const all = [...usable.map(effective), ...frames];
        if (all.length === 0) {
          expect(result, context).toEqual(p.emptyPagePosition);
        } else {
          const x = usable.length > 0 ? Math.round(Math.min(...usable.map((s) => s.x))) : p.emptyPagePosition.x;
          expect(result.x, context).toBe(x);
          expect(result.y, context).toBeGreaterThanOrEqual(
            Math.max(...all.map((r) => r.y + r.height)) + NEW_FLOW_GAP_Y
          );
        }
      }
    }
  });
});

function hasCycle(steps: readonly PlacementBlockStep[]): boolean {
  const ids = new Set(steps.map((s) => s.id));
  const state = new Map<string, number>();
  const byId = new Map(steps.map((s) => [s.id, s]));
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const input of byId.get(id)!.inputs) {
      if (ids.has(input.id) && visit(input.id)) return true;
    }
    state.set(id, 2);
    return false;
  };
  return steps.some((s) => visit(s.id));
}

describe("placeBlock properties (seeded)", () => {
  it("holds every block property of section 7.2 on 2000 seeded cases", () => {
    let cycles = 0;
    for (let seed = 1; seed <= 2000; seed += 1) {
      const rng = mulberry32(100000 + seed);
      const p = randomPage(rng);
      const count = int(rng, 2, 5);
      const steps: PlacementBlockStep[] = [];
      for (let i = 0; i < count; i += 1) {
        const inputs: Array<{ id: string; inputIndex: number }> = [];
        const inputCount = int(rng, 0, 2);
        for (let k = 0; k < inputCount; k += 1) {
          const r = rng();
          if (r < 0.55 && i > 0) inputs.push({ id: `b${int(rng, 0, i - 1)}`, inputIndex: k });
          else if (r < 0.65) inputs.push({ id: `b${int(rng, 0, count - 1)}`, inputIndex: k });
          else if (r < 0.95 && p.steps.length > 0) inputs.push({ id: pick(rng, p.steps).id, inputIndex: k });
          else inputs.push({ id: "unknown", inputIndex: k });
        }
        steps.push({ id: `b${i}`, size: pick(rng, NEW_SIZES), inputs });
      }
      const context = `seed ${seed}`;
      const before = structuredClone(p);
      const result = placeBlock({ page: p, steps });

      expect(Object.keys(result).sort(), context).toEqual(steps.map((s) => s.id).sort());
      expect(p, context).toEqual(before);
      expect(placeBlock({ page: p, steps }), context).toEqual(result);

      const rects = new Map(steps.map((s) => [s.id, { ...result[s.id], ...s.size }]));
      for (const s of steps) {
        const r = rects.get(s.id)!;
        expect(Number.isInteger(r.x) && Number.isInteger(r.y), context).toBe(true);
        if (steps.length > 1) {
          expect(takenByPage(r, p, true), `${context}, ${s.id}`).toBe(false);
        } else {
          expect(takenByPage(r, p, false), `${context}, ${s.id}`).toBe(false);
        }
      }
      for (let i = 0; i < steps.length; i += 1) {
        for (let j = i + 1; j < steps.length; j += 1) {
          expect(
            takes(rects.get(steps[i].id)!, rects.get(steps[j].id)!, PLACEMENT_CLEARANCE),
            `${context}, ${steps[i].id} × ${steps[j].id}`
          ).toBe(false);
        }
      }

      if (hasCycle(steps)) {
        cycles += 1;
        continue;
      }
      const blockIds = new Set(steps.map((s) => s.id));
      const pageRects = new Map(p.steps.filter(usableStep).map((s) => [s.id, effective(s)]));
      for (const s of steps) {
        for (const input of s.inputs) {
          const inputRect = blockIds.has(input.id) ? rects.get(input.id) : pageRects.get(input.id);
          if (!inputRect) continue;
          expect(result[s.id].x, `${context}, ${s.id} from ${input.id}`).toBeGreaterThanOrEqual(
            Math.round(inputRect.x + inputRect.width) + 96
          );
        }
      }
    }
    expect(cycles).toBeGreaterThan(0);
  });
});
