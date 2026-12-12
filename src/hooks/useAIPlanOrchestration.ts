"use client";

import { useCallback, useEffect, useRef } from "react";
import { t } from "@/i18n";
import { humanizeError } from "@/lib/errorMessages";
import { dagStoreApi } from "@/stores/dagStore";
import type { CanvasFrame } from "@/types/canvas";
import { DataTable } from "@/types/data";
import { ChartConfig, GroupConfig, NodeType } from "@/types/nodes";
import { AIGraphNode, AIGraphPlan } from "@/lib/aiGraph";
import { AI_EMPTY_PAGE_POSITION, buildAIPlanLayout } from "@/lib/aiPlanLayout";
import { collectPlacementPage } from "@/lib/canvasPlacement";
import { inferChartConfigDefaults } from "@/lib/aiChartDefaults";
import { getNodeKindLabel, isCodeChartNode } from "@/lib/nodeKinds";
import { maskEngineMessage } from "@/lib/aiCodeChartContext";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";
import { describeCodeChartError } from "@/components/nodes/chart/CodeChartView";
import type { CodeChartError } from "@/components/nodes/chart/sandbox/CodeChartSurface";
import {
  requestCodeChartRerun,
  waitForCodeChartVerdict,
  type CodeChartVerdict,
} from "@/components/nodes/chart/sandbox/codeChartReports";
import {
  chooseGroupByColumn,
  describeAINode,
  getAvailableColumnsForNode,
  pickAIAutoConnectSource,
} from "@/lib/canvasAIHelpers";

/** Longest engine message quoted in a drawing note. */
const DRAW_MESSAGE_MAX_CHARS = 300;

/** The saved code of a code chart plan node, when it brings any. */
function planChartCode(node: AIGraphNode): string | undefined {
  if (!isCodeChartNode(node)) return undefined;
  const code = (node.config as ChartConfig).customCode;
  return typeof code === "string" && code.trim() ? code : undefined;
}

/** Error kinds the frame itself causes: rewriting the code does not fix them. */
const FRAME_ERROR_KINDS: ReadonlySet<CodeChartError["kind"]> = new Set(["environment", "data"]);

/** At most `max` UTF-16 units, without leaving half of a surrogate pair at the end. */
function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  const end = text.charCodeAt(max - 1);
  return text.slice(0, end >= 0xd800 && end <= 0xdbff ? max - 1 : max);
}

/** True when the verdict is an error that the code can fix. */
function isCodeFailure(verdict: CodeChartVerdict): boolean {
  return verdict.status === "error" && !FRAME_ERROR_KINDS.has(verdict.report.kind ?? "runtime");
}

/** The note for the verdict of drawing `code` in a code chart. */
function describeDrawVerdict(verdict: CodeChartVerdict, code: string): string {
  if (verdict.status === "timeout") return t("ai.plan.codeChartPending");
  if (verdict.status === "not-shown") return t("ai.plan.codeChartNotShown");
  if (verdict.status === "drawn") return t("ai.plan.codeChartDrawn");
  const { report } = verdict;
  const kind = report.kind ?? "runtime";
  const failure = describeCodeChartError({ kind, message: report.message ?? "", line: report.line, name: report.name });
  const parts = [failure.title];
  // Engine messages may quote values of the rows: only what the code itself names survives.
  if (failure.message) parts.push(`«${cutText(maskEngineMessage(failure.message, code), DRAW_MESSAGE_MAX_CHARS)}»`);
  if (failure.line !== undefined) parts.push(t("charts.errors.codeLine", { line: failure.line }));
  const detail = parts.join(" ");
  return FRAME_ERROR_KINDS.has(kind) ? t("ai.plan.codeChartFrameFailed", { detail }) : t("ai.plan.codeChartFailed", { detail });
}

/** True when the step's input has nothing to draw from after the run. */
function inputHasNoData(input: { status: string; result?: unknown } | undefined): boolean {
  return input !== undefined && (input.status !== "success" || !input.result);
}

/** Default for `frames` until every caller passes them: one constant, so the effect below does not rerun. */
const EMPTY_FRAMES: CanvasFrame[] = [];

interface Params {
  addNode: (type: NodeType, config: object, pageId: string) => string;
  currentPageId: string;
  nodePositions: Record<string, { x: number; y: number }>;
  nodeSizes: Record<string, { width: number; height: number }>;
  /** Frames of every page; the layout keeps those of the current page. */
  frames?: CanvasFrame[];
  selectedNodeId: string | null;
  tables: DataTable[];
  setNodePositions: React.Dispatch<React.SetStateAction<Record<string, { x: number; y: number }>>>;
  setSelectedNode: (id: string | null) => void;
  /** Brings the step it selects into view (the canvas pans only when it is outside the visible area). */
  onRevealNode?: (nodeId: string) => void;
}

export function useAIPlanOrchestration({
  addNode,
  currentPageId,
  nodePositions,
  nodeSizes,
  frames = EMPTY_FRAMES,
  selectedNodeId,
  tables,
  setNodePositions,
  setSelectedNode,
  onRevealNode,
}: Params) {
  // The panel awaits the server and then calls the callback of the render in which «Enviar» was pressed: the
  // layout reads the positions, sizes and frames of the latest render instead, so a step added or moved meanwhile counts.
  const latestLayout = useRef({ nodePositions, nodeSizes, frames });
  useEffect(() => {
    latestLayout.current = { nodePositions, nodeSizes, frames };
  }, [nodePositions, nodeSizes, frames]);

  return useCallback(
    async (plan: AIGraphPlan): Promise<string[]> => {
      const issues: string[] = [];

      if (plan.nodes.length === 0) return issues;
      // Replacement nodes change the code of an existing step; everything else is about the new steps.
      const newNodes = plan.nodes.filter((n) => !n.replaces);
      const replacements = plan.nodes.filter((n) => n.replaces);
      if (newNodes.length > 1 && plan.edges.length === 0) {
        issues.push(t("ai.plan.disconnectedSteps"));
      }

      const existingNodesOnPage = Object.fromEntries(
        Object.entries(dagStoreApi.getState().nodes).filter(([, n]) => n.pageId === currentPageId),
      );
      // Measured now, when the plan is applied. The predicted source is the one connected below (same function,
      // same arguments; created steps cannot be candidates yet), so the layout knows that connection.
      const { nodePositions: positionsNow, nodeSizes: sizesNow, frames: framesNow } = latestLayout.current;
      const page = collectPlacementPage({
        nodes: existingNodesOnPage,
        pageId: currentPageId,
        nodePositions: positionsNow,
        nodeSizes: sizesNow,
        frames: framesNow,
        emptyPagePosition: AI_EMPTY_PAGE_POSITION,
      });
      const predictedAutoSource = pickAIAutoConnectSource(dagStoreApi.getState().nodes, currentPageId, new Set(), selectedNodeId);
      const plannedPositions = buildAIPlanLayout({ ...plan, nodes: newNodes }, { page, autoSourceId: predictedAutoSource?.id ?? null });

      const nodeIdMap: Record<string, string> = {};
      const planNodeById = new Map(newNodes.map((n) => [n.id, n]));
      const createdPositions: Record<string, { x: number; y: number }> = {};
      const createdNodeIds = new Set<string>();

      for (const plannedNode of newNodes) {
        const realId = addNode(plannedNode.type, plannedNode.config, currentPageId);
        nodeIdMap[plannedNode.id] = realId;
        createdNodeIds.add(realId);
        createdPositions[realId] = plannedPositions[plannedNode.id];
      }

      setNodePositions((prev) => ({ ...prev, ...createdPositions }));

      const connectedInputsByNode = new Map<string, Set<number>>();
      const registerInput = (nodeId: string, index: number) => {
        connectedInputsByNode.set(nodeId, new Set([...(connectedInputsByNode.get(nodeId) ?? []), index]));
      };

      for (const edge of plan.edges) {
        const currentNodes = dagStoreApi.getState().nodes;
        const fromId = nodeIdMap[edge.from] ?? (currentNodes[edge.from] ? edge.from : undefined);
        const toId = nodeIdMap[edge.to] ?? (currentNodes[edge.to] ? edge.to : undefined);
        if (!fromId || !toId) continue;
        if (!createdNodeIds.has(fromId) && !createdNodeIds.has(toId)) continue;
        const edgeId = dagStoreApi.getState().addEdge(fromId, toId, edge.toInputIndex);
        if (!edgeId) { issues.push(t("ai.plan.cannotConnect", { from: edge.from, to: edge.to })); continue; }
        registerInput(toId, edge.toInputIndex);
      }

      const autoSource = pickAIAutoConnectSource(dagStoreApi.getState().nodes, currentPageId, createdNodeIds, selectedNodeId);

      for (const plannedNode of newNodes) {
        const realId = nodeIdMap[plannedNode.id];
        if (!realId || plannedNode.type === "from") continue;

        const connectedInputs = connectedInputsByNode.get(realId) ?? new Set<number>();

        if (plannedNode.type === "join") {
          const missingIndex = [0, 1].find((i) => !connectedInputs.has(i));
          if (missingIndex === undefined || !autoSource) continue;
          const upstream = dagStoreApi.getState().getUpstreamNodeIds(realId);
          if (upstream.includes(autoSource.id)) continue;
          const edgeId = dagStoreApi.getState().addEdge(autoSource.id, realId, missingIndex);
          if (!edgeId) continue;
          registerInput(realId, missingIndex);
          issues.push(t("ai.plan.autoConnected", { source: describeAINode(autoSource), step: getNodeKindLabel(plannedNode.type, plannedNode.config) }));
          continue;
        }

        if (connectedInputs.size > 0 || !autoSource) continue;
        const edgeId = dagStoreApi.getState().addEdge(autoSource.id, realId, 0);
        if (!edgeId) continue;
        registerInput(realId, 0);
        issues.push(t("ai.plan.autoConnected", { source: describeAINode(autoSource), step: getNodeKindLabel(plannedNode.type, plannedNode.config) }));
      }

      const unresolvedRoots = newNodes.filter((pn) => {
        if (pn.type === "from") return false;
        const realId = nodeIdMap[pn.id];
        if (!realId) return false;
        const ci = connectedInputsByNode.get(realId) ?? new Set<number>();
        return pn.type === "join" ? ci.size < 2 : ci.size === 0;
      });
      // Without steps on the page before the plan there is no existing step to name.
      if (unresolvedRoots.length > 0 && !autoSource && Object.keys(existingNodesOnPage).length > 0) {
        issues.push(t("ai.plan.unclearSource"));
      }

      for (const plannedNode of newNodes) {
        const realId = nodeIdMap[plannedNode.id];
        const created = realId ? dagStoreApi.getState().nodes[realId] : undefined;
        if (!realId || !created || created.type !== "group") continue;

        const upstreamIds = dagStoreApi.getState().getUpstreamNodeIds(realId);
        const upstreamNode = upstreamIds[0] ? dagStoreApi.getState().nodes[upstreamIds[0]] : undefined;
        const availableCols = getAvailableColumnsForNode(upstreamNode, tables);
        const currentConfig = created.config as GroupConfig;
        const downstreamChart = plan.edges
          .filter((e) => e.from === plannedNode.id)
          .map((e) => planNodeById.get(e.to))
          .find((n): n is NonNullable<typeof n> => Boolean(n?.type === "chart"));
        const chartConfig = downstreamChart?.config as ChartConfig | undefined;

        let nextGroupByCols = currentConfig.groupByColumns ?? [];
        if (nextGroupByCols.length === 0 && availableCols.length > 0) {
          const preferred =
            chartConfig?.xColumn && availableCols.some((c) => c.name === chartConfig.xColumn)
              ? chartConfig.xColumn
              : chooseGroupByColumn(availableCols);
          if (preferred) nextGroupByCols = [preferred];
        }

        if (nextGroupByCols.join("|") !== (currentConfig.groupByColumns ?? []).join("|")) {
          dagStoreApi.getState().updateNodeConfig(realId, { groupByColumns: nextGroupByCols } as Partial<GroupConfig>);
          issues.push(t("ai.plan.groupCompleted"));
        }
      }

      for (const plannedNode of replacements) {
        const targetId = plannedNode.replaces!;
        const target = dagStoreApi.getState().nodes[targetId];
        const code = planChartCode(plannedNode);
        if (!target || !isCodeChartNode(target) || target.pageId !== currentPageId || code === undefined) {
          issues.push(t("ai.plan.replaceSkipped"));
          continue;
        }
        const title = (plannedNode.config as ChartConfig).title;
        dagStoreApi.getState().updateNodeConfig(targetId, { customCode: code, customEnabled: true, ...(title ? { title } : {}) } as Partial<ChartConfig>);
        requestCodeChartRerun(targetId);
        issues.push(t("ai.plan.codeChartReplaced", { undo: formatCombo(["Mod", "Z"], isMacPlatform()) }));
        nodeIdMap[plannedNode.id] = targetId;
      }

      await dagStoreApi.getState().executeAll();

      const select = (id: string) => {
        setSelectedNode(id);
        onRevealNode?.(id);
      };
      const exists = (id: string) => Boolean(dagStoreApi.getState().nodes[id]);
      const preferredFocusId = plan.focusNodeId ? nodeIdMap[plan.focusNodeId] : undefined;
      const fallbackFocusId = nodeIdMap[plan.nodes[plan.nodes.length - 1]?.id];
      const focusId = preferredFocusId ?? fallbackFocusId ?? null;
      // The focus is shown before the drawings are awaited. A plan whose only replacement was skipped keeps the
      // current selection.
      if (focusId && exists(focusId)) select(focusId);

      for (const plannedNode of newNodes) {
        const realId = nodeIdMap[plannedNode.id];
        const created = realId ? dagStoreApi.getState().nodes[realId] : undefined;
        if (!realId || !created || created.type !== "chart" || isCodeChartNode(created)) continue;

        const upstreamIds = dagStoreApi.getState().getUpstreamNodeIds(realId);
        const upstreamNode = upstreamIds[0] ? dagStoreApi.getState().nodes[upstreamIds[0]] : undefined;
        const availableCols = getAvailableColumnsForNode(upstreamNode, tables);
        const configPatch = inferChartConfigDefaults(created.config as ChartConfig, availableCols, { offerOptionalLabel: true });
        if (Object.keys(configPatch).length === 0) continue;
        dagStoreApi.getState().updateNodeConfig(realId, configPatch);
        issues.push(t("ai.plan.chartCompleted"));
      }

      const finalNodes = dagStoreApi.getState().nodes;
      const failedNodes = plan.nodes
        .map((pn) => {
          const n = finalNodes[nodeIdMap[pn.id]];
          if (!n || n.status !== "error") return null;
          return `${getNodeKindLabel(pn.type, pn.config)}: ${n.error ? humanizeError(n.error, { nodeType: pn.type }).title : t("ai.plan.unknownError")}`;
        })
        .filter((e): e is string => e !== null);

      if (failedNodes.length > 0) {
        issues.push(t("ai.plan.stepsNeedReview", { details: failedNodes.join(" | ") }));
      }

      // One note per code chart that got code, in plan order; every verdict shares the same time limit.
      type DrawingOutcome = { note: string; nodeId: string; codeFailure: boolean } | null;
      const drawingOutcomes = plan.nodes.map((planNode): DrawingOutcome | Promise<DrawingOutcome> => {
        const realId = nodeIdMap[planNode.id];
        const code = planChartCode(planNode);
        if (!realId || code === undefined) return null;
        const inputOf = () => {
          const inputId = dagStoreApi.getState().getUpstreamNodeIds(realId)[0];
          return inputId ? dagStoreApi.getState().nodes[inputId] : undefined;
        };
        const input = inputOf();
        if (input && inputHasNoData(input)) {
          return { note: t("ai.plan.codeChartNoData", { step: getNodeKindLabel(input.type, input.config) }), nodeId: realId, codeFailure: false };
        }
        const inputBusy = () => inputOf()?.status === "running";
        return waitForCodeChartVerdict(realId, { code, inputBusy }).then((verdict) =>
          // A step deleted meanwhile gets no note.
          exists(realId) ? { note: describeDrawVerdict(verdict, code), nodeId: realId, codeFailure: isCodeFailure(verdict) } : null,
        );
      });
      const outcomes = await Promise.all(drawingOutcomes);
      for (const outcome of outcomes) {
        if (outcome) issues.push(outcome.note);
      }

      // A chart whose code failed takes the focus, so the person sees it and the next message carries its code.
      const failedChartId = outcomes.find((outcome) => outcome?.codeFailure && exists(outcome.nodeId))?.nodeId;
      if (failedChartId && failedChartId !== focusId) select(failedChartId);

      return issues;
    },
    [addNode, currentPageId, onRevealNode, selectedNodeId, setNodePositions, setSelectedNode, tables],
  );
}
