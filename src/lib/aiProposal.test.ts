import { describe, expect, it } from "vitest";
import { t, tp } from "@/i18n";
import { formatList } from "@/i18n/format";
import type { DAGEdge, DAGNode } from "@/engine/types";
import type { AIGraphEdge, AIGraphNode, AIGraphPlan } from "@/lib/aiGraph";
import { getNodeKindLabel } from "@/lib/nodeKinds";
import { getStepDisplayName } from "@/lib/stepDisplayName";
import type { CanvasPage } from "@/types/canvas";
import type { DataTable } from "@/types/data";
import {
  checkProposal,
  describeProposal,
  factualSummary,
  overclaims,
  proposalHistoryText,
  type DescribeContext,
  type ProposalCheckContext,
} from "./aiProposal";

const PAGE = "pagina-1";
const PAGE_NAME = "Página 1";

function step(id: string, type: DAGNode["type"], config: Record<string, unknown> = {}, over: Partial<DAGNode> = {}): DAGNode {
  return { id, type, config: config as DAGNode["config"], inputIds: [], result: null, status: "idle", pageId: PAGE, ...over };
}

function edge(from: string, to: string, toInputIndex = 0): DAGEdge {
  return { id: `${from}-${to}-${toInputIndex}`, fromNodeId: from, toNodeId: to, toInputIndex };
}

function planNode(id: string, type: AIGraphNode["type"], config: Record<string, unknown> = {}, replaces?: string): AIGraphNode {
  return { id, type, config: config as AIGraphNode["config"], ...(replaces ? { replaces } : {}) };
}

function planOf(nodes: AIGraphNode[], edges: Array<[string, string, number?]> = [], warnings: string[] = []): AIGraphPlan {
  const planEdges: AIGraphEdge[] = edges.map(([from, to, index]) => ({ from, to, toInputIndex: index ?? 0 }));
  return { summary: "", nodes, edges: planEdges, warnings };
}

function ctxOf(nodes: DAGNode[], edges: DAGEdge[] = [], over: Partial<DescribeContext> = {}): DescribeContext {
  const map = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return { nodes: map, edges, sentNodes: map, pageId: PAGE, pageName: PAGE_NAME, selectedNodeId: null, ...over };
}

const ventasTable: DataTable = { name: "ventas", rowCount: 1, columns: [] };
const clientesTable: DataTable = { name: "clientes", rowCount: 1, columns: [] };
const pages: CanvasPage[] = [
  { id: PAGE, name: "Page 1", order: 0 },
  { id: "pagina-2", name: "Page 2", order: 1 },
];

function nowOf(nodes: DAGNode[], edges: DAGEdge[] = [], over: Partial<ProposalCheckContext> = {}): ProposalCheckContext {
  return {
    nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
    edges,
    pageId: PAGE,
    pages,
    tables: [ventasTable, clientesTable],
    selectedNodeId: null,
    ...over,
  };
}

const kind = (type: string, config?: unknown) => getNodeKindLabel(type, config);
const existing = (name: string) => t("ai.panel.proposal.sourceExisting", { name });
const fresh = (name: string) => t("ai.panel.proposal.sourceNew", { name });

// Two sources on the page: no automatic candidate unless one is selected or the plan names it.
const ventas = step("ventas-id", "from", { tableName: "ventas" });
const clientes = step("clientes-id", "from", { tableName: "clientes" });

describe("describeProposal: new steps", () => {
  it.each([
    ["sql", { query: "SELECT 1" }],
    ["group", {}],
    ["join", {}],
    ["chart", { chartType: "bar" }],
    ["table", {}],
    ["distinct", {}],
    ["javascript", { code: "return input;" }],
    ["controls", {}],
  ] as const)("names a new «%s» step by its kind", (type, config) => {
    const { items } = describeProposal(planOf([planNode("n", type, config)]), ctxOf([ventas, clientes]));
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe(t("ai.panel.proposal.items.addStep", { kind: kind(type, config) }));
    expect(items[0].key).toBe("n");
  });

  it("names a code chart by its own kind and a titled chart by its title", () => {
    const code = { variant: "code", customEnabled: true, customCode: "return 1;", title: "Ventas por mes" };
    const { items } = describeProposal(
      planOf([planNode("g", "chart", code), planNode("h", "chart", { chartType: "bar", title: "Barras" })]),
      ctxOf([ventas, clientes]),
    );
    expect(items[0].text).toBe(t("ai.panel.proposal.items.addChartTitled", { kind: kind("chart", code), title: "Ventas por mes" }));
    expect(items[1].text).toBe(t("ai.panel.proposal.items.addChartTitled", { kind: kind("chart"), title: "Barras" }));
  });

  it("says the table of a new source, and only the kind without one", () => {
    const { items, snapshot } = describeProposal(
      planOf([planNode("f", "from", { tableName: "ventas" }), planNode("g", "from", {})]),
      ctxOf([]),
    );
    expect(items[0].text).toBe(t("ai.panel.proposal.items.addSource", { kind: kind("from"), table: "ventas" }));
    expect(items[1].text).toBe(t("ai.panel.proposal.items.addStep", { kind: kind("from") }));
    expect(snapshot.tables).toEqual(["ventas"]);
    expect(snapshot.autoNeeded).toBe(false);
  });

  it("tells an existing source from a new one and keeps the existing one in the snapshot", () => {
    const plan = planOf(
      [planNode("s", "sql", { query: "SELECT 1" }), planNode("g", "group", {}), planNode("c", "chart", { chartType: "bar", title: "Total" })],
      [["ventas-id", "s"], ["s", "g"], ["g", "c"]],
    );
    const { items, snapshot } = describeProposal(plan, ctxOf([ventas, clientes]));
    expect(items[0].text).toBe(
      t("ai.panel.proposal.items.addStepConnected", { kind: kind("sql"), sources: existing(getStepDisplayName(ventas)) }),
    );
    expect(items[1].text).toBe(t("ai.panel.proposal.items.addStepConnected", { kind: kind("group"), sources: fresh(kind("sql")) }));
    expect(items[2].text).toBe(
      t("ai.panel.proposal.items.addChartTitledConnected", { kind: kind("chart"), title: "Total", sources: fresh(kind("group")) }),
    );
    expect(snapshot.existingSteps).toEqual([{ id: "ventas-id", name: "ventas" }]);
    expect(snapshot.autoNeeded).toBe(false);
    expect(snapshot.autoSource).toBeNull();
  });

  it("names the automatic source when there is a single candidate", () => {
    const { items, snapshot } = describeProposal(planOf([planNode("g", "group", {})]), ctxOf([ventas]));
    expect(items[0].text).toBe(t("ai.panel.proposal.items.addStepConnected", { kind: kind("group"), sources: existing("ventas") }));
    expect(snapshot.autoNeeded).toBe(true);
    expect(snapshot.autoSource).toEqual({ id: "ventas-id", name: "ventas" });
  });

  it("names no source when there is no candidate, but remembers that one was needed", () => {
    const { items, snapshot } = describeProposal(planOf([planNode("g", "group", {})]), ctxOf([ventas, clientes]));
    expect(items[0].text).toBe(t("ai.panel.proposal.items.addStep", { kind: kind("group") }));
    expect(snapshot.autoNeeded).toBe(true);
    expect(snapshot.autoSource).toBeNull();
  });

  it("prefers the selected candidate", () => {
    const { snapshot } = describeProposal(planOf([planNode("g", "group", {})]), ctxOf([ventas, clientes], [], { selectedNodeId: "clientes-id" }));
    expect(snapshot.autoSource).toEqual({ id: "clientes-id", name: "clientes" });
  });

  it("fills the second input of a join with the automatic source", () => {
    const { items } = describeProposal(planOf([planNode("j", "join", {})], [["clientes-id", "j", 0]]), ctxOf([ventas, clientes], [], { selectedNodeId: "ventas-id" }));
    expect(items[0].text).toBe(
      t("ai.panel.proposal.items.addStepConnected", { kind: kind("join"), sources: formatList([existing("clientes"), existing("ventas")]) }),
    );
  });

  it("counts only the last plan connection of a join input, and the automatic one takes the free input", () => {
    const { items } = describeProposal(
      planOf([planNode("j", "join", {})], [["clientes-id", "j", 0], ["ventas-id", "j", 0]]),
      ctxOf([ventas, clientes, step("otra", "sql", {}, { status: "success" })], [], { selectedNodeId: "otra" }),
    );
    expect(items[0].text).toBe(
      t("ai.panel.proposal.items.addStepConnected", {
        kind: kind("join"),
        sources: formatList([existing("ventas"), existing(getStepDisplayName(step("otra", "sql")))]),
      }),
    );
  });

  it("names the automatic source of a join even when it already feeds the join's other input from further up", () => {
    // ventas → (new SQL) → join input 0; the orchestrator only looks at direct inputs, so ventas also goes to input 1.
    const { items, snapshot } = describeProposal(
      planOf([planNode("s", "sql", { query: "SELECT 1" }), planNode("j", "join", {})], [["ventas-id", "s"], ["s", "j", 0]]),
      ctxOf([ventas]),
    );
    expect(items[1].text).toBe(
      t("ai.panel.proposal.items.addStepConnected", { kind: kind("join"), sources: formatList([fresh(kind("sql")), existing("ventas")]) }),
    );
    expect(snapshot.autoSource).toEqual({ id: "ventas-id", name: "ventas" });
  });

  it("does not add the automatic source to a join it already feeds directly", () => {
    const { items } = describeProposal(planOf([planNode("j", "join", {})], [["ventas-id", "j", 0]]), ctxOf([ventas]));
    expect(items[0].text).toBe(t("ai.panel.proposal.items.addStepConnected", { kind: kind("join"), sources: existing("ventas") }));
  });
});

describe("describeProposal: connections to existing steps", () => {
  const chart = step("chart-id", "chart", { chartType: "bar", title: "Mapa" });

  it("connects a new step to a free input of an existing one", () => {
    const { items, snapshot } = describeProposal(
      planOf([planNode("s", "sql", { query: "SELECT 1" })], [["ventas-id", "s"], ["s", "chart-id"]]),
      ctxOf([ventas, clientes, chart]),
    );
    expect(items[1]).toMatchObject({
      key: "edge:s:chart-id:0",
      text: t("ai.panel.proposal.items.connectExisting", { from: kind("sql"), to: "Mapa" }),
    });
    // The line says which way the data goes: the existing step takes it from the new one (B1).
    expect(items[1].text).toBe(`Hacer que el paso «Mapa» tome sus datos del paso nuevo «${kind("sql")}».`);
    expect(snapshot.existingSteps).toEqual([
      { id: "ventas-id", name: "ventas" },
      { id: "chart-id", name: "Mapa" },
    ]);
    expect(snapshot.existingInputs).toEqual([{ to: "chart-id", toName: "Mapa", index: 0, from: null }]);
  });

  it("says which step loses the input it replaces", () => {
    const { items, snapshot } = describeProposal(
      planOf([planNode("s", "sql", { query: "SELECT 1" })], [["ventas-id", "s"], ["s", "chart-id"]]),
      ctxOf([ventas, clientes, chart], [edge("clientes-id", "chart-id")]),
    );
    expect(items[1].text).toBe(
      t("ai.panel.proposal.items.connectExistingInstead", { from: kind("sql"), to: "Mapa", previous: "clientes" }),
    );
    expect(snapshot.existingInputs).toEqual([{ to: "chart-id", toName: "Mapa", index: 0, from: "clientes-id" }]);
  });
});

describe("describeProposal: replacements and code", () => {
  const codeChart = step("cc", "chart", { variant: "code", customEnabled: true, customCode: "return 1;", title: "Ventas por mes" });

  it("changes the code of an existing chart, with or without a new title", () => {
    const plan = planOf([
      planNode("r1", "chart", { variant: "code", customCode: "return 2;" }, "cc"),
      planNode("r2", "chart", { variant: "code", customCode: "return 3;", title: "Ventas por mes" }, "cc"),
      planNode("r3", "chart", { variant: "code", customCode: "return 4;", title: "Ventas 2025" }, "cc"),
    ]);
    const { items, snapshot } = describeProposal(plan, ctxOf([ventas, codeChart], [edge("ventas-id", "cc")]));
    expect(items.map((i) => i.text)).toEqual([
      t("ai.panel.proposal.items.changeChartCode", { chart: "Ventas por mes" }),
      t("ai.panel.proposal.items.changeChartCode", { chart: "Ventas por mes" }),
      t("ai.panel.proposal.items.changeChartCodeAndTitle", { chart: "Ventas por mes", title: "Ventas 2025" }),
    ]);
    expect(items[0].code).toEqual({ label: t("ai.panel.proposal.codeLabelReplace", { chart: "Ventas por mes" }), text: "return 2;" });
    expect(items[0].runsInBrowser).toBeUndefined();
    expect(snapshot.replacedCharts[0]).toEqual({ id: "cc", name: "Ventas por mes", code: "return 1;", inputId: "ventas-id" });
    expect(snapshot.autoNeeded).toBe(false);
  });

  it("shows the code of SQL, JavaScript and code charts, and warns only for JavaScript", () => {
    const plan = planOf([
      planNode("s", "sql", { query: "SELECT * FROM ventas" }),
      planNode("j", "javascript", { code: "return input;" }),
      planNode("g", "chart", { variant: "code", customEnabled: true, customCode: "return Plot.plot({});" }),
      planNode("t", "table", {}),
    ]);
    const { items } = describeProposal(plan, ctxOf([ventas, clientes]));
    expect(items[0].code).toEqual({ label: t("ai.panel.proposal.codeLabel", { step: kind("sql") }), text: "SELECT * FROM ventas" });
    expect(items[0].runsInBrowser).toBeUndefined();
    expect(items[1].code).toEqual({ label: t("ai.panel.proposal.codeLabel", { step: kind("javascript") }), text: "return input;" });
    expect(items[1].runsInBrowser).toBe(true);
    expect(items[2].code?.text).toBe("return Plot.plot({});");
    expect(items[2].runsInBrowser).toBeUndefined();
    expect(items[3].code).toBeUndefined();
    expect(items[3].runsInBrowser).toBeUndefined();
  });

  it("numbers code boxes that would have the same name", () => {
    const plan = planOf([planNode("a", "sql", { query: "SELECT 1" }), planNode("b", "sql", { query: "SELECT 2" })]);
    const { items } = describeProposal(plan, ctxOf([ventas, clientes]));
    expect(items.map((i) => i.code?.label)).toEqual([
      t("ai.panel.proposal.codeLabelNumbered", { step: kind("sql"), n: 1, total: 2 }),
      t("ai.panel.proposal.codeLabelNumbered", { step: kind("sql"), n: 2, total: 2 }),
    ]);
  });
});

describe("checkProposal", () => {
  const codeChart = step("cc", "chart", { variant: "code", customEnabled: true, customCode: "return 1;", title: "Ventas por mes" });
  const target = step("chart-id", "chart", { chartType: "bar", title: "Mapa" });

  /** A proposal that names every kind of thing the check looks at. */
  function full() {
    const nodes = [ventas, clientes, codeChart, target];
    const edges = [edge("ventas-id", "cc"), edge("clientes-id", "chart-id")];
    const plan = planOf(
      [
        planNode("f", "from", { tableName: "clientes" }),
        planNode("s", "sql", { query: "SELECT 1" }),
        planNode("r", "chart", { variant: "code", customCode: "return 2;" }, "cc"),
      ],
      [["ventas-id", "s"], ["s", "chart-id"]],
    );
    const { snapshot } = describeProposal(plan, ctxOf(nodes, edges));
    return { proposal: { snapshot }, nodes, edges };
  }

  it("passes when the canvas did not change", () => {
    const { proposal, nodes, edges } = full();
    expect(checkProposal(proposal, nowOf(nodes, edges))).toEqual({ ok: true });
  });

  const final = (reason: string) => ({ ok: false, final: true, reason });
  const fixable = (hint: string) => ({ ok: false, final: false, hint });

  it("stops when the page is gone", () => {
    const { proposal, nodes, edges } = full();
    expect(checkProposal(proposal, nowOf(nodes, edges, { pages: [pages[1]], pageId: "pagina-2" }))).toEqual(
      final(t("ai.panel.proposal.reasons.pageGone", { page: PAGE_NAME })),
    );
  });

  it("stops when a named step is gone or moved to another page", () => {
    const { proposal, nodes, edges } = full();
    expect(checkProposal(proposal, nowOf(nodes.filter((n) => n.id !== "ventas-id"), edges))).toEqual(
      final(t("ai.panel.proposal.reasons.stepGone", { step: "ventas" })),
    );
    const moved = nodes.map((n) => (n.id === "chart-id" ? { ...n, pageId: "pagina-2" } : n));
    expect(checkProposal(proposal, nowOf(moved, edges))).toEqual(final(t("ai.panel.proposal.reasons.stepGone", { step: "Mapa" })));
  });

  it("stops when the chart to change is gone, edited or fed by another step", () => {
    const { proposal, nodes, edges } = full();
    expect(checkProposal(proposal, nowOf(nodes.filter((n) => n.id !== "cc"), edges))).toEqual(
      final(t("ai.panel.proposal.reasons.chartGone", { chart: "Ventas por mes" })),
    );
    const edited = nodes.map((n) => (n.id === "cc" ? { ...n, config: { ...n.config, customCode: "return 9;" } as DAGNode["config"] } : n));
    expect(checkProposal(proposal, nowOf(edited, edges))).toEqual(
      final(t("ai.panel.proposal.reasons.chartEdited", { chart: "Ventas por mes" })),
    );
    // Still on the canvas but no longer a code chart: the orchestrator would skip the change (H3).
    const plain = nodes.map((n) => (n.id === "cc" ? { ...n, config: { chartType: "bar", title: "Ventas por mes" } as DAGNode["config"] } : n));
    expect(checkProposal(proposal, nowOf(plain, edges))).toEqual(
      final(t("ai.panel.proposal.reasons.chartNotCode", { chart: "Ventas por mes" })),
    );
    const refed = [edge("clientes-id", "cc"), edge("clientes-id", "chart-id")];
    expect(checkProposal(proposal, nowOf(nodes, refed))).toEqual(
      final(t("ai.panel.proposal.reasons.chartEdited", { chart: "Ventas por mes" })),
    );
  });

  it("stops when a table is gone", () => {
    const { proposal, nodes, edges } = full();
    expect(checkProposal(proposal, nowOf(nodes, edges, { tables: [ventasTable] }))).toEqual(
      final(t("ai.panel.proposal.reasons.tableGone", { table: "clientes" })),
    );
  });

  it("stops when another step now takes the input the card named", () => {
    const { proposal, nodes } = full();
    const changed = [edge("ventas-id", "cc"), edge("ventas-id", "chart-id")];
    expect(checkProposal(proposal, nowOf(nodes, changed))).toEqual(final(t("ai.panel.proposal.reasons.inputChanged", { step: "Mapa" })));
  });

  it("asks to go back to the page of the proposal", () => {
    const { proposal, nodes, edges } = full();
    expect(checkProposal(proposal, nowOf(nodes, edges, { pageId: "pagina-2" }))).toEqual(
      fixable(t("ai.panel.proposal.hints.pageChanged", { page: PAGE_NAME })),
    );
  });

  it("stops when a step deleted while the model answered is back, since the plan would connect it (H1)", () => {
    const s = step("sql-id", "sql", { query: "SELECT 1" });
    const plan = planOf([planNode("g", "group", {})], [["sql-id", "g"]]);
    // Sent with the query on the canvas; the answer arrives after it was deleted.
    const { items, snapshot } = describeProposal(plan, ctxOf([ventas], [], { sentNodes: { "ventas-id": ventas, "sql-id": s } }));
    expect(items.map((i) => i.text)).toEqual([t("ai.panel.proposal.items.addStepConnected", { kind: kind("group"), sources: existing("ventas") })]);
    expect(checkProposal({ snapshot }, nowOf([ventas]))).toEqual({ ok: true });
    // Ctrl+Z brings it back before «Permitir»: the orchestrator would connect the new step to it.
    expect(checkProposal({ snapshot }, nowOf([ventas, s]))).toEqual(
      final(t("ai.panel.proposal.reasons.stepBack", { step: getStepDisplayName(s) })),
    );
    // Same for a step the new one would feed.
    const toPlan = planOf([planNode("n", "sql", { query: "SELECT 2" })], [["ventas-id", "n"], ["n", "sql-id"]]);
    const back = describeProposal(toPlan, ctxOf([ventas], [], { sentNodes: { "ventas-id": ventas, "sql-id": s } })).snapshot;
    expect(checkProposal({ snapshot: back }, nowOf([ventas, s]))).toEqual(
      final(t("ai.panel.proposal.reasons.stepBack", { step: getStepDisplayName(s) })),
    );
  });

  it("checks in the order of the contract: a missing step wins over a missing table and a page change", () => {
    const { proposal, nodes, edges } = full();
    const result = checkProposal(proposal, nowOf(nodes.filter((n) => n.id !== "ventas-id"), edges, { tables: [], pageId: "pagina-2" }));
    expect(result).toEqual(final(t("ai.panel.proposal.reasons.stepGone", { step: "ventas" })));
  });

  describe("the automatic source", () => {
    const plan = planOf([planNode("g", "group", {})]);

    it("asks to select the named source when another one would be used now", () => {
      const { snapshot } = describeProposal(plan, ctxOf([ventas, clientes], [], { selectedNodeId: "ventas-id" }));
      expect(checkProposal({ snapshot }, nowOf([ventas, clientes], [], { selectedNodeId: "clientes-id" }))).toEqual(
        fixable(t("ai.panel.proposal.hints.selectSource", { step: "ventas", now: "clientes" })),
      );
      expect(checkProposal({ snapshot }, nowOf([ventas, clientes], [], { selectedNodeId: "ventas-id" }))).toEqual({ ok: true });
    });

    it("asks to select the named source when none would be used now", () => {
      const { snapshot } = describeProposal(plan, ctxOf([ventas, clientes], [], { selectedNodeId: "ventas-id" }));
      expect(checkProposal({ snapshot }, nowOf([ventas, clientes]))).toEqual(
        fixable(t("ai.panel.proposal.hints.selectSourceNone", { step: "ventas" })),
      );
    });

    it("only asks to select when the status of a step changed and the named source is still a candidate (F3)", () => {
      const done = { columns: [], rows: [] } as unknown as DAGNode["result"];
      const a = step("sql-a", "sql", {}, { status: "success", result: done });
      const b = step("sql-b", "sql", {}, { status: "idle" });
      const { snapshot } = describeProposal(plan, ctxOf([a, b]));
      expect(snapshot.autoSource).toEqual({ id: "sql-a", name: getStepDisplayName(a) });
      // Only the run states changed: B finished, A runs again. A is still a candidate, so selecting it fixes it.
      const result = checkProposal({ snapshot }, nowOf([{ ...a, status: "running", result: null }, { ...b, status: "success", result: done }]));
      expect(result).toEqual(
        fixable(t("ai.panel.proposal.hints.selectSource", { step: getStepDisplayName(a), now: getStepDisplayName(b) })),
      );
    });

    it("stops when the named source can no longer be used", () => {
      const { snapshot } = describeProposal(plan, ctxOf([ventas]));
      const broken = { ...ventas, status: "error" as const };
      expect(checkProposal({ snapshot }, nowOf([broken]))).toEqual(final(t("ai.panel.proposal.reasons.sourceUnavailable", { step: "ventas" })));
    });

    it("stops when a source appears where the card named none (F1)", () => {
      const { snapshot } = describeProposal(plan, ctxOf([ventas, clientes]));
      expect(snapshot.autoSource).toBeNull();
      expect(checkProposal({ snapshot }, nowOf([ventas, clientes], [], { selectedNodeId: "clientes-id" }))).toEqual(
        final(t("ai.panel.proposal.reasons.sourceAppeared", { step: "clientes" })),
      );
    });

    it("does not look at the automatic source when no step needs it", () => {
      const { snapshot } = describeProposal(planOf([planNode("s", "sql", {})], [["ventas-id", "s"]]), ctxOf([ventas, clientes]));
      expect(checkProposal({ snapshot }, nowOf([ventas, clientes], [], { selectedNodeId: "clientes-id" }))).toEqual({ ok: true });
    });
  });
});

describe("proposalHistoryText", () => {
  const items = [
    { key: "a", text: "Agregar el paso «Consulta SQL»." },
    { key: "b", text: "Agregar el paso «Tabla»." },
  ];
  const changes = "Agregar el paso «Consulta SQL». Agregar el paso «Tabla».";

  it.each([
    ["rejected", t("ai.panel.proposal.history.rejected", { changes })],
    ["dismissed", t("ai.panel.proposal.history.dismissed", { changes })],
    ["waiting", t("ai.panel.proposal.history.dismissed", { changes })],
    ["applying", t("ai.panel.proposal.history.dismissed", { changes })],
    ["outdated", t("ai.panel.proposal.history.outdated", { changes, reason: "ya no está la tabla «x»." })],
    ["failed", t("ai.panel.proposal.history.failed", { changes, detail: "Falló." })],
  ] as const)("says what happened to a %s proposal", (outcome, expected) => {
    const detail = outcome === "outdated" ? "ya no está la tabla «x»." : outcome === "failed" ? "Falló." : undefined;
    const text = proposalHistoryText(outcome, items, detail);
    expect(text).toBe(expected);
    expect(text.startsWith("Propuse estos cambios en el análisis:")).toBe(true);
    expect(text).toContain(changes);
  });
});

describe("overclaims and factualSummary", () => {
  it("flags the notes that mean less was applied than the model described", () => {
    expect(overclaims([t("ai.plan.unsupportedStep")])).toBe(true);
    expect(overclaims([t("ai.plan.replaceNotFound")])).toBe(true);
    expect(overclaims([t("ai.plan.replaceNeedsNewChart")])).toBe(true);
    expect(overclaims([t("ai.plan.replaceNoCode")])).toBe(true);
    expect(overclaims([t("ai.plan.edgeMissingSteps")])).toBe(true);
    expect(overclaims([t("ai.plan.groupCompleted")])).toBe(false);
    expect(overclaims([])).toBe(false);
  });

  it("counts the new steps, or says a chart's code changed", () => {
    expect(factualSummary(planOf([planNode("a", "sql", {}), planNode("b", "table", {})]))).toBe(tp("ai.plan.summaryCreated", 2));
    expect(factualSummary(planOf([planNode("r", "chart", { variant: "code" }, "cc")]))).toBe(t("ai.plan.summaryReplaced"));
  });
});
