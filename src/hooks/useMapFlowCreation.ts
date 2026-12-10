"use client";

import { useCallback } from "react";
import { dagStoreApi } from "@/stores/dagStore";
import { CanvasFrame } from "@/types/canvas";
import { DataTable } from "@/types/data";
import { ChartConfig, FromConfig, JoinConfig, NodeType } from "@/types/nodes";
import { DAGNode } from "@/engine/types";
import { SuggestedMapFlow } from "@/lib/columnSemantics";
import { chooseMapLabelColumn, chooseMetricColumn } from "@/lib/canvasAIHelpers";
import {
  buildFirstNodeVerticalPosition,
  collectPlacementPage,
  newStepSize,
  placeBlock,
  type PlacementBlockStep,
} from "@/lib/canvasPlacement";
import { getBaseCanvasNodeHeight } from "@/lib/canvasLayout";
import { t } from "@/i18n";

const EMPTY_FRAMES: CanvasFrame[] = [];

/** The four map steps as one block: two sources, their union, the map that reads it. */
const MAP_BLOCK: PlacementBlockStep[] = [
  { id: "map:geo", size: newStepSize("from"), inputs: [] },
  { id: "map:data", size: newStepSize("from"), inputs: [] },
  { id: "map:join", size: newStepSize("join"), inputs: [{ id: "map:geo", inputIndex: 0 }, { id: "map:data", inputIndex: 1 }] },
  { id: "map:chart", size: newStepSize("chart"), inputs: [{ id: "map:join", inputIndex: 0 }] },
];

interface Params {
  addNode: (type: NodeType, config: object, pageId: string) => string;
  currentPageId: string;
  nodes: Record<string, DAGNode>;
  nodePositions: Record<string, { x: number; y: number }>;
  nodeSizes: Record<string, { width: number; height: number }>;
  /** Frames (of any page; only the current page's count). New flows start below them. */
  frames?: CanvasFrame[];
  tables: DataTable[];
  setNodePositions: React.Dispatch<React.SetStateAction<Record<string, { x: number; y: number }>>>;
  setSelectedNode: (id: string | null) => void;
  onError?: (title: string, message: string) => void;
  /** Brings the chart step it selects into view (the canvas pans only when it is outside the visible area). */
  onRevealNode?: (nodeId: string) => void;
}

export function useMapFlowCreation({
  addNode,
  currentPageId,
  nodes,
  nodePositions,
  nodeSizes,
  frames = EMPTY_FRAMES,
  tables,
  setNodePositions,
  setSelectedNode,
  onError,
  onRevealNode,
}: Params) {
  return useCallback(
    (tableName: string, selectedSuggestion?: SuggestedMapFlow) => {
      const suggestion =
        selectedSuggestion &&
        (selectedSuggestion.geoTableName === tableName || selectedSuggestion.dataTableName === tableName)
          ? selectedSuggestion
          : tables.find((t) => t.name === tableName)?.suggestedMapFlows?.[0];

      if (!suggestion) {
        onError?.(t("shell.mapFlow.noSuggestionTitle"), t("shell.mapFlow.noSuggestionMessage"));
        return;
      }

      const geoTable = tables.find((t) => t.name === suggestion.geoTableName);
      const dataTable = tables.find((t) => t.name === suggestion.dataTableName);
      if (!geoTable || !dataTable) {
        onError?.(t("shell.mapFlow.tablesMissingTitle"), t("shell.mapFlow.tablesMissingMessage"));
        return;
      }

      const labelColumn = chooseMapLabelColumn(geoTable.columns, [suggestion.join.leftColumn])?.name ?? suggestion.join.leftColumn;
      const valueColumn = chooseMetricColumn(dataTable.columns, [suggestion.join.rightColumn])?.name;
      if (!valueColumn) {
        onError?.(t("shell.mapFlow.noNumericTitle"), t("shell.mapFlow.noNumericMessage"));
        return;
      }

      // The four steps hang from nothing on the page, so they start a new flow below it, laid out
      // inside by the same rule (src/lib/canvasPlacement.ts).
      const page = collectPlacementPage({
        nodes,
        pageId: currentPageId,
        nodePositions,
        nodeSizes,
        frames,
        emptyPagePosition: buildFirstNodeVerticalPosition({
          surfaceHeight: typeof window !== "undefined" ? window.innerHeight : 900,
          nodeHeight: getBaseCanvasNodeHeight("from"),
        }),
      });
      const placed = placeBlock({ page, steps: MAP_BLOCK });
      const geoPosition = placed["map:geo"];
      const dataPosition = placed["map:data"];
      const joinPosition = placed["map:join"];
      const chartPosition = placed["map:chart"];

      const geoSourceId = addNode("from", { tableName: geoTable.name, filters: [] } as FromConfig, currentPageId);
      const dataSourceId = addNode("from", { tableName: dataTable.name, filters: [] } as FromConfig, currentPageId);
      const joinId = addNode("join", { joinType: "LEFT", leftColumn: suggestion.join.leftColumn, rightColumn: suggestion.join.rightColumn } as JoinConfig, currentPageId);
      const chartId = addNode("chart", { chartType: "choropleth", chartCatalogId: "world-choropleth", xColumn: labelColumn, yColumn: valueColumn } as ChartConfig, currentPageId);

      setNodePositions((prev) => ({
        ...prev,
        [geoSourceId]: geoPosition,
        [dataSourceId]: dataPosition,
        [joinId]: joinPosition,
        [chartId]: chartPosition,
      }));

      setTimeout(() => {
        dagStoreApi.getState().addEdge(geoSourceId, joinId, 0);
        dagStoreApi.getState().addEdge(dataSourceId, joinId, 1);
        dagStoreApi.getState().addEdge(joinId, chartId, 0);
        setSelectedNode(chartId);
        onRevealNode?.(chartId);
        void dagStoreApi.getState().executeAll();
      }, 80);
    },
    [addNode, currentPageId, frames, nodePositions, nodeSizes, nodes, onError, onRevealNode, setNodePositions, setSelectedNode, tables],
  );
}
