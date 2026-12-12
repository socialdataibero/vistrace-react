import { useCallback } from "react";
import { buildCanvasShareUrl } from "@/lib/canvasShareLinks";
import { CanvasFrame } from "@/types/canvas";
import { DAGNode } from "@/engine/types";

interface UseCanvasShareLinksParams {
  currentPageId: string;
  visibleNodes: Record<string, DAGNode>;
  getFrameById: (frameId: string) => CanvasFrame | null;
  persistCanvasStateNow?: () => void;
  /** Called once the link is on the clipboard (nothing else on screen says so). */
  onCopied?: (presentation: boolean) => void;
}

export function useCanvasShareLinks({
  currentPageId,
  visibleNodes,
  getFrameById,
  persistCanvasStateNow,
  onCopied,
}: UseCanvasShareLinksParams) {
  const copyFrameLink = useCallback(async (frameId: string, presentation = false) => {
    persistCanvasStateNow?.();
    const frame = getFrameById(frameId);
    const url = buildCanvasShareUrl();
    url.searchParams.set("page", frame?.pageId ?? currentPageId);
    url.searchParams.set("frame", frameId);

    if (presentation) {
      url.searchParams.set("mode", "present");
    }

    // Without a clipboard (a page served over http outside localhost) nothing was copied: say nothing.
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(url.toString());
    onCopied?.(presentation);
  }, [currentPageId, getFrameById, onCopied, persistCanvasStateNow]);

  const copyNodeLink = useCallback(async (nodeIds: string[], presentation = false) => {
    const scopedNodeIds = Array.from(new Set(nodeIds)).filter((nodeId) => Boolean(visibleNodes[nodeId]));
    if (scopedNodeIds.length === 0) return;

    persistCanvasStateNow?.();
    const url = buildCanvasShareUrl();
    url.searchParams.set("page", currentPageId);
    url.searchParams.set("nodes", scopedNodeIds.join(","));

    if (presentation) {
      url.searchParams.set("mode", "present");
    }

    // Without a clipboard (a page served over http outside localhost) nothing was copied: say nothing.
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(url.toString());
    onCopied?.(presentation);
  }, [currentPageId, onCopied, persistCanvasStateNow, visibleNodes]);

  return {
    copyFrameLink,
    copyNodeLink,
  };
}
