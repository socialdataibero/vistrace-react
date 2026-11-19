"use client";

import { useEffect, useRef } from "react";
import { canvasStoreApi, useCanvasStore } from "@/stores/canvasStore";
import { dagStoreApi } from "@/stores/dagStore";
import { useIberoStore } from "@/stores/iberoStore";
import { isPlaceholderCanvasTitle } from "@/i18n/display";
import type { FromConfig } from "@/types/nodes";

/** Table names read by the analysis's source steps (the suffix of a generated "Análisis — <tabla>" title). */
function sourceTableNames(): string[] {
  return Object.values(dagStoreApi.getState().nodes)
    .filter((node) => node.type === "from")
    .map((node) => (node.config as FromConfig | undefined)?.tableName?.trim() ?? "")
    .filter(Boolean);
}

/**
 * When an analysis saved in Ibero Data is reopened, the canvas title may still be a placeholder
 * ("Untitled Canvas", or "Análisis — <tabla>" when <tabla> is one of its source tables). Use the analysis name from the Ibero context once per
 * analysisId, and never replace a title the person chose.
 */
export function useIberoAnalysisTitle(hydrated: boolean, isGuest: boolean) {
  const context = useIberoStore((s) => s.context);
  const title = useCanvasStore((s) => s.title);
  const pages = useCanvasStore((s) => s.pages);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const appliedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hydrated || isGuest) return;
    const analysisId = context?.analysisId;
    const analysisTitle = context?.analysisTitle?.trim();
    if (!analysisId || !analysisTitle || appliedRef.current === analysisId) return;
    const page = pages.find((entry) => entry.id === currentPageId);
    if (page?.iberoAnalysisId !== analysisId) return;
    appliedRef.current = analysisId;
    if (isPlaceholderCanvasTitle(title, sourceTableNames())) canvasStoreApi.getState().setTitle(analysisTitle);
  }, [hydrated, isGuest, context, title, pages, currentPageId]);
}
