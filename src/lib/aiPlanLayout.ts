import { AIGraphPlan } from "@/lib/aiGraph";
import {
  newStepSize,
  placeBlock,
  type PlacementBlockStep,
  type PlacementPage,
  type PlacementPoint,
} from "@/lib/canvasPlacement";

/** Where an assistant plan starts on a page with no step and no frame. */
export const AI_EMPTY_PAGE_POSITION: PlacementPoint = { x: 120, y: 140 };

export interface AIPlanLayoutContext {
  /** The page as it is when the plan is applied (collectPlacementPage); emptyPagePosition = AI_EMPTY_PAGE_POSITION. */
  page: PlacementPage;
  /** The existing step the orchestrator will connect plan steps without inputs to (pickAIAutoConnectSource), predicted. */
  autoSourceId?: string | null;
}

/**
 * The inputs of each new step as the orchestrator will connect them: the plan's edges (from plan steps or from
 * existing steps), plus the automatic connection to `autoSourceId` that useAIPlanOrchestration adds afterwards.
 */
function buildBlockSteps(plan: AIGraphPlan, autoSourceId: string | null): PlacementBlockStep[] {
  return plan.nodes.map((node) => {
    const inputs = plan.edges
      .filter((edge) => edge.to === node.id)
      .map((edge) => ({ id: edge.from, inputIndex: edge.toInputIndex }));

    if (autoSourceId !== null && node.type !== "from") {
      if (node.type === "join") {
        const missingIndex = [0, 1].find((index) => !inputs.some((input) => input.inputIndex === index));
        const hasSource = inputs.some((input) => input.id === autoSourceId);
        if (missingIndex !== undefined && !hasSource) inputs.push({ id: autoSourceId, inputIndex: missingIndex });
      } else if (inputs.length === 0) {
        inputs.push({ id: autoSourceId, inputIndex: 0 });
      }
    }

    return { id: node.id, size: newStepSize(node.type), inputs };
  });
}

/** Where each new step of an assistant plan goes, by plan id: the shared placement rule (placeBlock). Pure. */
export function buildAIPlanLayout(plan: AIGraphPlan, context: AIPlanLayoutContext): Record<string, PlacementPoint> {
  const autoSourceId = context.autoSourceId ?? null;
  const isPageStep = autoSourceId !== null && context.page.steps.some((step) => step.id === autoSourceId);
  return placeBlock({ page: context.page, steps: buildBlockSteps(plan, isPageStep ? autoSourceId : null) });
}
