import { DAGNode } from "@/engine/types";
import { getCanvasNodeRect, getCanvasNodeWidth, getLiveCanvasNodeRect } from "@/lib/canvasLayout";
import { CanvasFrame } from "@/types/canvas";
import { NodeConfig, NodeType } from "@/types/nodes";

export type CanvasRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type NodePosition = { x: number; y: number };
type NodeSize = { width: number; height: number };

interface PlacementBaseParams {
  visibleNodes: Record<string, DAGNode>;
  nodePositions: Record<string, NodePosition>;
  nodeSizes: Record<string, NodeSize>;
  getNodeWidth: (type: string) => number;
  getNodeHeight: (type: string) => number;
}

interface PlacementParams extends PlacementBaseParams {
  preferredPosition: NodePosition;
}

interface FindAvailableNodePositionParams extends PlacementParams {
  type: NodeType;
  attempts?: number;
  stepX?: number;
  stepY?: number;
  collisionPadding?: number;
}

interface AddNodeWithCollisionAvoidanceParams extends PlacementParams {
  type: NodeType;
  /** Passed through to `onAddNode` (merged over the default config of the type). */
  config?: Partial<NodeConfig>;
  onAddNode: (type: NodeType, position?: NodePosition, config?: Partial<NodeConfig>) => string;
  attempts?: number;
  stepY?: number;
  collisionPadding?: number;
}

interface BuildCenteredDownstreamNodePositionParams {
  sourcePosition: NodePosition;
  sourceSize: NodeSize;
  targetHeight: number;
  targetType?: NodeType;
  gapX?: number;
}

interface BuildPortAlignedDownstreamNodePositionParams {
  sourcePosition: NodePosition;
  sourceSize: NodeSize;
  targetHeight: number;
  gapX?: number;
}

interface BuildLaneDownstreamNodePositionParams {
  sourcePosition: NodePosition;
  sourceSize: NodeSize;
  gapX?: number;
}

interface BuildFirstNodeVerticalPositionParams {
  surfaceHeight: number;
  nodeHeight: number;
  x?: number;
}

interface FindRightmostAnchorNodeIdParams {
  visibleNodes: Record<string, DAGNode>;
  nodePositions: Record<string, NodePosition>;
  nodeSizes: Record<string, NodeSize>;
  getNodeWidth: (type: string) => number;
}

interface FindPreferredAnchorNodeIdParams extends FindRightmostAnchorNodeIdParams {
  selectedNodeId?: string | null;
}

export const DOWNSTREAM_COLLISION_PADDING = 28;
export const DOWNSTREAM_COLLISION_STEP_Y = 56;
export const DOWNSTREAM_NODE_GAP_X = 96;
export const FIRST_NODE_X = 360;
export const FIRST_NODE_VIEWPORT_Y_RATIO = 0.5;
const TOP_HEAVY_NODE_TYPES = new Set<NodeType>(["group", "join", "distinct", "controls"]);
const DEFAULT_TARGET_VISUAL_ANCHOR_RATIO = 0.5;
const TOP_HEAVY_TARGET_VISUAL_ANCHOR_RATIO = 0.33;
const DOWNSTREAM_TOP_OFFSET_MIN = -16;
const DOWNSTREAM_TOP_OFFSET_MAX = 48;

function getSymmetricStepMultiplier(attempt: number): number {
  if (attempt === 0) return 0;
  const magnitude = Math.ceil(attempt / 2);
  return attempt % 2 === 1 ? -magnitude : magnitude;
}

export function buildFirstNodeVerticalPosition({
  surfaceHeight,
  nodeHeight,
  x = FIRST_NODE_X,
}: BuildFirstNodeVerticalPositionParams): NodePosition {
  return {
    x,
    y: Math.round(surfaceHeight * FIRST_NODE_VIEWPORT_Y_RATIO - nodeHeight / 2),
  };
}

export function buildCenteredDownstreamNodePosition({
  sourcePosition,
  sourceSize,
  targetHeight,
  targetType,
  gapX = DOWNSTREAM_NODE_GAP_X,
}: BuildCenteredDownstreamNodePositionParams): NodePosition {
  const visualAnchorRatio = targetType && TOP_HEAVY_NODE_TYPES.has(targetType)
    ? TOP_HEAVY_TARGET_VISUAL_ANCHOR_RATIO
    : DEFAULT_TARGET_VISUAL_ANCHOR_RATIO;
  const idealY = Math.round(
    sourcePosition.y + sourceSize.height / 2 - targetHeight * visualAnchorRatio
  );
  const minY = sourcePosition.y + DOWNSTREAM_TOP_OFFSET_MIN;
  const maxY = sourcePosition.y + DOWNSTREAM_TOP_OFFSET_MAX;

  return {
    x: sourcePosition.x + sourceSize.width + gapX,
    y: Math.max(minY, Math.min(maxY, idealY)),
  };
}

export function buildPortAlignedDownstreamNodePosition({
  sourcePosition,
  sourceSize,
  targetHeight,
  gapX = DOWNSTREAM_NODE_GAP_X,
}: BuildPortAlignedDownstreamNodePositionParams): NodePosition {
  return {
    x: sourcePosition.x + sourceSize.width + gapX,
    y: Math.round(sourcePosition.y + sourceSize.height / 2 - targetHeight / 2),
  };
}

export function buildLaneDownstreamNodePosition({
  sourcePosition,
  sourceSize,
  gapX = DOWNSTREAM_NODE_GAP_X,
}: BuildLaneDownstreamNodePositionParams): NodePosition {
  return {
    x: sourcePosition.x + sourceSize.width + gapX,
    y: sourcePosition.y,
  };
}

export function findRightmostAnchorNodeId({
  visibleNodes,
  nodePositions,
  nodeSizes,
  getNodeWidth,
}: FindRightmostAnchorNodeIdParams): string | null {
  let bestNodeId: string | null = null;
  let bestRightEdge = Number.NEGATIVE_INFINITY;

  for (const [nodeId, node] of Object.entries(visibleNodes)) {
    const position = nodePositions[nodeId];
    if (!position) continue;

    const width = nodeSizes[nodeId]?.width ?? getNodeWidth(node.type);
    const rightEdge = position.x + width;

    if (rightEdge > bestRightEdge) {
      bestRightEdge = rightEdge;
      bestNodeId = nodeId;
    }
  }

  return bestNodeId;
}

export function findPreferredAnchorNodeId({
  selectedNodeId,
  visibleNodes,
  nodePositions,
  nodeSizes,
  getNodeWidth,
}: FindPreferredAnchorNodeIdParams): string | null {
  if (selectedNodeId && visibleNodes[selectedNodeId] && nodePositions[selectedNodeId]) {
    return selectedNodeId;
  }

  return findRightmostAnchorNodeId({
    visibleNodes,
    nodePositions,
    nodeSizes,
    getNodeWidth,
  });
}

export function rectanglesOverlap(
  a: CanvasRect,
  b: CanvasRect,
  padding = 0
): boolean {
  return !(
    a.x + a.width + padding <= b.x ||
    b.x + b.width + padding <= a.x ||
    a.y + a.height + padding <= b.y ||
    b.y + b.height + padding <= a.y
  );
}

function collectOccupiedNodeRects({
  visibleNodes,
  nodePositions,
  nodeSizes,
  getNodeWidth,
  getNodeHeight,
}: PlacementBaseParams): CanvasRect[] {
  return Object.entries(visibleNodes)
    .filter(([nodeId]) => Boolean(nodePositions[nodeId]))
    .map(([nodeId, node]) => ({
      x: nodePositions[nodeId].x,
      y: nodePositions[nodeId].y,
      width: nodeSizes[nodeId]?.width ?? getNodeWidth(node.type),
      height: nodeSizes[nodeId]?.height ?? getNodeHeight(node.type),
    }));
}

export function findAvailableNodePosition({
  type,
  preferredPosition,
  visibleNodes,
  nodePositions,
  nodeSizes,
  getNodeWidth,
  getNodeHeight,
  attempts = 24,
  stepX = 20,
  stepY = 20,
  collisionPadding = DOWNSTREAM_COLLISION_PADDING,
}: FindAvailableNodePositionParams): NodePosition {
  const nextWidth = getNodeWidth(type);
  const nextHeight = getNodeHeight(type);
  const occupiedNodes = collectOccupiedNodeRects({
    visibleNodes,
    nodePositions,
    nodeSizes,
    getNodeWidth,
    getNodeHeight,
  });

  let candidate = { ...preferredPosition };
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const candidateRect = {
      x: candidate.x,
      y: candidate.y,
      width: nextWidth,
      height: nextHeight,
    };
    const collision = occupiedNodes.some((rect) =>
      rectanglesOverlap(candidateRect, rect, collisionPadding)
    );

    if (!collision) {
      return candidate;
    }

    const stepMultiplier = getSymmetricStepMultiplier(attempt + 1);
    candidate = {
      x: preferredPosition.x + Math.abs(stepMultiplier) * stepX,
      y: preferredPosition.y + stepMultiplier * stepY,
    };
  }

  return candidate;
}

export function addNodeWithCollisionAvoidance({
  type,
  config,
  preferredPosition,
  visibleNodes,
  nodePositions,
  nodeSizes,
  getNodeWidth,
  getNodeHeight,
  onAddNode,
  attempts = 24,
  stepY = DOWNSTREAM_COLLISION_STEP_Y,
  collisionPadding = DOWNSTREAM_COLLISION_PADDING,
}: AddNodeWithCollisionAvoidanceParams): string {
  const nextWidth = getNodeWidth(type);
  const nextHeight = getNodeHeight(type);
  const occupiedNodes = collectOccupiedNodeRects({
    visibleNodes,
    nodePositions,
    nodeSizes,
    getNodeWidth,
    getNodeHeight,
  });

  let candidate = { ...preferredPosition };
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const candidateRect = {
      x: candidate.x,
      y: candidate.y,
      width: nextWidth,
      height: nextHeight,
    };
    const collision = occupiedNodes.some((rect) =>
      rectanglesOverlap(candidateRect, rect, collisionPadding)
    );

    if (!collision) {
      return onAddNode(type, candidate, config);
    }

    const stepMultiplier = getSymmetricStepMultiplier(attempt + 1);
    candidate = {
      x: preferredPosition.x,
      y: preferredPosition.y + stepMultiplier * stepY,
    };
  }

  return onAddNode(type, candidate, config);
}

// ---------------------------------------------------------------------------
// One placement rule for new steps (dev-local/colocacion-de-pasos/CONTRATO.md, section 1).
//
// A step with an input goes DOWNSTREAM_NODE_GAP_X to the right of its input(s), top edges aligned with
// input 0, and moves down its column until it is free. A step without an input starts a new flow
// NEW_FLOW_GAP_Y below everything on the page (steps and frames), at the page's left margin. A group of
// new steps is laid out inside by the same rule and placed as one block. Nothing that exists moves.
// ---------------------------------------------------------------------------

export type PlacementPoint = { x: number; y: number };
export type PlacementSize = { width: number; height: number };

/** Minimum free distance, on both axes, between a new step and any other step; frames use 0. */
export const PLACEMENT_CLEARANCE = 48;
/** Vertical gap between the lowest bottom edge (steps and frames) and a new flow or a block's strip. */
export const NEW_FLOW_GAP_Y = 160;

/**
 * Height a step of each type counts with when it was not resized by hand (it has no nodeSizes entry):
 * floor = max(catalogue height, height with data). Measured 2026-12-09 in the running app
 * (dev-local/verificacion-chrome/alturas.mjs): default size, 8 preview rows, zoom 100 %, styles of
 * 07ff166. Re-measure when a step's layout changes.
 */
export const PLACEMENT_HEIGHT_FLOOR: Readonly<Record<NodeType, number>> = {
  from: 436,
  sql: 547,
  join: 683,
  table: 377,
  group: 792,
  distinct: 655,
  controls: 476,
  chart: 420,
  javascript: 563,
};

/** One positioned step of the current page, as the caller measured it. */
export interface PlacementStep {
  id: string;
  x: number;
  y: number;
  /** nodeSizes[id].width when the step has a nodeSizes entry, else the catalogue width of its type. */
  width: number;
  /** nodeSizes[id].height when the step has a nodeSizes entry, else PLACEMENT_HEIGHT_FLOOR[its type]. */
  height: number;
  /** offsetWidth / offsetHeight of the step on screen, when it is mounted; absent otherwise. */
  measuredWidth?: number;
  measuredHeight?: number;
}

export interface PlacementPage {
  /** Every positioned step of the current page, none of the ones being created. */
  steps: PlacementStep[];
  /** Every frame of the current page. */
  frames: CanvasRect[];
  /** Where a flow starts when the page has no step and no frame. */
  emptyPagePosition: PlacementPoint;
}

export interface PlacementBlockStep {
  id: string;
  size: PlacementSize;
  inputs: ReadonlyArray<{ id: string; inputIndex: number }>;
}

type Obstacle = CanvasRect & { clearance: number };

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function isUsableRect(rect: CanvasRect): boolean {
  return (
    isFiniteNumber(rect.x) &&
    isFiniteNumber(rect.y) &&
    isFiniteNumber(rect.width) &&
    isFiniteNumber(rect.height)
  );
}

function effectiveRect(step: PlacementStep): CanvasRect {
  return {
    x: step.x,
    y: step.y,
    width: Math.max(step.width, isFiniteNumber(step.measuredWidth) ? step.measuredWidth : 0),
    height: Math.max(step.height, isFiniteNumber(step.measuredHeight) ? step.measuredHeight : 0),
  };
}

/** Effective rectangles of the usable steps of the page, by id (first occurrence wins). */
function usableStepRects(page: PlacementPage): Map<string, CanvasRect> {
  const rects = new Map<string, CanvasRect>();
  for (const step of page.steps) {
    if (!isUsableRect(step) || rects.has(step.id)) continue;
    rects.set(step.id, effectiveRect(step));
  }
  return rects;
}

function usableFrames(page: PlacementPage): CanvasRect[] {
  return page.frames.filter(isUsableRect);
}

function asObstacles(rects: Iterable<CanvasRect>, clearance: number): Obstacle[] {
  return Array.from(rects, (rect) => ({ x: rect.x, y: rect.y, width: rect.width, height: rect.height, clearance }));
}

/** Strict inequalities: exactly `clearance` apart is free. */
function isTaken(candidate: CanvasRect, obstacle: Obstacle): boolean {
  const c = obstacle.clearance;
  return (
    candidate.x < obstacle.x + obstacle.width + c &&
    obstacle.x < candidate.x + candidate.width + c &&
    candidate.y < obstacle.y + obstacle.height + c &&
    obstacle.y < candidate.y + candidate.height + c
  );
}

/**
 * Moves down one column to the first free place. Never up, never sideways. Each step strictly increases
 * y past at least one blocker, so it ends after at most obstacles.length + 1 iterations.
 */
function searchDown(x: number, y: number, size: PlacementSize, obstacles: readonly Obstacle[]): PlacementPoint {
  let currentY = y;
  for (;;) {
    const candidate = { x, y: currentY, width: size.width, height: size.height };
    let lowestBottom = Number.NEGATIVE_INFINITY;
    for (const obstacle of obstacles) {
      if (isTaken(candidate, obstacle)) {
        lowestBottom = Math.max(lowestBottom, obstacle.y + obstacle.height);
      }
    }
    if (lowestBottom === Number.NEGATIVE_INFINITY) return { x, y: currentY };
    currentY = Math.ceil(lowestBottom + PLACEMENT_CLEARANCE);
  }
}

function newFlowOrigin(page: PlacementPage, steps: Map<string, CanvasRect>, frames: CanvasRect[]): PlacementPoint {
  const stepRects = Array.from(steps.values());
  const all = [...stepRects, ...frames];
  if (all.length === 0) return page.emptyPagePosition;
  const x = stepRects.length === 0
    ? page.emptyPagePosition.x
    : Math.round(Math.min(...stepRects.map((rect) => rect.x)));
  const y = Math.ceil(Math.max(...all.map((rect) => rect.y + rect.height)) + NEW_FLOW_GAP_Y);
  return { x, y };
}

/** Where one new step goes (contract section 1.5). Pure. */
export function placeStep({
  page,
  size,
  inputIds = [],
  preferredPoint,
}: {
  page: PlacementPage;
  size: PlacementSize;
  inputIds?: readonly string[];
  preferredPoint?: PlacementPoint;
}): PlacementPoint {
  const steps = usableStepRects(page);
  const stepObstacles = asObstacles(steps.values(), PLACEMENT_CLEARANCE);
  const inputs = inputIds
    .map((id) => steps.get(id))
    .filter((rect): rect is CanvasRect => rect !== undefined);

  if (inputs.length > 0) {
    const x0 = Math.round(Math.max(...inputs.map((rect) => rect.x + rect.width)) + DOWNSTREAM_NODE_GAP_X);
    const y0 = Math.round(inputs[0].y);
    return searchDown(x0, y0, size, stepObstacles);
  }

  if (preferredPoint && isFiniteNumber(preferredPoint.x) && isFiniteNumber(preferredPoint.y)) {
    return searchDown(Math.round(preferredPoint.x), Math.round(preferredPoint.y), size, stepObstacles);
  }

  const frames = usableFrames(page);
  const origin = newFlowOrigin(page, steps, frames);
  return searchDown(origin.x, origin.y, size, [...stepObstacles, ...asObstacles(frames, 0)]);
}

/**
 * Kahn order over the edges between block steps. The ready queue is sorted by: steps with at least one
 * page input first, then by index. Steps left over (a cycle) are appended in index order.
 */
function blockOrder(
  steps: readonly PlacementBlockStep[],
  blockIds: Set<string>,
  hasPageInput: (step: PlacementBlockStep) => boolean
): number[] {
  const indexById = new Map(steps.map((step, index) => [step.id, index]));
  const inDegree = steps.map((step) => step.inputs.filter((input) => blockIds.has(input.id)).length);
  const children: number[][] = steps.map(() => []);
  steps.forEach((step, index) => {
    for (const input of step.inputs) {
      const parent = indexById.get(input.id);
      if (parent !== undefined) children[parent].push(index);
    }
  });

  const priority = (index: number) => (hasPageInput(steps[index]) ? 0 : 1);
  const ready = steps.map((_, index) => index).filter((index) => inDegree[index] === 0);
  const done = new Set<number>();
  const order: number[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => priority(a) - priority(b) || a - b);
    const next = ready.shift()!;
    order.push(next);
    done.add(next);
    for (const child of children[next]) {
      inDegree[child] -= 1;
      if (inDegree[child] === 0 && !done.has(child)) ready.push(child);
    }
  }
  steps.forEach((_, index) => {
    if (!done.has(index)) order.push(index);
  });
  return order;
}

function sortedInputs(step: PlacementBlockStep): Array<{ id: string; inputIndex: number }> {
  // Array.prototype.sort is stable.
  return [...step.inputs].sort((a, b) => a.inputIndex - b.inputIndex);
}

/** Where each step of a block goes (contract section 1.6), by block step id. Pure. */
export function placeBlock({
  page,
  steps,
}: {
  page: PlacementPage;
  steps: readonly PlacementBlockStep[];
}): Record<string, PlacementPoint> {
  if (steps.length === 0) return {};

  const blockIds = new Set(steps.map((step) => step.id));
  const pageSteps = usableStepRects(page);
  const pageInputIds = (step: PlacementBlockStep) =>
    sortedInputs(step)
      .filter((input) => !blockIds.has(input.id) && pageSteps.has(input.id))
      .map((input) => input.id);

  // 1. One step: the single-step rule.
  if (steps.length === 1) {
    const [only] = steps;
    const inputIds = sortedInputs(only)
      .map((input) => input.id)
      .filter((id) => id !== only.id);
    return { [only.id]: placeStep({ page, size: only.size, inputIds }) };
  }

  // 2. Order.
  const order = blockOrder(steps, blockIds, (step) => pageInputIds(step).length > 0);

  // 3. Inside layout and anchor, in one pass (local coordinates).
  const local = new Map<string, CanvasRect>();
  const placed: Obstacle[] = [];
  let offset: PlacementPoint | null = null;
  for (const index of order) {
    const step = steps[index];
    const ins: CanvasRect[] = [];
    for (const input of sortedInputs(step)) {
      if (blockIds.has(input.id)) {
        const rect = local.get(input.id);
        if (rect) ins.push(rect);
        continue;
      }
      const pageRect = pageSteps.get(input.id);
      if (pageRect && offset) {
        ins.push({ ...pageRect, x: pageRect.x - offset.x, y: pageRect.y - offset.y });
      }
    }
    const x0 = ins.length > 0
      ? Math.round(Math.max(...ins.map((rect) => rect.x + rect.width))) + DOWNSTREAM_NODE_GAP_X
      : 0;
    const y0 = ins.length > 0 ? Math.round(ins[0].y) : 0;
    const point = searchDown(x0, y0, step.size, placed);
    const rect = { x: point.x, y: point.y, width: step.size.width, height: step.size.height };
    local.set(step.id, rect);
    placed.push({ ...rect, clearance: PLACEMENT_CLEARANCE });

    if (!offset) {
      const anchorInputs = pageInputIds(step);
      if (anchorInputs.length > 0) {
        const spot = placeStep({ page, size: step.size, inputIds: anchorInputs });
        offset = { x: spot.x - point.x, y: spot.y - point.y };
      }
    }
  }

  // 4. Bounding box.
  const rects = Array.from(local.values());
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxRight = Math.max(...rects.map((rect) => rect.x + rect.width));
  const frames = usableFrames(page);

  const translate = (by: PlacementPoint): Record<string, PlacementPoint> => {
    const result: Record<string, PlacementPoint> = {};
    for (const step of steps) {
      const rect = local.get(step.id)!;
      result[step.id] = { x: rect.x + by.x, y: rect.y + by.y };
    }
    return result;
  };

  // 5. No anchor: a new flow below everything.
  if (!offset) {
    const origin = newFlowOrigin(page, pageSteps, frames);
    return translate({ x: origin.x - minX, y: origin.y - minY });
  }

  // 6. Fits where the rule puts it?
  const pageObstacles = [
    ...asObstacles(pageSteps.values(), PLACEMENT_CLEARANCE),
    ...asObstacles(frames, 0),
  ];
  const anchored = offset;
  const fits = rects.every((rect) => {
    const moved = { ...rect, x: rect.x + anchored.x, y: rect.y + anchored.y };
    return pageObstacles.every((obstacle) => !isTaken(moved, obstacle));
  });
  if (fits) return translate(anchored);

  // 7. Otherwise, the first free strip below: keep x, never split the block.
  const left = anchored.x + minX;
  const right = anchored.x + maxRight;
  let lowest = Number.NEGATIVE_INFINITY;
  for (const obstacle of pageObstacles) {
    const c = obstacle.clearance;
    if (obstacle.x < right + c && left < obstacle.x + obstacle.width + c) {
      lowest = Math.max(lowest, obstacle.y + obstacle.height);
    }
  }
  // Step 6 failed, so at least one obstacle overlaps the span and `lowest` is finite.
  return translate({ x: anchored.x, y: Math.ceil(lowest + NEW_FLOW_GAP_Y) - minY });
}

/** Size the rule gives a step that does not exist yet. Pure. */
export function newStepSize(type: NodeType): PlacementSize {
  return { width: getCanvasNodeWidth(type), height: PLACEMENT_HEIGHT_FLOOR[type] };
}

/**
 * Adapter for callers: the positioned steps and the frames of ONE page, measured now. Per step: width =
 * getCanvasNodeRect(...).width, height = nodeSizes[id]?.height ?? PLACEMENT_HEIGHT_FLOOR[node.type],
 * measuredWidth / measuredHeight = getLiveCanvasNodeRect(...).width / .height.
 * It filters by page itself: callers may pass all steps and all frames.
 */
export function collectPlacementPage({
  nodes,
  pageId,
  nodePositions,
  nodeSizes,
  frames,
  emptyPagePosition,
}: {
  nodes: Record<string, DAGNode>;
  pageId: string;
  nodePositions: Record<string, PlacementPoint>;
  nodeSizes: Record<string, PlacementSize>;
  frames: readonly CanvasFrame[];
  emptyPagePosition: PlacementPoint;
}): PlacementPage {
  const steps: PlacementStep[] = [];
  for (const [nodeId, node] of Object.entries(nodes)) {
    if (node.pageId !== pageId) continue;
    const base = getCanvasNodeRect(node, nodeId, nodePositions, nodeSizes);
    if (!base) continue;
    const live = getLiveCanvasNodeRect(node, nodeId, nodePositions, nodeSizes) ?? base;
    steps.push({
      id: nodeId,
      x: base.x,
      y: base.y,
      width: base.width,
      height: nodeSizes[nodeId]?.height ?? PLACEMENT_HEIGHT_FLOOR[node.type],
      measuredWidth: live.width,
      measuredHeight: live.height,
    });
  }

  return {
    steps,
    frames: frames
      .filter((frame) => frame.pageId === pageId)
      .map((frame) => ({ x: frame.x, y: frame.y, width: frame.width, height: frame.height })),
    emptyPagePosition,
  };
}
