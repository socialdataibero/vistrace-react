/**
 * What an assistant proposal would change, in the words of the interface, and whether it can still be applied as
 * described. The panel shows the card from `describeProposal` and runs `checkProposal` when «Permitir» is pressed;
 * nothing here changes the canvas.
 */
import type { DAGEdge, DAGNode } from "@/engine/types";
import { t, tp } from "@/i18n";
import { formatList } from "@/i18n/format";
import type { AIGraphNode, AIGraphPlan } from "@/lib/aiGraph";
import { pickAIAutoConnectSource } from "@/lib/canvasAIHelpers";
import { getNodeKindLabel, isCodeChartNode } from "@/lib/nodeKinds";
import { getStepDisplayName } from "@/lib/stepDisplayName";
import type { CanvasPage } from "@/types/canvas";
import type { DataTable } from "@/types/data";

export type ProposalOutcome = "waiting" | "applying" | "allowed" | "rejected" | "dismissed" | "outdated" | "failed";

export interface ProposalItem {
  /** Id of the plan node, or `edge:<from>:<to>:<index>`. */
  key: string;
  text: string;
  code?: { label: string; text: string };
  /** The step runs its code in the browser window (the «JavaScript (avanzado)» step). */
  runsInBrowser?: boolean;
}

export interface ProposalSnapshot {
  /** The page of the request. */
  pageId: string;
  pageName: string;
  /** Existing steps that the plan's connections name (source or target). */
  existingSteps: { id: string; name: string }[];
  /**
   * Steps that a plan connection names but that were not on the canvas when the proposal arrived (deleted while the
   * model was answering). The card leaves those connections out; if such a step is back, the orchestrator would make
   * them, so the proposal no longer matches the card.
   */
  absentSteps: { id: string; name: string }[];
  /** For each connection to an existing step: who held that input when the proposal arrived. */
  existingInputs: { to: string; toName: string; index: number; from: string | null }[];
  /** Targets of `replaces`, with their code and first input when the proposal arrived. */
  replacedCharts: { id: string; name: string; code: string; inputId: string | null }[];
  /** Tables of the new «Fuente de datos» steps. */
  tables: string[];
  /** Some new step would take the automatic connection if there were a candidate. */
  autoNeeded: boolean;
  /** The automatic source the card names, or null. */
  autoSource: { id: string; name: string } | null;
}

export interface DescribeContext {
  /** The steps when the answer arrived (their run states decide the automatic source). */
  nodes: Record<string, DAGNode>;
  edges: DAGEdge[];
  /** The steps when the message was sent: names steps deleted meanwhile. */
  sentNodes: Record<string, DAGNode>;
  pageId: string;
  pageName: string;
  selectedNodeId: string | null;
}

export interface ProposalCheckContext {
  nodes: Record<string, DAGNode>;
  edges: DAGEdge[];
  pageId: string;
  pages: CanvasPage[];
  tables: DataTable[];
  selectedNodeId: string | null;
}

export type ProposalCheck =
  | { ok: true }
  | { ok: false; final: true; reason: string }
  | { ok: false; final: false; hint: string };

function configOf(node: { config?: unknown }): Record<string, unknown> {
  return (node.config ?? {}) as Record<string, unknown>;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** The name the canvas shows: a chart's title, else the step's display name. */
function nameOfStep(node: DAGNode): string {
  if (node.type === "chart") {
    const title = nonEmpty(configOf(node).title);
    if (title) return title.trim();
  }
  return getStepDisplayName(node);
}

function nameOfNew(node: AIGraphNode): string {
  const config = configOf(node);
  if (node.type === "from") {
    const table = nonEmpty(config.tableName);
    if (table) return table;
  }
  if (node.type === "chart") {
    const title = nonEmpty(config.title);
    if (title) return title.trim();
  }
  return getNodeKindLabel(node.type, node.config);
}

/** The step that holds input `index` of `to`, or null. */
function occupant(edges: DAGEdge[], to: string, index: number): string | null {
  return edges.find((e) => e.toNodeId === to && e.toInputIndex === index)?.fromNodeId ?? null;
}

/** First input of a step (lowest index), like getUpstreamNodes(id)[0]. */
function firstInput(edges: DAGEdge[], id: string): string | null {
  const inputs = edges.filter((e) => e.toNodeId === id).sort((a, b) => a.toInputIndex - b.toInputIndex);
  return inputs[0]?.fromNodeId ?? null;
}

function codeOf(node: AIGraphNode): string | undefined {
  const config = configOf(node);
  if (node.type === "sql") return nonEmpty(config.query);
  if (node.type === "javascript") return nonEmpty(config.code);
  if (isCodeChartNode(node)) return nonEmpty(config.customCode);
  return undefined;
}

/** The lines of the card and what to check again when «Permitir» is pressed. */
export function describeProposal(plan: AIGraphPlan, ctx: DescribeContext): { items: ProposalItem[]; snapshot: ProposalSnapshot } {
  const newNodes = plan.nodes.filter((n) => !n.replaces);
  const replacements = plan.nodes.filter((n) => n.replaces);
  const newById = new Map(newNodes.map((n) => [n.id, n]));
  const isExisting = (id: string) => !newById.has(id) && Boolean(ctx.nodes[id]);
  const nameOfExisting = (id: string) => {
    const node = ctx.nodes[id] ?? ctx.sentNodes[id];
    return node ? nameOfStep(node) : id;
  };

  const existingSteps: ProposalSnapshot["existingSteps"] = [];
  const rememberStep = (id: string) => {
    if (!existingSteps.some((s) => s.id === id)) existingSteps.push({ id, name: nameOfExisting(id) });
  };

  // The connections the orchestrator makes: both ends known, at least one new; the last one per input wins.
  const lastPerInput = new Map<string, { from: string; to: string; index: number }>();
  for (const e of plan.edges) {
    const fromKnown = newById.has(e.from) || isExisting(e.from);
    const toKnown = newById.has(e.to) || isExisting(e.to);
    if (!fromKnown || !toKnown || (!newById.has(e.from) && !newById.has(e.to))) continue;
    const key = `${e.to}\u0000${e.toInputIndex}`;
    lastPerInput.delete(key);
    lastPerInput.set(key, { from: e.from, to: e.to, index: e.toInputIndex });
  }
  const connections = [...lastPerInput.values()];

  const absentSteps: ProposalSnapshot["absentSteps"] = [];
  for (const e of plan.edges) {
    if (!newById.has(e.from) && !newById.has(e.to)) continue;
    for (const id of [e.from, e.to]) {
      if (newById.has(id) || ctx.nodes[id] || absentSteps.some((s) => s.id === id)) continue;
      absentSteps.push({ id, name: nameOfExisting(id) });
    }
  }

  const auto = pickAIAutoConnectSource(ctx.nodes, ctx.pageId, new Set(), ctx.selectedNodeId);
  let autoNeeded = false;
  let autoSource: ProposalSnapshot["autoSource"] = null;

  const items: ProposalItem[] = [];
  for (const node of newNodes) {
    const inputs = connections.filter((c) => c.to === node.id).map((c) => ({ from: c.from, index: c.index }));
    for (const input of inputs) if (!newById.has(input.from)) rememberStep(input.from);

    if (node.type !== "from") {
      let addAuto: number | undefined;
      if (node.type === "join") {
        const missing = [0, 1].find((i) => !inputs.some((input) => input.index === i));
        if (missing !== undefined) {
          autoNeeded = true;
          if (auto && !inputs.some((input) => input.from === auto.id)) addAuto = missing;
        }
      } else if (inputs.length === 0) {
        autoNeeded = true;
        if (auto) addAuto = 0;
      }
      if (auto && addAuto !== undefined) {
        inputs.push({ from: auto.id, index: addAuto });
        autoSource = { id: auto.id, name: nameOfExisting(auto.id) };
      }
    }
    inputs.sort((a, b) => a.index - b.index);

    const config = configOf(node);
    const kind = getNodeKindLabel(node.type, node.config);
    const sources = formatList(
      inputs.map((input) => {
        const source = newById.get(input.from);
        return source
          ? t("ai.panel.proposal.sourceNew", { name: nameOfNew(source) })
          : t("ai.panel.proposal.sourceExisting", { name: nameOfExisting(input.from) });
      }),
    );
    const table = node.type === "from" ? nonEmpty(config.tableName) : undefined;
    const title = node.type === "chart" ? nonEmpty(config.title)?.trim() : undefined;
    let text: string;
    if (table) text = t("ai.panel.proposal.items.addSource", { kind, table });
    else if (title && inputs.length === 0) text = t("ai.panel.proposal.items.addChartTitled", { kind, title });
    else if (title) text = t("ai.panel.proposal.items.addChartTitledConnected", { kind, title, sources });
    else if (inputs.length === 0) text = t("ai.panel.proposal.items.addStep", { kind });
    else text = t("ai.panel.proposal.items.addStepConnected", { kind, sources });

    const item: ProposalItem = { key: node.id, text };
    const code = codeOf(node);
    if (code !== undefined) item.code = { label: t("ai.panel.proposal.codeLabel", { step: nameOfNew(node) }), text: code };
    if (node.type === "javascript") item.runsInBrowser = true;
    items.push(item);
  }

  // Code boxes that would share a name are numbered.
  const labelCounts = new Map<string, number>();
  for (const item of items) if (item.code) labelCounts.set(item.code.label, (labelCounts.get(item.code.label) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const [i, item] of items.entries()) {
    if (!item.code) continue;
    const total = labelCounts.get(item.code.label) ?? 1;
    if (total < 2) continue;
    const n = (seen.get(item.code.label) ?? 0) + 1;
    seen.set(item.code.label, n);
    const node = newById.get(item.key)!;
    items[i] = { ...item, code: { ...item.code, label: t("ai.panel.proposal.codeLabelNumbered", { step: nameOfNew(node), n, total }) } };
  }

  // New steps connected to existing ones.
  const existingInputs: ProposalSnapshot["existingInputs"] = [];
  for (const c of connections) {
    if (!newById.has(c.from) || newById.has(c.to)) continue;
    rememberStep(c.to);
    const prev = occupant(ctx.edges, c.to, c.index);
    const from = nameOfNew(newById.get(c.from)!);
    const to = nameOfExisting(c.to);
    existingInputs.push({ to: c.to, toName: to, index: c.index, from: prev });
    items.push({
      key: `edge:${c.from}:${c.to}:${c.index}`,
      text:
        prev === null || prev === c.from
          ? t("ai.panel.proposal.items.connectExisting", { from, to })
          : t("ai.panel.proposal.items.connectExistingInstead", { from, to, previous: nameOfExisting(prev) }),
    });
  }

  // Code changes of existing code charts.
  const replacedCharts: ProposalSnapshot["replacedCharts"] = [];
  for (const node of replacements) {
    const id = node.replaces!;
    const target = ctx.nodes[id] ?? ctx.sentNodes[id];
    const chart = nameOfExisting(id);
    const currentTitle = target ? nonEmpty(configOf(target).title)?.trim() : undefined;
    const title = nonEmpty(configOf(node).title)?.trim();
    const item: ProposalItem = {
      key: node.id,
      text:
        title && title !== currentTitle
          ? t("ai.panel.proposal.items.changeChartCodeAndTitle", { chart, title })
          : t("ai.panel.proposal.items.changeChartCode", { chart }),
    };
    const code = nonEmpty(configOf(node).customCode);
    if (code !== undefined) item.code = { label: t("ai.panel.proposal.codeLabelReplace", { chart }), text: code };
    items.push(item);
    if (!replacedCharts.some((r) => r.id === id)) {
      const current = ctx.nodes[id];
      replacedCharts.push({
        id,
        name: chart,
        code: current && typeof configOf(current).customCode === "string" ? (configOf(current).customCode as string) : "",
        inputId: firstInput(ctx.edges, id),
      });
    }
  }

  const tables = newNodes
    .filter((n) => n.type === "from")
    .map((n) => nonEmpty(configOf(n).tableName))
    .filter((name): name is string => name !== undefined);

  return {
    items,
    snapshot: {
      pageId: ctx.pageId,
      pageName: ctx.pageName,
      existingSteps,
      absentSteps,
      existingInputs,
      replacedCharts,
      tables,
      autoNeeded,
      autoSource,
    },
  };
}

/** Whether the proposal can be applied now exactly as the card described it. The first failing check decides. */
export function checkProposal(proposal: { snapshot: ProposalSnapshot }, now: ProposalCheckContext): ProposalCheck {
  const s = proposal.snapshot;
  const stop = (reason: string): ProposalCheck => ({ ok: false, final: true, reason });
  const fix = (hint: string): ProposalCheck => ({ ok: false, final: false, hint });
  const onPage = (id: string) => {
    const node = now.nodes[id];
    return node && node.pageId === s.pageId ? node : undefined;
  };

  if (!now.pages.some((p) => p.id === s.pageId)) return stop(t("ai.panel.proposal.reasons.pageGone", { page: s.pageName }));
  for (const named of [...s.existingSteps, ...(s.autoSource ? [s.autoSource] : [])]) {
    if (!onPage(named.id)) return stop(t("ai.panel.proposal.reasons.stepGone", { step: named.name }));
  }
  for (const absent of s.absentSteps) {
    if (now.nodes[absent.id]) return stop(t("ai.panel.proposal.reasons.stepBack", { step: absent.name }));
  }
  for (const chart of s.replacedCharts) {
    const node = onPage(chart.id);
    if (!node) return stop(t("ai.panel.proposal.reasons.chartGone", { chart: chart.name }));
    if (!isCodeChartNode(node)) return stop(t("ai.panel.proposal.reasons.chartNotCode", { chart: chart.name }));
    const code = configOf(node).customCode;
    if ((typeof code === "string" ? code : "") !== chart.code || firstInput(now.edges, chart.id) !== chart.inputId) {
      return stop(t("ai.panel.proposal.reasons.chartEdited", { chart: chart.name }));
    }
  }
  const tableNames = new Set(now.tables.map((table) => table.name));
  for (const table of s.tables) {
    if (!tableNames.has(table)) return stop(t("ai.panel.proposal.reasons.tableGone", { table }));
  }
  for (const input of s.existingInputs) {
    if (occupant(now.edges, input.to, input.index) !== input.from) {
      return stop(t("ai.panel.proposal.reasons.inputChanged", { step: input.toName }));
    }
  }

  if (now.pageId !== s.pageId) return fix(t("ai.panel.proposal.hints.pageChanged", { page: s.pageName }));

  if (s.autoNeeded) {
    const actual = pickAIAutoConnectSource(now.nodes, now.pageId, new Set(), now.selectedNodeId);
    const expected = s.autoSource;
    if ((actual?.id ?? null) !== (expected?.id ?? null)) {
      if (expected) {
        const stillCandidate = pickAIAutoConnectSource(now.nodes, now.pageId, new Set(), expected.id)?.id === expected.id;
        if (!stillCandidate) return stop(t("ai.panel.proposal.reasons.sourceUnavailable", { step: expected.name }));
        return fix(
          actual
            ? t("ai.panel.proposal.hints.selectSource", { step: expected.name, now: nameOfStep(actual) })
            : t("ai.panel.proposal.hints.selectSourceNone", { step: expected.name }),
        );
      }
      if (actual) return stop(t("ai.panel.proposal.reasons.sourceAppeared", { step: nameOfStep(actual) }));
    }
  }

  return { ok: true };
}

/** What the model reads in the history for a proposal that was not applied. */
export function proposalHistoryText(
  outcome: Exclude<ProposalOutcome, "allowed">,
  items: readonly ProposalItem[],
  detail?: string,
): string {
  const changes = items.map((item) => item.text).join(" ");
  switch (outcome) {
    case "rejected":
      return t("ai.panel.proposal.history.rejected", { changes });
    case "outdated":
      return t("ai.panel.proposal.history.outdated", { changes, reason: detail ?? "" });
    case "failed":
      return t("ai.panel.proposal.history.failed", { changes, detail: detail ?? "" });
    default:
      return t("ai.panel.proposal.history.dismissed", { changes });
  }
}

/** True when the normalizer dropped part of what the model described, so its reply would claim too much. */
export function overclaims(warnings: readonly string[]): boolean {
  const dropped = [
    t("ai.plan.unsupportedStep"),
    t("ai.plan.replaceNotFound"),
    t("ai.plan.replaceNeedsNewChart"),
    t("ai.plan.replaceNoCode"),
    t("ai.plan.edgeMissingSteps"),
  ];
  return warnings.some((warning) => dropped.includes(warning));
}

/** A first line that is true of the applied plan, from texts that already exist. */
export function factualSummary(plan: AIGraphPlan): string {
  const created = plan.nodes.filter((n) => !n.replaces).length;
  return created > 0 ? tp("ai.plan.summaryCreated", created) : t("ai.plan.summaryReplaced");
}
