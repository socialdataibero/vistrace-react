import { useCallback, useMemo, useRef, useState } from "react";
import { CanvasFrame } from "@/types/canvas";
import { DAGNode } from "@/engine/types";
import {
  CanvasPoint,
  NodePosition,
  NodeSize,
  SelectionRect,
} from "@/lib/canvasInteractionTypes";
import {
  buildNodeSelectionRect,
  getSelectionBoundsFromRects,
  resolveSelectionScope,
} from "@/lib/canvasSelection";

function areNodeSelectionsEqual(left: string[], right: string[]) {
  return left.length === right.length && left.every((nodeId, index) => nodeId === right[index]);
}

interface UseCanvasSelectionParams {
  selectedNodeId: string | null;
  setSelectedNode: (nodeId: string | null) => void;
  visibleNodes: Record<string, DAGNode>;
  visibleFrames: CanvasFrame[];
  nodePositions: Record<string, NodePosition>;
  nodeSizes: Record<string, NodeSize>;
  getNodeWidth: (type: string) => number;
  getNodeHeight: (type: string) => number;
}

export function useCanvasSelection({
  selectedNodeId,
  setSelectedNode,
  visibleNodes,
  visibleFrames,
  nodePositions,
  nodeSizes,
  getNodeWidth,
  getNodeHeight,
}: UseCanvasSelectionParams) {
  const [rawSelectedNodeIds, setRawSelectedNodeIds] = useState<string[]>([]);
  const [rawSelectedFrameId, setRawSelectedFrameId] = useState<string | null>(null);
  const [marqueeStart, setMarqueeStart] = useState<CanvasPoint | null>(null);
  const [marqueeCurrent, setMarqueeCurrent] = useState<CanvasPoint | null>(null);
  const marqueeBaseSelectionRef = useRef<string[]>([]);

  const selectedFrameId = useMemo(
    () =>
      rawSelectedFrameId && visibleFrames.some((frame) => frame.id === rawSelectedFrameId)
        ? rawSelectedFrameId
        : null,
    [rawSelectedFrameId, visibleFrames]
  );

  const selectedNodeIds = useMemo(() => {
    const visibleSelection = rawSelectedNodeIds.filter((nodeId) => Boolean(visibleNodes[nodeId]));
    if (visibleSelection.length > 1) {
      return visibleSelection;
    }

    return selectedNodeId && visibleNodes[selectedNodeId] ? [selectedNodeId] : [];
  }, [rawSelectedNodeIds, selectedNodeId, visibleNodes]);

  const setSelectedFrameId = useCallback((frameId: string | null) => {
    setRawSelectedFrameId(frameId);
  }, []);

  const setNodeSelection = useCallback((nodeIds: string[]) => {
    const deduped = Array.from(new Set(nodeIds)).filter((nodeId) => Boolean(visibleNodes[nodeId]));
    setRawSelectedNodeIds((current) => (
      areNodeSelectionsEqual(current, deduped) ? current : deduped
    ));
    setRawSelectedFrameId(null);
    setSelectedNode(deduped[deduped.length - 1] ?? null);
  }, [setSelectedNode, visibleNodes]);

  const clearNodeSelection = useCallback(() => {
    setRawSelectedNodeIds([]);
    setRawSelectedFrameId(null);
    setSelectedNode(null);
  }, [setSelectedNode]);

  const getNodeRect = useCallback((nodeId: string): SelectionRect | null => {
    const node = visibleNodes[nodeId];
    const position = nodePositions[nodeId];
    return buildNodeSelectionRect(
      node,
      position,
      nodeSizes[nodeId],
      node ? getNodeWidth(node.type) : 0,
      node ? getNodeHeight(node.type) : 0
    );
  }, [getNodeHeight, getNodeWidth, nodePositions, nodeSizes, visibleNodes]);

  const getSelectionScope = useCallback((nodeId?: string) => {
    return resolveSelectionScope(selectedNodeIds, selectedNodeId, visibleNodes, nodeId);
  }, [selectedNodeId, selectedNodeIds, visibleNodes]);

  const getSelectionBounds = useCallback((nodeIds: string[]) => {
    const rects = nodeIds
      .map((nodeId) => getNodeRect(nodeId))
      .filter((rect): rect is SelectionRect => Boolean(rect));

    return getSelectionBoundsFromRects(rects);
  }, [getNodeRect]);

  return {
    selectedNodeIds,
    selectedFrameId,
    setSelectedFrameId,
    marqueeStart,
    setMarqueeStart,
    marqueeCurrent,
    setMarqueeCurrent,
    marqueeBaseSelectionRef,
    setNodeSelection,
    clearNodeSelection,
    getNodeRect,
    getSelectionScope,
    getSelectionBounds,
  };
}

const STEP_ROOT_SELECTOR = "[data-node-id]";

function stepIdOf(element: Element | null | undefined, canvas: HTMLElement | null): string | null {
  const step = element?.closest(STEP_ROOT_SELECTOR);
  if (!step || !canvas?.contains(step)) return null;
  return step.getAttribute("data-node-id");
}

/**
 * Id of the step that "owns" keyboard focus: the step that contains `document.activeElement`, or, when
 * focus is inside a menu, the step that menu was opened from (a step's own menu is portaled and marks
 * its owner with `data-owner-node-id`; a canvas menu remembers what had focus when it opened).
 */
export function getStepOwningFocus(
  canvas: HTMLElement | null,
  menuReturnTarget: HTMLElement | null
): string | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  if (!(active instanceof Element) || active === document.body) return null;
  const owner = active.closest("[data-owner-node-id]");
  if (owner) return owner.getAttribute("data-owner-node-id");
  if (active.closest("[role='menu']")) return stepIdOf(menuReturnTarget, canvas);
  return stepIdOf(active, canvas);
}

/**
 * Called right after `removedIds` were deleted (before React removes them from the DOM): moves focus to
 * the nearest remaining step root in DOM order (the next one, else the previous one), or to `#lienzo`
 * when no step remains. Returns the id of the step that received focus, if any.
 */
export function focusNearestStepAfterRemoval(
  canvas: HTMLElement | null,
  removedIds: string[],
  ownerId: string
): string | null {
  const removed = new Set(removedIds);
  const roots = canvas ? Array.from(canvas.querySelectorAll<HTMLElement>(STEP_ROOT_SELECTOR)) : [];
  const ownerIndex = roots.findIndex((root) => root.getAttribute("data-node-id") === ownerId);
  const remaining = (root: HTMLElement) => !removed.has(root.getAttribute("data-node-id") ?? "");
  const next =
    roots.slice(ownerIndex + 1).find(remaining) ??
    roots.slice(0, Math.max(0, ownerIndex)).reverse().find(remaining) ??
    null;
  if (next) {
    next.focus({ preventScroll: true });
    return next.getAttribute("data-node-id");
  }
  document.getElementById("lienzo")?.focus({ preventScroll: true });
  return null;
}
