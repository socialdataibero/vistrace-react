import { useMemo } from "react";
import { DAGEdge, DAGNode } from "@/engine/types";
import { NodeType } from "@/types/nodes";
import {
  buildEdgeContextMenuItems,
  buildFrameContextMenuItems,
  buildNodeContextMenuItems,
} from "@/lib/contextMenuActions";
import { getStepDisplayName } from "@/lib/stepDisplayName";
import { getInputPortCount } from "@/lib/inputPorts";
import { t } from "@/i18n";
import { getFrameMenuTitle, getMenuScope, getMenuTitle } from "@/lib/contextMenuLabels";

interface UseCanvasContextMenusParams {
  nodeContextMenuNodeId: string | null;
  frameContextMenuFrameId: string | null;
  edgeContextMenuEdgeId: string | null;
  /** Connections between the steps on view. */
  edges: DAGEdge[];
  /** Removes a connection (and says so); the step menus call it from their «Quitar conexión» items. */
  onRemoveEdge: (edgeId: string) => void;
  visibleNodes: Record<string, DAGNode>;
  nodePositions: Record<string, { x: number; y: number }>;
  getSelectionScope: (nodeId?: string) => string[];
  handleDuplicateSelection: (nodeIds: string[]) => void;
  handleCopySelection: (nodeIds: string[]) => Promise<void>;
  /** Adds a step after `sourceNodeId`, placed by the shared rule (the same path as the step's «+»). */
  addDownstreamNode: (sourceNodeId: string, type: NodeType) => string;
  addEdge: (fromNodeId: string, toNodeId: string) => unknown;
  copyNodeLink: (nodeIds: string[], presentation?: boolean) => Promise<void>;
  copyFrameLink: (frameId: string, presentation?: boolean) => Promise<void>;
  handleCreateFrameSelection: (nodeIds: string[]) => string | null;
  handleDeleteNodes: (nodeIds: string[]) => void;
  /** Starts the inline rename of a frame (the frame title becomes a labelled input). */
  onStartRenameFrame: (frameId: string) => void;
  onDeleteFrame: (frameId: string) => void;
  setSelectedFrameId: (frameId: string | null) => void;
  closeMenus: () => void;
}

export function useCanvasContextMenus({
  nodeContextMenuNodeId,
  frameContextMenuFrameId,
  edgeContextMenuEdgeId,
  edges,
  onRemoveEdge,
  visibleNodes,
  nodePositions,
  getSelectionScope,
  handleDuplicateSelection,
  handleCopySelection,
  addDownstreamNode,
  addEdge,
  copyNodeLink,
  copyFrameLink,
  handleCreateFrameSelection,
  handleDeleteNodes,
  onStartRenameFrame,
  onDeleteFrame,
  setSelectedFrameId,
  closeMenus,
}: UseCanvasContextMenusParams) {
  const nodeContextScope = useMemo(
    () => (nodeContextMenuNodeId ? getSelectionScope(nodeContextMenuNodeId) : []),
    [getSelectionScope, nodeContextMenuNodeId]
  );

  const nodeMenuScope = useMemo(
    () => getMenuScope(nodeContextScope.length),
    [nodeContextScope.length]
  );

  const nodeContextMenuTitle = useMemo(
    () => getMenuTitle(nodeMenuScope),
    [nodeMenuScope]
  );

  const nodeContextMenuItems = useMemo(() => {
    if (!nodeContextMenuNodeId) return [];

    const createConnectedNode = (type: NodeType) => {
      const node = visibleNodes[nodeContextMenuNodeId];
      const position = nodePositions[nodeContextMenuNodeId];
      if (!node || !position) return;

      const nextNodeId = addDownstreamNode(nodeContextMenuNodeId, type);
      setTimeout(() => addEdge(nodeContextMenuNodeId, nextNodeId), 50);
    };

    const incomingConnections = edges
      .filter((edge) => edge.toNodeId === nodeContextMenuNodeId && visibleNodes[edge.fromNodeId])
      .sort((left, right) => left.toInputIndex - right.toInputIndex)
      .map((edge) => ({
        fromName: getStepDisplayName(visibleNodes[edge.fromNodeId]),
        onRemove: () => {
          onRemoveEdge(edge.id);
          closeMenus();
        },
      }));

    // The other end of each connection: together with the incoming ones, every connection of the step
    // can be reached (and removed) from its menu. In the order Tab visits the steps, then by input.
    const stepOrder = Object.keys(visibleNodes);
    const outgoingConnections = edges
      .filter((edge) => edge.fromNodeId === nodeContextMenuNodeId && visibleNodes[edge.toNodeId])
      .sort(
        (left, right) =>
          stepOrder.indexOf(left.toNodeId) - stepOrder.indexOf(right.toNodeId) || left.toInputIndex - right.toInputIndex
      )
      .map((edge) => ({
        toName: getStepDisplayName(visibleNodes[edge.toNodeId]),
        inputNumber: getInputPortCount(visibleNodes[edge.toNodeId].type) > 1 ? edge.toInputIndex + 1 : undefined,
        onRemove: () => {
          onRemoveEdge(edge.id);
          closeMenus();
        },
      }));

    return buildNodeContextMenuItems({
      scope: nodeMenuScope,
      incomingConnections,
      outgoingConnections,
      onDuplicate: () => {
        handleDuplicateSelection(getSelectionScope(nodeContextMenuNodeId));
        closeMenus();
      },
      onCopy: () => {
        void handleCopySelection(getSelectionScope(nodeContextMenuNodeId));
        closeMenus();
      },
      onMakeChart: () => {
        createConnectedNode("chart");
        closeMenus();
      },
      onViewTable: () => {
        createConnectedNode("table");
        closeMenus();
      },
      onCopyLink: () => {
        void copyNodeLink(getSelectionScope(nodeContextMenuNodeId), false);
        closeMenus();
      },
      onCopyPresentationLink: () => {
        void copyNodeLink(getSelectionScope(nodeContextMenuNodeId), true);
        closeMenus();
      },
      onCreateFrame: () => {
        handleCreateFrameSelection(getSelectionScope(nodeContextMenuNodeId));
        closeMenus();
      },
      onDelete: () => {
        handleDeleteNodes(getSelectionScope(nodeContextMenuNodeId));
        closeMenus();
      },
    });
  }, [
    addDownstreamNode,
    addEdge,
    closeMenus,
    copyNodeLink,
    edges,
    getSelectionScope,
    handleCopySelection,
    handleCreateFrameSelection,
    handleDeleteNodes,
    handleDuplicateSelection,
    nodeContextMenuNodeId,
    nodeMenuScope,
    nodePositions,
    onRemoveEdge,
    visibleNodes,
  ]);

  const frameContextMenuItems = useMemo(() => {
    if (!frameContextMenuFrameId) return [];

    return buildFrameContextMenuItems({
      onRename: () => {
        closeMenus();
        onStartRenameFrame(frameContextMenuFrameId);
      },
      onCopyLink: () => {
        void copyFrameLink(frameContextMenuFrameId, false);
        closeMenus();
      },
      onCopyPresentationLink: () => {
        void copyFrameLink(frameContextMenuFrameId, true);
        closeMenus();
      },
      onDelete: () => {
        onDeleteFrame(frameContextMenuFrameId);
        setSelectedFrameId(null);
        closeMenus();
      },
    });
  }, [
    closeMenus,
    copyFrameLink,
    frameContextMenuFrameId,
    onDeleteFrame,
    onStartRenameFrame,
    setSelectedFrameId,
  ]);

  const edgeContextMenuTitle = useMemo(() => {
    const edge = edges.find((candidate) => candidate.id === edgeContextMenuEdgeId);
    if (!edge) return "";
    return t("canvas.contextMenu.edgeTitle", {
      from: getStepDisplayName(visibleNodes[edge.fromNodeId]),
      to: getStepDisplayName(visibleNodes[edge.toNodeId]),
    });
  }, [edgeContextMenuEdgeId, edges, visibleNodes]);

  const edgeContextMenuItems = useMemo(() => {
    if (!edgeContextMenuEdgeId) return [];
    return buildEdgeContextMenuItems({
      onRemove: () => {
        onRemoveEdge(edgeContextMenuEdgeId);
        closeMenus();
      },
    });
  }, [closeMenus, edgeContextMenuEdgeId, onRemoveEdge]);

  return {
    nodeContextMenuTitle,
    nodeContextMenuItems,
    frameContextMenuTitle: getFrameMenuTitle(),
    frameContextMenuItems,
    edgeContextMenuTitle,
    edgeContextMenuItems,
  };
}
