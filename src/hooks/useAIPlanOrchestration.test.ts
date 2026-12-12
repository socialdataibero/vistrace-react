import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dagStoreApi } from "@/stores/dagStore";
import type { AIGraphPlan } from "@/lib/aiGraph";
import type { DAGNode } from "@/engine/types";
import type { ChartConfig, NodeType } from "@/types/nodes";
import { t } from "@/i18n";
import { getNodeKindLabel } from "@/lib/nodeKinds";
import { describeAINode } from "@/lib/canvasAIHelpers";
import { describeCodeChartError } from "@/components/nodes/chart/CodeChartView";
import { humanizeError } from "@/lib/errorMessages";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";
import { buildAIPlanLayout } from "@/lib/aiPlanLayout";
import { maskEngineMessage } from "@/lib/aiCodeChartContext";
import { placeBlock } from "@/lib/canvasPlacement";
import type { CanvasFrame } from "@/types/canvas";
import {
  forgetCodeChartReport,
  onCodeChartRerunRequest,
  reportCodeChartState,
} from "@/components/nodes/chart/sandbox/codeChartReports";
import { useAIPlanOrchestration } from "./useAIPlanOrchestration";

vi.mock("@/lib/aiCodeChartContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/aiCodeChartContext")>();
  return { ...actual, maskEngineMessage: vi.fn((message: string) => message) };
});

vi.mock("@/lib/aiPlanLayout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/aiPlanLayout")>();
  return { ...actual, buildAIPlanLayout: vi.fn(actual.buildAIPlanLayout) };
});

vi.mock("@/lib/canvasPlacement", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/canvasPlacement")>();
  return { ...actual, placeBlock: vi.fn(actual.placeBlock) };
});

const originalExecuteAll = dagStoreApi.getState().executeAll;

beforeEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [], executeAll: vi.fn(async () => {}) });
});

afterEach(() => {
  dagStoreApi.setState({ nodes: {}, edges: [], executeAll: originalExecuteAll });
});

function renderPlanHook() {
  const setSelectedNode = vi.fn();
  const onRevealNode = vi.fn();
  const { result } = renderHook(() =>
    useAIPlanOrchestration({
      addNode: (type, config, pageId) => dagStoreApi.getState().addNode(type, config as never, pageId),
      currentPageId: "p1",
      nodePositions: {},
      nodeSizes: {},
      selectedNodeId: null,
      tables: [],
      setNodePositions: vi.fn(),
      setSelectedNode,
      onRevealNode,
    })
  );
  return { apply: result.current, setSelectedNode, onRevealNode };
}

const plan = (focusNodeId?: string): AIGraphPlan => ({
  summary: "",
  warnings: [],
  focusNodeId,
  nodes: [
    { id: "a", type: "from", config: { tableName: "ventas", filters: [] } },
    { id: "b", type: "table", config: { hiddenColumns: [] } },
    { id: "c", type: "table", config: { hiddenColumns: [] } },
  ],
  edges: [
    { from: "a", to: "b", toInputIndex: 0 },
    { from: "a", to: "c", toInputIndex: 0 },
  ],
});

describe("useAIPlanOrchestration — reveal", () => {
  it("reveals the step it selects (the plan's focus step), after selecting it", async () => {
    const { apply, setSelectedNode, onRevealNode } = renderPlanHook();
    await act(async () => {
      await apply(plan("b"));
    });
    const selected = setSelectedNode.mock.calls.at(-1)?.[0];
    expect(dagStoreApi.getState().nodes[selected]?.type).toBe("table");
    expect(onRevealNode).toHaveBeenCalledTimes(1);
    expect(onRevealNode).toHaveBeenCalledWith(selected);
    expect(onRevealNode.mock.invocationCallOrder[0]).toBeGreaterThan(setSelectedNode.mock.invocationCallOrder.at(-1)!);
  });

  it("falls back to the last planned step, as the selection does", async () => {
    const { apply, setSelectedNode, onRevealNode } = renderPlanHook();
    await act(async () => {
      await apply(plan());
    });
    expect(onRevealNode).toHaveBeenCalledWith(setSelectedNode.mock.calls.at(-1)?.[0]);
  });

  it("does not say an existing step was unclear on a page without steps", async () => {
    const { apply } = renderPlanHook();
    let notes: string[] = [];
    await act(async () => {
      notes = await apply({
        summary: "",
        warnings: [],
        nodes: [{ id: "q", type: "sql", config: { query: "SELECT 1", autoRun: false } }],
        edges: [],
      });
    });
    expect(notes).not.toContain(t("ai.plan.unclearSource"));
  });

  it("still says the source is unclear when several existing steps could be it", async () => {
    dagStoreApi.getState().addNode("from", { tableName: "ventas", filters: [] } as never, "p1");
    dagStoreApi.getState().addNode("from", { tableName: "otra", filters: [] } as never, "p1");
    const { apply } = renderPlanHook();
    let notes: string[] = [];
    await act(async () => {
      notes = await apply({
        summary: "",
        warnings: [],
        nodes: [{ id: "q", type: "sql", config: { query: "SELECT 1", autoRun: false } }],
        edges: [],
      });
    });
    expect(notes).toContain(t("ai.plan.unclearSource"));
  });

  it("reveals nothing for an empty plan", async () => {
    const { apply, onRevealNode } = renderPlanHook();
    await act(async () => {
      await apply({ summary: "", warnings: [], nodes: [], edges: [] });
    });
    expect(onRevealNode).not.toHaveBeenCalled();
  });
});

describe("useAIPlanOrchestration — code charts", () => {
  const originalUpdateNodeConfig = dagStoreApi.getState().updateNodeConfig;
  let updateNodeConfig: ReturnType<typeof vi.fn>;

  /** Stand-in for a run: every step that is not a chart ends in success with an (empty) result. */
  const runAllWithRows = vi.fn(async () => {
    const nodes = dagStoreApi.getState().nodes;
    dagStoreApi.setState({
      nodes: Object.fromEntries(Object.entries(nodes).map(([id, n]) => [
        id,
        n.type === "chart" ? n : { ...n, status: "success", result: { columns: [], rows: [], totalRows: 0, sql: "" } } as DAGNode,
      ])),
    });
  });

  beforeEach(() => {
    vi.useFakeTimers();
    dagStoreApi.setState({ executeAll: runAllWithRows });
    updateNodeConfig = vi.fn((id: string, patch: object) => {
      const current = dagStoreApi.getState().nodes[id];
      if (!current) return;
      dagStoreApi.setState({ nodes: { ...dagStoreApi.getState().nodes, [id]: { ...current, config: { ...current.config, ...patch } as never } } });
    });
    dagStoreApi.setState({ updateNodeConfig: updateNodeConfig as never });
  });

  afterEach(() => {
    for (const id of Object.keys(dagStoreApi.getState().nodes)) forgetCodeChartReport(id);
    dagStoreApi.setState({ updateNodeConfig: originalUpdateNodeConfig });
    vi.useRealTimers();
  });

  function renderCodeHook() {
    const setSelectedNode = vi.fn();
    const onRevealNode = vi.fn();
    const addNode = vi.fn((type: NodeType, config: object, pageId: string) => dagStoreApi.getState().addNode(type, config as never, pageId));
    const { result } = renderHook(() =>
      useAIPlanOrchestration({
        addNode,
        currentPageId: "p1",
        nodePositions: {},
        nodeSizes: {},
        selectedNodeId: null,
        tables: [],
        setNodePositions: vi.fn(),
        setSelectedNode,
        onRevealNode,
      })
    );
    return { apply: result.current, addNode, setSelectedNode, onRevealNode };
  }

  /** Starts a plan and returns a tracker of its notes. */
  function start(apply: (plan: AIGraphPlan) => Promise<string[]>, plan: AIGraphPlan) {
    const box: { done: boolean; notes: string[] } = { done: false, notes: [] };
    const promise = apply(plan).then((notes) => {
      box.done = true;
      box.notes = notes;
      return notes;
    });
    return { box, promise };
  }

  const idOf = (predicate: (node: DAGNode) => boolean) => Object.values(dagStoreApi.getState().nodes).find(predicate)!.id;
  const codeChartId = (code: string) => idOf((n) => (n.config as ChartConfig).customCode === code);
  const putNode = (node: Partial<DAGNode> & { id: string; type: NodeType }) => {
    dagStoreApi.setState({
      nodes: { ...dagStoreApi.getState().nodes, [node.id]: { inputIds: [], result: null, status: "idle", pageId: "p1", config: {}, ...node } as DAGNode },
    });
  };

  const sqlAndChart = (code = "Plot.plot({})"): AIGraphPlan => ({
    summary: "",
    warnings: [],
    nodes: [
      { id: "s", type: "sql", config: { query: "SELECT * FROM input" } as never },
      { id: "g", type: "chart", config: { variant: "code", customEnabled: true, customCode: code } as never },
    ],
    edges: [{ from: "s", to: "g", toInputIndex: 0 }],
  });

  it("creates a new sql step and a new code chart, runs, and notes the drawing", async () => {
    const { apply, addNode } = renderCodeHook();
    const { box, promise } = start(apply, sqlAndChart());
    expect(addNode).toHaveBeenCalledTimes(2);
    const chartId = codeChartId("Plot.plot({})");
    await vi.advanceTimersByTimeAsync(0);
    expect(dagStoreApi.getState().executeAll).toHaveBeenCalledTimes(1);
    // First draw without rows, then the rows arrive.
    reportCodeChartState(chartId, { phase: "error", error: { kind: "runtime", message: "no rows" }, hasDrawing: false }, "Plot.plot({})");
    await vi.advanceTimersByTimeAsync(100);
    reportCodeChartState(chartId, { phase: "loading", hasDrawing: false }, "Plot.plot({})");
    reportCodeChartState(chartId, { phase: "drawn", warnings: [] }, "Plot.plot({})");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(box.notes).toContain(t("ai.plan.codeChartDrawn"));
    expect(box.notes).not.toContain(t("ai.plan.chartCompleted"));
  });

  it("an error report notes the failure with the title, the message in «» and the line", async () => {
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, sqlAndChart());
    const chartId = codeChartId("Plot.plot({})");
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState(chartId, { phase: "error", error: { kind: "runtime", message: "x is not defined", line: 3 }, hasDrawing: false }, "Plot.plot({})");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const failure = describeCodeChartError({ kind: "runtime", message: "x is not defined", line: 3 });
    const detail = `${failure.title} «x is not defined» ${t("charts.errors.codeLine", { line: 3 })}`;
    expect(box.notes).toContain(t("ai.plan.codeChartFailed", { detail }));
  });

  it("an error without a message or line carries only the title", async () => {
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, sqlAndChart());
    const chartId = codeChartId("Plot.plot({})");
    reportCodeChartState(chartId, { phase: "error", error: { kind: "no-element", message: "" }, hasDrawing: false }, "Plot.plot({})");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const detail = describeCodeChartError({ kind: "no-element", message: "" }).title;
    expect(box.notes).toContain(t("ai.plan.codeChartFailed", { detail }));
  });

  it("without a report the note is pending after the limit, and the limit is shared by every chart", async () => {
    const { apply } = renderCodeHook();
    const plan = sqlAndChart("uno()");
    plan.nodes.push({ id: "g2", type: "chart", config: { variant: "code", customEnabled: true, customCode: "dos()" } as never });
    plan.edges.push({ from: "s", to: "g2", toInputIndex: 0 });
    const { box, promise } = start(apply, plan);
    await vi.advanceTimersByTimeAsync(0);
    // Both steps are on screen (they report) but neither finishes drawing.
    reportCodeChartState(codeChartId("uno()"), { phase: "loading", hasDrawing: false }, "uno()");
    reportCodeChartState(codeChartId("dos()"), { phase: "loading", hasDrawing: false }, "dos()");
    await vi.advanceTimersByTimeAsync(8999);
    expect(box.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(box.done).toBe(true);
    await promise;
    expect(box.notes.filter((note) => note === t("ai.plan.codeChartPending"))).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("when the input step fails the note says so, with the input's kind, and nothing is awaited", async () => {
    dagStoreApi.setState({
      executeAll: vi.fn(async () => {
        const sqlId = idOf((n) => n.type === "sql");
        const nodes = dagStoreApi.getState().nodes;
        dagStoreApi.setState({ nodes: { ...nodes, [sqlId]: { ...nodes[sqlId], status: "error", error: "boom" } } });
      }),
    });
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, sqlAndChart());
    await vi.advanceTimersByTimeAsync(0);
    expect(box.done).toBe(true);
    await promise;
    expect(box.notes).toContain(t("ai.plan.codeChartNoData", { step: getNodeKindLabel("sql") }));
    expect(box.notes).not.toContain(t("ai.plan.codeChartPending"));
  });

  it("a code chart without code gets no drawing note and no wait", async () => {
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, {
      summary: "",
      warnings: [],
      nodes: [{ id: "g", type: "chart", config: { variant: "code", customEnabled: true } as never }],
      edges: [],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(box.done).toBe(true);
    await promise;
    expect(box.notes.some((note) => [t("ai.plan.codeChartDrawn"), t("ai.plan.codeChartPending")].includes(note))).toBe(false);
  });

  it("auto-connecting a code chart names it «Crear gráfica desde código»", async () => {
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const { apply } = renderCodeHook();
    const { promise } = start(apply, {
      summary: "",
      warnings: [],
      nodes: [{ id: "g", type: "chart", config: { variant: "code", customEnabled: true } as never }],
      edges: [],
    });
    const notes = await promise;
    const chartId = idOf((n) => n.type === "chart");
    expect(notes).toContain(t("ai.plan.autoConnected", { source: describeAINode(dagStoreApi.getState().nodes.src), step: getNodeKindLabel("chart", dagStoreApi.getState().nodes[chartId].config) }));
    expect(getNodeKindLabel("chart", { variant: "code" })).toBe(t("nodeTypes.variants.chartCode.label"));
  });

  it("a code chart whose config also has chartType is not completed like a catalog chart", async () => {
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never, status: "success", result: { columns: [{ name: "region", type: "VARCHAR", nullable: true }, { name: "ventas", type: "DOUBLE", nullable: true }], rows: [], totalRows: 0 } as never });
    const { apply } = renderCodeHook();
    const { promise } = start(apply, {
      summary: "",
      warnings: [],
      nodes: [{ id: "g", type: "chart", config: { variant: "code", customEnabled: true, chartType: "bar" } as never }],
      edges: [{ from: "src", to: "g", toInputIndex: 0 }],
    });
    const notes = await promise;
    expect(updateNodeConfig).not.toHaveBeenCalled();
    expect(notes).not.toContain(t("ai.plan.chartCompleted"));
  });

  const existingCodeChart = (pageId = "p1") =>
    putNode({ id: "chart_x", type: "chart", pageId, config: { variant: "code", customEnabled: true, customCode: "old()", title: "Vieja" } as never });

  const replacement = (replaces: string, title?: string): AIGraphPlan => ({
    summary: "",
    warnings: [],
    nodes: [{ id: "g", type: "chart", replaces, config: { variant: "code", customEnabled: true, customCode: "nuevo()", ...(title ? { title } : {}) } as never }],
    edges: [],
  });

  it("a replacement writes the code into the existing step, asks for a rerun and focuses it", async () => {
    existingCodeChart();
    const rerun = vi.fn();
    const off = onCodeChartRerunRequest("chart_x", rerun);
    const { apply, addNode, setSelectedNode, onRevealNode } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x", "Nueva"));
    expect(addNode).not.toHaveBeenCalled();
    expect(updateNodeConfig).toHaveBeenCalledWith("chart_x", { customCode: "nuevo()", customEnabled: true, title: "Nueva" });
    await vi.advanceTimersByTimeAsync(0);
    expect(rerun).toHaveBeenCalledTimes(1);
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    off();
    expect(box.notes).toContain(t("ai.plan.codeChartReplaced", { undo: formatCombo(["Mod", "Z"], isMacPlatform()) }));
    expect(box.notes).toContain(t("ai.plan.codeChartDrawn"));
    expect(setSelectedNode).toHaveBeenLastCalledWith("chart_x");
    expect(onRevealNode).toHaveBeenCalledWith("chart_x");
  });

  it("a replacement without a title leaves the title alone", async () => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { promise } = start(apply, replacement("chart_x"));
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(updateNodeConfig).toHaveBeenCalledWith("chart_x", { customCode: "nuevo()", customEnabled: true });
  });

  it.each([
    ["is gone", () => {}],
    ["is not a code chart", () => putNode({ id: "chart_x", type: "chart", config: { chartType: "bar" } as never })],
    ["is on another page", () => existingCodeChart("p2")],
  ])("a replacement whose target %s changes nothing", async (_name, arrange) => {
    arrange();
    const rerun = vi.fn();
    const off = onCodeChartRerunRequest("chart_x", rerun);
    const { apply, addNode } = renderCodeHook();
    const notes = await apply(replacement("chart_x"));
    off();
    expect(notes).toContain(t("ai.plan.replaceSkipped"));
    expect(notes).not.toContain(t("ai.plan.codeChartReplaced"));
    expect(updateNodeConfig).not.toHaveBeenCalled();
    expect(addNode).not.toHaveBeenCalled();
    expect(rerun).not.toHaveBeenCalled();
  });

  it("one new step plus one replacement is not a disconnected plan", async () => {
    existingCodeChart();
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const plan = replacement("chart_x");
    plan.nodes.unshift({ id: "t", type: "table", config: { hiddenColumns: [] } as never });
    const { apply, addNode } = renderCodeHook();
    const { promise } = start(apply, plan);
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    const notes = await promise;
    expect(addNode).toHaveBeenCalledTimes(1);
    expect(notes).not.toContain(t("ai.plan.disconnectedSteps"));
  });
  // --- Verdicts, focus and notes after a plan with code charts -----------------------------------------------

  const twoCharts = (): AIGraphPlan => {
    const plan = sqlAndChart("uno()");
    plan.nodes.push({ id: "g2", type: "chart", config: { variant: "code", customEnabled: true, customCode: "dos()" } as never });
    plan.edges.push({ from: "s", to: "g2", toInputIndex: 0 });
    return plan;
  };
  const runtimeError = (message: string, line?: number) =>
    ({ phase: "error", error: { kind: "runtime", message, ...(line !== undefined ? { line } : {}) }, hasDrawing: false }) as const;
  const drawingNotes = (notes: string[]) => notes.filter((note) => note.startsWith("La gráfica "));

  it("the focus step is selected and revealed right after the run, before the verdicts", async () => {
    existingCodeChart();
    const { apply, setSelectedNode, onRevealNode } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(100);
    expect(box.done).toBe(false);
    expect(setSelectedNode).toHaveBeenCalledWith("chart_x");
    expect(onRevealNode).toHaveBeenCalledWith("chart_x");
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(setSelectedNode).toHaveBeenCalledTimes(1);
    expect(onRevealNode).toHaveBeenCalledTimes(1);
  });

  it("a step that never reports (collapsed) gets the not-shown note after 1.5 s, not a 9 s wait", async () => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(1499);
    expect(box.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(box.done).toBe(true);
    expect(box.notes).toContain(t("ai.plan.codeChartNotShown"));
    expect(box.notes).not.toContain(t("ai.plan.codeChartPending"));
  });

  it("a step deleted during the wait gets no note and is not selected again", async () => {
    existingCodeChart();
    const { apply, setSelectedNode, onRevealNode } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", runtimeError("boom"), "nuevo()");
    await vi.advanceTimersByTimeAsync(100);
    const { chart_x: _deleted, ...rest } = dagStoreApi.getState().nodes;
    void _deleted;
    dagStoreApi.setState({ nodes: rest });
    reportCodeChartState("chart_x", { phase: "loading", hasDrawing: false }, "nuevo()");
    forgetCodeChartReport("chart_x");
    await vi.advanceTimersByTimeAsync(9000);
    await promise;
    expect(drawingNotes(box.notes)).toEqual([]);
    expect(setSelectedNode.mock.calls).toEqual([["chart_x"]]);
    expect(onRevealNode.mock.calls).toEqual([["chart_x"]]);
  });

  it("never selects a step that no longer exists after the run", async () => {
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    dagStoreApi.setState({
      executeAll: vi.fn(async () => {
        const nodes = dagStoreApi.getState().nodes;
        dagStoreApi.setState({ nodes: Object.fromEntries(Object.entries(nodes).filter(([, n]) => n.type !== "table")) });
      }),
    });
    const { apply, setSelectedNode, onRevealNode } = renderCodeHook();
    await apply({ summary: "", warnings: [], nodes: [{ id: "t", type: "table", config: { hiddenColumns: [] } as never }], edges: [] });
    expect(setSelectedNode).not.toHaveBeenCalled();
    expect(onRevealNode).not.toHaveBeenCalled();
  });

  it("a step that unmounts while its drawing settles keeps that drawing as the verdict", async () => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(200);
    forgetCodeChartReport("chart_x");
    await vi.advanceTimersByTimeAsync(0);
    await promise;
    expect(box.done).toBe(true);
    expect(box.notes).toContain(t("ai.plan.codeChartDrawn"));
  });

  it.each<[string, Partial<DAGNode>]>([
    ["idle without a result", { status: "idle", result: null }],
    ["success without a result", { status: "success", result: null }],
    ["running", { status: "running", result: null }],
  ])("an input step that ends %s counts as no data, and nothing is awaited", async (_name, inputState) => {
    putNode({ id: "up", type: "group", config: { groupByColumns: [], aggregations: [] } as never, ...inputState });
    dagStoreApi.setState({ executeAll: vi.fn(async () => {}) });
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, {
      summary: "",
      warnings: [],
      nodes: [{ id: "g", type: "chart", config: { variant: "code", customEnabled: true, customCode: "A()" } as never }],
      edges: [{ from: "up", to: "g", toInputIndex: 0 }],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(box.done).toBe(true);
    await promise;
    expect(drawingNotes(box.notes)).toEqual([t("ai.plan.codeChartNoData", { step: getNodeKindLabel("group") })]);
  });

  it("while the input step runs again during the wait, the verdict waits for it", async () => {
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, sqlAndChart());
    await vi.advanceTimersByTimeAsync(0);
    const sqlId = idOf((n) => n.type === "sql");
    const setInputStatus = (status: DAGNode["status"]) => {
      const nodes = dagStoreApi.getState().nodes;
      dagStoreApi.setState({ nodes: { ...nodes, [sqlId]: { ...nodes[sqlId], status } } });
    };
    // A later run of the input (a change made meanwhile) starts while the chart draws the old rows.
    setInputStatus("running");
    reportCodeChartState(codeChartId("Plot.plot({})"), runtimeError("no rows"), "Plot.plot({})");
    await vi.advanceTimersByTimeAsync(400);
    expect(box.done).toBe(false);
    setInputStatus("success");
    reportCodeChartState(codeChartId("Plot.plot({})"), { phase: "drawn", warnings: [] }, "Plot.plot({})");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(drawingNotes(box.notes)).toEqual([t("ai.plan.codeChartDrawn")]);
  });

  it.each(["environment", "data"] as const)("a %s error is a frame failure: no invitation to fix the code", async (kind) => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", { phase: "error", error: { kind, message: "The chart sandbox did not answer" }, hasDrawing: false }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const detail = describeCodeChartError({ kind, message: "" }).title;
    expect(drawingNotes(box.notes)).toEqual([t("ai.plan.codeChartFrameFailed", { detail })]);
  });

  it.each(["no-element", "retired-helper", "timeout", "syntax"] as const)("a %s error invites to fix the code", async (kind) => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", { phase: "error", error: { kind, message: "" }, hasDrawing: false }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const detail = describeCodeChartError({ kind, message: "" }).title;
    expect(drawingNotes(box.notes)).toEqual([t("ai.plan.codeChartFailed", { detail })]);
  });

  it("notes follow plan order when the verdicts arrive in the opposite order, and the failed chart gets the focus", async () => {
    const { apply, setSelectedNode, onRevealNode } = renderCodeHook();
    const { box, promise } = start(apply, twoCharts());
    await vi.advanceTimersByTimeAsync(0);
    const uno = codeChartId("uno()");
    const dos = codeChartId("dos()");
    // The plan's focus (its last node) is selected before the verdicts.
    expect(setSelectedNode.mock.calls).toEqual([[dos]]);
    reportCodeChartState(dos, { phase: "drawn", warnings: [] }, "dos()");
    await vi.advanceTimersByTimeAsync(300);
    reportCodeChartState(uno, runtimeError("x is not defined", 2), "uno()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const failure = describeCodeChartError({ kind: "runtime", message: "x is not defined", line: 2 });
    expect(drawingNotes(box.notes)).toEqual([
      t("ai.plan.codeChartFailed", { detail: `${failure.title} «x is not defined» ${t("charts.errors.codeLine", { line: 2 })}` }),
      t("ai.plan.codeChartDrawn"),
    ]);
    expect(setSelectedNode.mock.calls).toEqual([[dos], [uno]]);
    expect(onRevealNode.mock.calls).toEqual([[dos], [uno]]);
  });

  it("the first chart that failed with a code error gets the focus, not one whose frame failed", async () => {
    const plan = twoCharts();
    plan.nodes.push({ id: "g3", type: "chart", config: { variant: "code", customEnabled: true, customCode: "tres()" } as never });
    plan.edges.push({ from: "s", to: "g3", toInputIndex: 0 });
    const { apply, setSelectedNode } = renderCodeHook();
    const { promise } = start(apply, plan);
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState(codeChartId("uno()"), { phase: "error", error: { kind: "environment", message: "" }, hasDrawing: false }, "uno()");
    reportCodeChartState(codeChartId("dos()"), runtimeError("boom"), "dos()");
    reportCodeChartState(codeChartId("tres()"), runtimeError("boom"), "tres()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(setSelectedNode).toHaveBeenLastCalledWith(codeChartId("dos()"));
  });

  it("a frame failure alone does not move the focus", async () => {
    const { apply, setSelectedNode } = renderCodeHook();
    const { promise } = start(apply, twoCharts());
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState(codeChartId("uno()"), { phase: "error", error: { kind: "environment", message: "" }, hasDrawing: false }, "uno()");
    reportCodeChartState(codeChartId("dos()"), { phase: "drawn", warnings: [] }, "dos()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(setSelectedNode.mock.calls).toEqual([[codeChartId("dos()")]]);
  });

  it("the engine message in a note is what maskEngineMessage returns for that message and code", async () => {
    vi.mocked(maskEngineMessage).mockImplementationOnce(() => "MASCARA");
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", runtimeError("Cannot read properties of undefined (reading 'María López')"), "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(maskEngineMessage).toHaveBeenCalledWith("Cannot read properties of undefined (reading 'María López')", "nuevo()");
    const title = describeCodeChartError({ kind: "runtime", message: "x" }).title;
    expect(drawingNotes(box.notes)).toEqual([t("ai.plan.codeChartFailed", { detail: `${title} «MASCARA»` })]);
    expect(box.notes.join(" ")).not.toContain("María");
  });

  it.each([
    ["a long message", "x".repeat(500), "x".repeat(300)],
    ["a cut that would split a surrogate pair", `${"a".repeat(299)}😀${"b".repeat(10)}`, "a".repeat(299)],
  ])("the engine message is cut to 300 characters (%s)", async (_name, message, quoted) => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", runtimeError(message), "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const title = describeCodeChartError({ kind: "runtime", message: "x" }).title;
    expect(drawingNotes(box.notes)).toEqual([t("ai.plan.codeChartFailed", { detail: `${title} «${quoted}»` })]);
  });

  it("the replacement note names the undo shortcut of the catalog", async () => {
    existingCodeChart();
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, replacement("chart_x"));
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    const note = t("ai.plan.codeChartReplaced", { undo: formatCombo(["Mod", "Z"], isMacPlatform()) });
    expect(box.notes).toContain(note);
    expect(note).not.toContain("{undo}");
  });

  it("a new code chart that ends in error is named by its kind in stepsNeedReview", async () => {
    dagStoreApi.setState({
      executeAll: vi.fn(async () => {
        await runAllWithRows();
        const chartId = idOf((n) => n.type === "chart");
        const nodes = dagStoreApi.getState().nodes;
        dagStoreApi.setState({ nodes: { ...nodes, [chartId]: { ...nodes[chartId], status: "error", error: "boom" } } });
      }),
    });
    const { apply } = renderCodeHook();
    const { box, promise } = start(apply, sqlAndChart());
    await vi.advanceTimersByTimeAsync(1500);
    await promise;
    const details = `${getNodeKindLabel("chart", { variant: "code" })}: ${humanizeError("boom", { nodeType: "chart" }).title}`;
    expect(box.notes).toContain(t("ai.plan.stepsNeedReview", { details }));
    expect(details.startsWith(t("nodeTypes.variants.chartCode.label"))).toBe(true);
  });

  it("the layout receives the new nodes only", async () => {
    existingCodeChart();
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const plan = replacement("chart_x");
    plan.nodes.push({ id: "t", type: "table", config: { hiddenColumns: [] } as never });
    vi.mocked(buildAIPlanLayout).mockClear();
    const { apply } = renderCodeHook();
    const { promise } = start(apply, plan);
    await vi.advanceTimersByTimeAsync(1500);
    await promise;
    expect(buildAIPlanLayout).toHaveBeenCalledTimes(1);
    expect(vi.mocked(buildAIPlanLayout).mock.calls[0][0].nodes.map((n) => n.id)).toEqual(["t"]);
  });

  it("a plan whose only node is a skipped replacement keeps the selection", async () => {
    const { apply, setSelectedNode, onRevealNode } = renderCodeHook();
    await apply(replacement("chart_x"));
    expect(setSelectedNode).not.toHaveBeenCalled();
    expect(onRevealNode).not.toHaveBeenCalled();
  });

  it("the focus may be a replacement even when the plan's last node is another step", async () => {
    existingCodeChart();
    putNode({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const plan = { ...replacement("chart_x"), focusNodeId: "g" };
    plan.nodes = [...plan.nodes, { id: "t", type: "table", config: { hiddenColumns: [] } as never }];
    const { apply, setSelectedNode, onRevealNode } = renderCodeHook();
    const { promise } = start(apply, plan);
    await vi.advanceTimersByTimeAsync(0);
    reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
    await vi.advanceTimersByTimeAsync(400);
    await promise;
    expect(setSelectedNode.mock.calls).toEqual([["chart_x"]]);
    expect(onRevealNode.mock.calls).toEqual([["chart_x"]]);
  });
});

describe("useAIPlanOrchestration — layout", () => {
  type LayoutProps = {
    nodePositions: Record<string, { x: number; y: number }>;
    nodeSizes?: Record<string, { width: number; height: number }>;
    frames?: CanvasFrame[];
    selectedNodeId?: string | null;
  };

  const putStep = (node: Partial<DAGNode> & { id: string; type: NodeType }) => {
    dagStoreApi.setState({
      nodes: { ...dagStoreApi.getState().nodes, [node.id]: { inputIds: [], result: null, status: "idle", pageId: "p1", config: {}, ...node } as DAGNode },
    });
  };

  function renderLayoutHook(initial: LayoutProps) {
    const setNodePositions = vi.fn();
    const hook = renderHook((props: LayoutProps) =>
      useAIPlanOrchestration({
        addNode: (type, config, pageId) => dagStoreApi.getState().addNode(type, config as never, pageId),
        currentPageId: "p1",
        nodePositions: props.nodePositions,
        nodeSizes: props.nodeSizes ?? {},
        frames: props.frames,
        selectedNodeId: props.selectedNodeId ?? null,
        tables: [],
        setNodePositions,
        setSelectedNode: vi.fn(),
        onRevealNode: vi.fn(),
      }), { initialProps: initial });
    return { ...hook, setNodePositions };
  }

  /** The positions the hook wrote for the new steps (the updater applied to an empty map). */
  const writtenPositions = (setNodePositions: ReturnType<typeof vi.fn>) =>
    (setNodePositions.mock.calls[0][0] as (prev: Record<string, unknown>) => Record<string, { x: number; y: number }>)({});

  const oneTable: AIGraphPlan = {
    summary: "",
    warnings: [],
    nodes: [{ id: "t", type: "table", config: { hiddenColumns: [] } as never }],
    edges: [],
  };

  beforeEach(() => {
    vi.mocked(buildAIPlanLayout).mockClear();
    vi.mocked(placeBlock).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads positions when the plan is applied, not when it was requested", async () => {
    putStep({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const { result, rerender } = renderLayoutHook({ nodePositions: { src: { x: 0, y: 0 } } });
    const applyCapturedAtSend = result.current;
    rerender({ nodePositions: { src: { x: 500, y: 600 } }, nodeSizes: { src: { width: 320, height: 450 } } });

    await act(async () => {
      await applyCapturedAtSend(oneTable);
    });

    const steps = vi.mocked(buildAIPlanLayout).mock.calls[0][1].page.steps;
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ id: "src", x: 500, y: 600, width: 320, height: 450 });
  });

  it("a plan edge from an existing step reaches the layout", async () => {
    putStep({ id: "src1", type: "from", config: { tableName: "ventas", filters: [] } as never });
    putStep({ id: "src2", type: "from", config: { tableName: "estados", filters: [] } as never });
    const { result, setNodePositions } = renderLayoutHook({
      nodePositions: { src1: { x: 100, y: 100 }, src2: { x: 100, y: 1000 } },
    });

    await act(async () => {
      await result.current({ ...oneTable, edges: [{ from: "src2", to: "t", toInputIndex: 0 }] });
    });

    expect(vi.mocked(placeBlock).mock.calls[0][0].steps[0].inputs).toContainEqual({ id: "src2", inputIndex: 0 });
    // Two sources and no selection: nothing is predicted, so the place comes from the plan edge alone.
    expect(vi.mocked(buildAIPlanLayout).mock.calls[0][1].autoSourceId).toBeNull();
    expect(Object.values(writtenPositions(setNodePositions))).toEqual([{ x: 516, y: 1000 }]);
  });

  it("never draws a random position", async () => {
    putStep({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const random = vi.spyOn(Math, "random");
    const { result, setNodePositions } = renderLayoutHook({ nodePositions: { src: { x: 100, y: 100 } } });

    await act(async () => {
      await result.current({
        ...oneTable,
        nodes: [...oneTable.nodes, { id: "u", type: "table", config: { hiddenColumns: [] } as never }],
      });
    });

    expect(random).not.toHaveBeenCalled();
    const written = Object.values(writtenPositions(setNodePositions));
    expect(written).toHaveLength(2);
    for (const point of written) {
      expect(Number.isInteger(point.x) && Number.isInteger(point.y)).toBe(true);
    }
  });

  it("frames of another page do not reach the layout", async () => {
    putStep({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    const frames: CanvasFrame[] = [
      { id: "f1", pageId: "p1", name: "Marco", x: 72, y: 56, width: 400, height: 520, nodeIds: ["src"] },
      { id: "f2", pageId: "p2", name: "Otro", x: 0, y: 2000, width: 500, height: 300, nodeIds: [] },
    ];
    const { result } = renderLayoutHook({ nodePositions: { src: { x: 100, y: 100 } }, frames });

    await act(async () => {
      await result.current(oneTable);
    });

    expect(vi.mocked(buildAIPlanLayout).mock.calls[0][1].page.frames).toEqual([{ x: 72, y: 56, width: 400, height: 520 }]);
  });

  it("the predicted automatic source is the one the orchestrator connects", async () => {
    putStep({
      id: "src",
      type: "from",
      status: "success",
      result: { columns: [], rows: [], totalRows: 0, sql: "" } as never,
      config: { tableName: "ventas", filters: [] } as never,
    });
    const { result, setNodePositions } = renderLayoutHook({ nodePositions: { src: { x: 100, y: 100 } }, selectedNodeId: "src" });

    await act(async () => {
      await result.current(oneTable);
    });

    const predicted = vi.mocked(buildAIPlanLayout).mock.calls[0][1].autoSourceId;
    const newId = Object.keys(dagStoreApi.getState().nodes).find((id) => id !== "src")!;
    const connection = dagStoreApi.getState().edges.find((e) => e.toNodeId === newId);
    expect(predicted).toBe("src");
    expect(connection?.fromNodeId).toBe(predicted);
    expect(writtenPositions(setNodePositions)).toEqual({ [newId]: { x: 516, y: 100 } });
  });

  it("with two sources, the prediction and the connection both take the selected one", async () => {
    const ran = { status: "success" as const, result: { columns: [], rows: [], totalRows: 0, sql: "" } as never };
    putStep({ id: "src1", type: "from", ...ran, config: { tableName: "ventas", filters: [] } as never });
    putStep({ id: "src2", type: "from", ...ran, config: { tableName: "estados", filters: [] } as never });
    const { result, setNodePositions } = renderLayoutHook({
      nodePositions: { src1: { x: 100, y: 100 }, src2: { x: 100, y: 1000 } },
      selectedNodeId: "src2",
    });

    await act(async () => {
      await result.current(oneTable);
    });

    const predicted = vi.mocked(buildAIPlanLayout).mock.calls[0][1].autoSourceId;
    const newId = Object.keys(dagStoreApi.getState().nodes).find((id) => id !== "src1" && id !== "src2")!;
    const connection = dagStoreApi.getState().edges.find((e) => e.toNodeId === newId);
    expect(predicted).toBe("src2");
    expect(connection?.fromNodeId).toBe("src2");
    expect(writtenPositions(setNodePositions)).toEqual({ [newId]: { x: 516, y: 1000 } });
  });

  it("a step the plan edits does not move", async () => {
    putStep({ id: "src", type: "from", config: { tableName: "ventas", filters: [] } as never });
    putStep({ id: "chart_x", type: "chart", config: { variant: "code", customEnabled: true, customCode: "viejo()" } as never });
    const { result, setNodePositions } = renderLayoutHook({
      nodePositions: { src: { x: 100, y: 100 }, chart_x: { x: 516, y: 100 } },
    });
    const plan: AIGraphPlan = {
      summary: "",
      warnings: [],
      nodes: [
        { id: "g", type: "chart", replaces: "chart_x", config: { variant: "code", customEnabled: true, customCode: "nuevo()" } as never },
        { id: "t", type: "table", config: { hiddenColumns: [] } as never },
      ],
      edges: [{ from: "src", to: "t", toInputIndex: 0 }],
    };

    await act(async () => {
      const done = result.current(plan);
      reportCodeChartState("chart_x", { phase: "drawn", warnings: [] }, "nuevo()");
      await done;
    });
    forgetCodeChartReport("chart_x");

    const written = writtenPositions(setNodePositions);
    expect(Object.keys(written)).not.toContain("chart_x");
    expect(Object.keys(written)).toHaveLength(1);
  });
});
