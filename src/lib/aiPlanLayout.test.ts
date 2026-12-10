import { describe, expect, it } from "vitest";
import type { AIGraphEdge, AIGraphNode, AIGraphPlan } from "@/lib/aiGraph";
import { AI_EMPTY_PAGE_POSITION, buildAIPlanLayout } from "@/lib/aiPlanLayout";
import {
  newStepSize,
  placeStep,
  type PlacementPage,
  type PlacementPoint,
  type PlacementStep,
} from "@/lib/canvasPlacement";
import type { NodeType } from "@/types/nodes";

/** A page step of a type without a nodeSizes entry: catalogue width × floor of its type. */
function typed(id: string, type: NodeType, x: number, y: number, measuredHeight?: number): PlacementStep {
  const size = newStepSize(type);
  const step: PlacementStep = { id, x, y, width: size.width, height: size.height };
  if (measuredHeight !== undefined) step.measuredHeight = measuredHeight;
  return step;
}

function page(steps: PlacementStep[] = [], emptyPagePosition: PlacementPoint = AI_EMPTY_PAGE_POSITION): PlacementPage {
  return { steps, frames: [], emptyPagePosition };
}

/** Places one step of a type next to its inputs and adds it to the page (sequential canvases). */
function addStep(target: PlacementPage, id: string, type: NodeType, inputIds: string[] = []): void {
  const point = placeStep({ page: target, size: newStepSize(type), inputIds });
  target.steps.push(typed(id, type, point.x, point.y, newStepSize(type).height));
}

/** The owner's canvas, rows 1-10 of W6 of the contract. */
function ownersCanvas(): PlacementPage {
  const p = page([], { x: 360, y: 298 });
  addStep(p, "estados", "from");
  addStep(p, "indicadores", "from");
  addStep(p, "union", "join", ["estados"]);
  addStep(p, "verTabla", "table", ["union"]);
  addStep(p, "sql1", "sql", ["union"]);
  addStep(p, "chart1", "chart", ["sql1"]);
  addStep(p, "sql2", "sql", ["union"]);
  addStep(p, "chart2", "chart", ["sql2"]);
  addStep(p, "sql3", "sql", ["union"]);
  addStep(p, "chart3", "chart", ["sql3"]);
  return p;
}

/** The W2 chain: source → sql → group → chart. */
function w2Canvas(): PlacementPage {
  const p = page([], { x: 360, y: 298 });
  addStep(p, "source", "from");
  addStep(p, "sql", "sql", ["source"]);
  addStep(p, "group", "group", ["sql"]);
  addStep(p, "chart", "chart", ["group"]);
  return p;
}

function node(id: string, type: NodeType): AIGraphNode {
  return { id, type, config: {} as AIGraphNode["config"] };
}

function edge(from: string, to: string, toInputIndex = 0): AIGraphEdge {
  return { from, to, toInputIndex };
}

function planOf(nodes: AIGraphNode[], edges: AIGraphEdge[] = []): AIGraphPlan {
  return { summary: "", warnings: [], nodes, edges };
}

describe("buildAIPlanLayout", () => {
  it("places a new AI flow in a fresh lane when the canvas is empty", () => {
    const plan: AIGraphPlan = {
      summary: "new flow",
      warnings: [],
      nodes: [
        { id: "source", type: "from", config: { tableName: "sample_data", filters: [] } },
        { id: "chart", type: "chart", config: { chartType: "bar" } },
      ],
      edges: [
        { from: "source", to: "chart", toInputIndex: 0 },
      ],
    };

    const positions = buildAIPlanLayout(plan, {
      page: { steps: [], frames: [], emptyPagePosition: AI_EMPTY_PAGE_POSITION },
    });

    expect(positions).toEqual({ source: { x: 120, y: 140 }, chart: { x: 536, y: 140 } });
  });

  it("a plan that hangs from nothing starts a new flow below the page", () => {
    const plan: AIGraphPlan = {
      summary: "new flow",
      warnings: [],
      nodes: [
        { id: "source", type: "from", config: { tableName: "sample_data", filters: [] } },
        { id: "table", type: "table", config: { hiddenColumns: [] } },
      ],
      edges: [
        { from: "source", to: "table", toInputIndex: 0 },
      ],
    };

    const positions = buildAIPlanLayout(plan, {
      page: page([{ id: "chart-1", x: 100, y: 80, width: 760, height: 420 }]),
    });

    expect(positions).toEqual({ source: { x: 100, y: 660 }, table: { x: 516, y: 660 } });
  });

  it("stacks unconnected plan steps 48 apart in one column", () => {
    const plan: AIGraphPlan = {
      summary: "parallel flow",
      warnings: [],
      nodes: [
        { id: "chart_a", type: "chart", config: { chartType: "bar" } },
        { id: "chart_b", type: "chart", config: { chartType: "line" } },
      ],
      edges: [],
    };

    const positions = buildAIPlanLayout(plan, { page: page() });

    expect(positions.chart_a).toEqual({ x: 120, y: 140 });
    expect(positions.chart_b).toEqual({ x: 120, y: 608 });
    expect(positions.chart_b.y - positions.chart_a.y).toBe(468);
  });

  it("a single chart hanging from an existing sql lands next to it", () => {
    const positions = buildAIPlanLayout(planOf([node("g", "chart")], [edge("sql-1", "g")]), {
      page: page([typed("sql-1", "sql", 100, 100)]),
    });

    expect(positions).toEqual({ g: { x: 516, y: 100 } });
  });

  it("W6 row 11: a union of the two sources and its chart go to the strip below their span", () => {
    const plan = planOf(
      [node("u", "join"), node("g", "chart")],
      [edge("estados", "u", 0), edge("indicadores", "u", 1), edge("u", "g", 0)],
    );

    const positions = buildAIPlanLayout(plan, { page: ownersCanvas() });

    expect(positions).toEqual({ u: { x: 776, y: 2620 }, g: { x: 1192, y: 2620 } });
  });

  it("W8: the same plan on the W2 canvas, both inputs from the source", () => {
    const plan = planOf(
      [node("u", "join"), node("g", "chart")],
      [edge("source", "u", 0), edge("source", "u", 1), edge("u", "g", 0)],
    );

    const positions = buildAIPlanLayout(plan, { page: w2Canvas() });

    expect(positions).toEqual({ u: { x: 776, y: 1250 }, g: { x: 1192, y: 1250 } });
  });

  it("W18: a plan on an empty page starts at the assistant's empty-page position", () => {
    const plan = planOf(
      [node("a", "from"), node("b", "table"), node("c", "table")],
      [edge("a", "b"), edge("a", "c")],
    );

    const positions = buildAIPlanLayout(plan, { page: page() });

    expect(positions).toEqual({ a: { x: 120, y: 140 }, b: { x: 536, y: 140 }, c: { x: 536, y: 565 } });
  });

  it("W21: a plan step with an input inside the plan and one on the page lies right of both", () => {
    const plan = planOf(
      [node("t", "table"), node("j", "join")],
      [edge("E1", "t"), edge("t", "j", 0), edge("E2", "j", 1)],
    );

    const positions = buildAIPlanLayout(plan, {
      page: page([typed("E1", "from", 0, 0), typed("E2", "from", 2000, 0)]),
    });

    expect(positions).toEqual({ t: { x: 416, y: 0 }, j: { x: 2416, y: 0 } });
  });

  it("a step without plan inputs is placed from the predicted automatic source", () => {
    const positions = buildAIPlanLayout(planOf([node("t", "table")]), {
      page: page([typed("source", "from", 100, 100)]),
      autoSourceId: "source",
    });

    expect(positions).toEqual({ t: { x: 516, y: 100 } });
  });

  it("without a predicted source the same step starts a new flow", () => {
    const positions = buildAIPlanLayout(planOf([node("t", "table")]), {
      page: page([typed("source", "from", 100, 100)]),
      autoSourceId: null,
    });

    expect(positions).toEqual({ t: { x: 100, y: 696 } });
  });

  it("a predicted source that is not a positioned step of the page is ignored", () => {
    const positions = buildAIPlanLayout(planOf([node("t", "table")]), {
      page: page([typed("source", "from", 100, 100)]),
      autoSourceId: "elsewhere",
    });

    expect(positions).toEqual({ t: { x: 100, y: 696 } });
  });

  it("a plan source never takes the predicted source as its input", () => {
    const positions = buildAIPlanLayout(planOf([node("s", "from")]), {
      page: page([typed("source", "from", 100, 100)]),
      autoSourceId: "source",
    });

    expect(positions).toEqual({ s: { x: 100, y: 696 } });
  });

  it("a step with a plan input does not also take the predicted source", () => {
    const plan = planOf([node("a", "from"), node("t", "table")], [edge("a", "t")]);

    const positions = buildAIPlanLayout(plan, {
      page: page([typed("source", "from", 100, 100)]),
      autoSourceId: "source",
    });

    // No anchor: the block starts a new flow below the page, as without a prediction.
    expect(positions).toEqual({ a: { x: 100, y: 696 }, t: { x: 516, y: 696 } });
  });

  it("a join missing its second input takes the predicted source there, as the orchestrator connects it", () => {
    const plan = planOf([node("t", "table"), node("j", "join")], [edge("E1", "t"), edge("t", "j", 0)]);
    const p = page([typed("E1", "from", 0, 0), typed("E2", "from", 2000, 0)]);

    // E2 at input 1 pushes the join right of E2, as in W21.
    expect(buildAIPlanLayout(plan, { page: p, autoSourceId: "E2" })).toEqual({ t: { x: 416, y: 0 }, j: { x: 2416, y: 0 } });
    // Without the prediction the join stays next to t.
    expect(buildAIPlanLayout(plan, { page: p, autoSourceId: null })).toEqual({ t: { x: 416, y: 0 }, j: { x: 832, y: 0 } });
  });

  it("returns keys for the plan's nodes only and never moves the page", () => {
    const p = page([typed("source", "from", 100, 100), typed("sql-1", "sql", 516, 100)]);
    const before = structuredClone(p);
    const plan = planOf([node("t", "table"), node("g", "chart")], [edge("sql-1", "t"), edge("t", "g")]);

    const positions = buildAIPlanLayout(plan, { page: p, autoSourceId: "source" });

    expect(Object.keys(positions).sort()).toEqual(["g", "t"]);
    expect(p).toEqual(before);
  });

  it("returns an empty layout for an empty plan", () => {
    expect(buildAIPlanLayout(planOf([]), { page: page([typed("source", "from", 100, 100)]) })).toEqual({});
  });
});
