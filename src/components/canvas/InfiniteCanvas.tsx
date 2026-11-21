"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDagStore } from "@/stores/dagStore";
import { useUIStore } from "@/stores/uiStore";
import { useCanvasStore } from "@/stores/canvasStore";
import CanvasFramesLayer from "@/components/canvas/CanvasFramesLayer";
import CanvasMenusOverlay from "@/components/canvas/CanvasMenusOverlay";
import CanvasNodesLayer from "@/components/canvas/CanvasNodesLayer";
import CanvasSelectionMarquee from "@/components/canvas/CanvasSelectionMarquee";
import CanvasSurface from "@/components/canvas/CanvasSurface";
import ZoomControls from "@/components/canvas/ZoomControls";
import EdgeRenderer from "./EdgeRenderer";
import { NodeConfig, NodeType } from "@/types/nodes";
import { CanvasFrame } from "@/types/canvas";
import { CONTEXT_MENU_NODE_GROUPS, NODE_SHORTCUTS, type AddNodeHandler } from "@/lib/nodeConfig";
import { getCanvasNodeHeight, getCanvasNodeWidth } from "@/lib/canvasLayout";
import {
  addNodeWithCollisionAvoidance,
  findAvailableNodePosition,
  rectanglesOverlap,
} from "@/lib/canvasPlacement";
import { CANVAS_VIEWPORT_CHANGE_EVENT } from "@/lib/canvasViewportEvents";
import { visibleAreaCenter } from "@/lib/canvasZoom";
import { useCanvasShareLinks } from "@/hooks/useCanvasShareLinks";
import { useCanvasClipboard } from "@/hooks/useCanvasClipboard";
import {
  focusNearestStepAfterRemoval,
  getStepOwningFocus,
  useCanvasSelection,
} from "@/hooks/useCanvasSelection";
import { useCanvasViewport, type CanvasRevealRequest } from "@/hooks/useCanvasViewport";
import { useCanvasInteractions } from "@/hooks/useCanvasInteractions";
import { useCanvasShortcuts } from "@/hooks/useCanvasShortcuts";
import { useCanvasContextMenus } from "@/hooks/useCanvasContextMenus";
import {
  useCanvasTransientState,
} from "@/hooks/useCanvasTransientState";

const MIN_NODE_WIDTH: Partial<Record<string, number>> = {
  chart: 640,
};
const DEFAULT_MIN_NODE_WIDTH = 260;
const MIN_NODE_HEIGHT = 140;

function getNodeWidth(type: string): number {
  return getCanvasNodeWidth(type as NodeType);
}

function getNodeHeight(type: string): number {
  return getCanvasNodeHeight(type as NodeType, "", {});
}

function getMinNodeWidth(type: string): number {
  return MIN_NODE_WIDTH[type] ?? DEFAULT_MIN_NODE_WIDTH;
}

interface Props {
  nodePositions: Record<string, { x: number; y: number }>;
  nodeSizes: Record<string, { width: number; height: number }>;
  frames: CanvasFrame[];
  presentationMode?: boolean;
  presentationFrameId?: string | null;
  linkedNodeIds?: string[];
  /** Step just added: brought into view (and selected when `select`) once it renders on this page. */
  revealRequest?: CanvasRevealRequest | null;
  onNodeMove: (nodeId: string, x: number, y: number) => void;
  onNodeResize: (nodeId: string, size: { width: number; height: number }, position?: { x: number; y: number }) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddNode: AddNodeHandler;
  onCreateFrameFromSelection: (nodeIds: string[], name?: string) => string | null;
  onMoveFrame: (frameId: string, x: number, y: number) => void;
  onDeleteFrame: (frameId: string) => void;
  onRenameFrame: (frameId: string, name: string) => void;
  undoCanvas: () => void;
  redoCanvas: () => void;
  toggleFocusMode: () => void;
  persistCanvasStateNow: () => void;
}

export default function InfiniteCanvas({
  nodePositions,
  nodeSizes,
  frames,
  presentationMode = false,
  presentationFrameId = null,
  linkedNodeIds = [],
  revealRequest = null,
  onNodeMove,
  onNodeResize,
  onDeleteNode,
  onAddNode,
  onCreateFrameFromSelection,
  onMoveFrame,
  onDeleteFrame,
  onRenameFrame,
  undoCanvas,
  redoCanvas,
  toggleFocusMode,
  persistCanvasStateNow,
}: Props) {
  const {
    draggingNode,
    setDraggingNode,
    draggingFrame,
    setDraggingFrame,
    resizingNode,
    setResizingNode,
    resizeDirection,
    setResizeDirection,
    dragStartCanvas,
    setDragStartCanvas,
    dragStartNodePos,
    setDragStartNodePos,
    dragStartNodeSize,
    setDragStartNodeSize,
    connectingFrom,
    setConnectingFrom,
    connectingMouse,
    setConnectingMouse,
    canvasContextMenu,
    setCanvasContextMenu,
    nodeContextMenu,
    setNodeContextMenu,
    frameContextMenu,
    setFrameContextMenu,
    closeMenus,
  } = useCanvasTransientState();

  const nodes = useDagStore((s) => s.nodes);
  const edges = useDagStore((s) => s.edges);
  const addEdge = useDagStore((s) => s.addEdge);
  const selectedNodeId = useUIStore((s) => s.selectedNodeId);
  const setSelectedNode = useUIStore((s) => s.setSelectedNode);
  const activeTool = useUIStore((s) => s.activeTool);
  const setActiveTool = useUIStore((s) => s.setActiveTool);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const pageFrames = React.useMemo(
    () => frames.filter((frame) => frame.pageId === currentPageId),
    [currentPageId, frames]
  );
  const activePresentationFrame = React.useMemo(
    () =>
      presentationMode && presentationFrameId
        ? pageFrames.find((frame) => frame.id === presentationFrameId) ?? null
        : null,
    [pageFrames, presentationFrameId, presentationMode]
  );
  const activeLinkedNodeIds = React.useMemo(
    () =>
      Array.from(new Set(linkedNodeIds)).filter((nodeId) => {
        const node = nodes[nodeId];
        return Boolean(node && node.pageId === currentPageId);
      }),
    [currentPageId, linkedNodeIds, nodes]
  );
  const activePresentationNodeIdSet = React.useMemo(
    () =>
      new Set(
        presentationMode && !activePresentationFrame
          ? activeLinkedNodeIds
          : []
      ),
    [activeLinkedNodeIds, activePresentationFrame, presentationMode]
  );
  const visibleNodes = React.useMemo(
    () =>
      Object.fromEntries(
        Object.entries(nodes).filter(([nodeId, node]) =>
          node.pageId === currentPageId &&
          (!activePresentationFrame || activePresentationFrame.nodeIds.includes(nodeId)) &&
          (activePresentationNodeIdSet.size === 0 || activePresentationNodeIdSet.has(nodeId))
        )
      ),
    [activePresentationFrame, activePresentationNodeIdSet, currentPageId, nodes]
  );
  const visibleNodeIds = React.useMemo(
    () => new Set(Object.keys(visibleNodes)),
    [visibleNodes]
  );
  const visibleFrames = React.useMemo(
    () => (activePresentationFrame ? [activePresentationFrame] : pageFrames),
    [activePresentationFrame, pageFrames]
  );
  const visibleEdges = React.useMemo(
    () =>
      edges.filter(
        (edge) => visibleNodeIds.has(edge.fromNodeId) && visibleNodeIds.has(edge.toNodeId)
      ),
    [edges, visibleNodeIds]
  );

  useEffect(() => {
    if (!canvasContextMenu && !nodeContextMenu && !frameContextMenu) return;

    const handleOutsideMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(".context-menu")) return;
      closeMenus();
    };

    const handleViewportChange = () => {
      closeMenus();
    };

    document.addEventListener("mousedown", handleOutsideMouseDown);
    window.addEventListener(CANVAS_VIEWPORT_CHANGE_EVENT, handleViewportChange);

    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      window.removeEventListener(CANVAS_VIEWPORT_CHANGE_EVENT, handleViewportChange);
    };
  }, [canvasContextMenu, closeMenus, frameContextMenu, nodeContextMenu]);

  const {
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
  } = useCanvasSelection({
    selectedNodeId,
    setSelectedNode,
    visibleNodes,
    visibleFrames,
    nodePositions,
    nodeSizes,
    getNodeWidth,
    getNodeHeight,
  });

  // Only a step on the current page of an interactive canvas is revealed or selected; anything else
  // (another page, presentation mode, the shared guest view) drops the request.
  const canRevealNode = useCallback(
    (nodeId: string) => !presentationMode && Boolean(visibleNodes[nodeId]),
    [presentationMode, visibleNodes]
  );

  // The bottom toolbar makes the step it adds the single selected step (also dropping a multi-selection).
  const selectedRevealTokenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!revealRequest?.select || selectedRevealTokenRef.current === revealRequest.token) return;
    if (!nodes[revealRequest.nodeId]) return;
    selectedRevealTokenRef.current = revealRequest.token;
    if (canRevealNode(revealRequest.nodeId)) setNodeSelection([revealRequest.nodeId]);
  }, [canRevealNode, nodes, revealRequest, setNodeSelection]);

  const {
    canvasRef,
    pan,
    setPan,
    zoom,
    isPanning,
    setIsPanning,
    spacePressed,
    setSpacePressed,
    lastMouse,
    setLastMouse,
    screenToCanvas,
    zoomAtCenter,
    zoomIn,
    zoomOut,
    fitToBounds,
    getVisibleArea,
    panBy,
  } = useCanvasViewport({
    currentPageId,
    visibleFrames,
    activePresentationFrame,
    activeLinkedNodeIds,
    presentationMode,
    getSelectionBounds,
    setSelectedFrameId,
    setNodeSelection,
    revealRequest,
    canRevealNode,
  });

  const isHandModeActive = activeTool === "hand" || spacePressed;
  const menuOpen = Boolean(canvasContextMenu || nodeContextMenu || frameContextMenu);
  const [renamingFrameId, setRenamingFrameId] = useState<string | null>(null);
  const canFit = Object.keys(visibleNodes).length > 0 || visibleFrames.length > 0;

  const fitToScreen = useCallback(() => {
    fitToBounds([
      getSelectionBounds(Object.keys(visibleNodes)),
      ...visibleFrames.map((frame) => ({
        minX: frame.x,
        minY: frame.y,
        maxX: frame.x + frame.width,
        maxY: frame.y + frame.height,
      })),
    ]);
  }, [fitToBounds, getSelectionBounds, visibleFrames, visibleNodes]);

  const zoomReset = useCallback(() => zoomAtCenter(1), [zoomAtCenter]);

  /** Centre of the visible canvas area, in pixels relative to the canvas element. */
  const getVisibleCenter = useCallback(() => {
    const area = getVisibleArea();
    if (!area.width || !area.height) return { x: 400, y: 300 };
    return visibleAreaCenter(area);
  }, [getVisibleArea]);

  const openAddStepMenu = useCallback(() => {
    const screenCenter = getVisibleCenter();
    const center = screenToCanvas(screenCenter.x, screenCenter.y);
    closeMenus();
    setCanvasContextMenu({
      x: screenCenter.x,
      y: screenCenter.y,
      canvasX: center.x - 160,
      canvasY: center.y - 100,
    });
  }, [closeMenus, getVisibleCenter, screenToCanvas, setCanvasContextMenu]);

  const openNodeContextMenu = useCallback((nodeId: string) => {
    const node = visibleNodes[nodeId];
    if (!node) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    const canvasWidth = rect?.width || 800;
    const canvasHeight = rect?.height || 600;
    const position = nodePositions[nodeId] ?? { x: 100, y: 100 };
    const width = nodeSizes[nodeId]?.width ?? getNodeWidth(node.type);
    const clamp = (value: number, max: number) => Math.max(8, Math.min(value, Math.max(8, max)));
    closeMenus();
    setSelectedFrameId(null);
    setNodeContextMenu({
      x: clamp(pan.x + (position.x + width) * zoom + 8, canvasWidth - 260),
      y: clamp(pan.y + position.y * zoom, canvasHeight - 340),
      nodeId,
    });
  }, [canvasRef, closeMenus, nodePositions, nodeSizes, pan, setNodeContextMenu, setSelectedFrameId, visibleNodes, zoom]);

  const isEditingTarget = useCallback((target: HTMLElement | null) => {
    return Boolean(target?.closest("input, textarea, select, button, .cm-editor, [contenteditable='true']"));
  }, []);

  const getFrameRect = useCallback((frameId: string) => {
    return visibleFrames.find((frame) => frame.id === frameId) ?? null;
  }, [visibleFrames]);

  const getAvailableNodePosition = useCallback((
    type: NodeType,
    preferredPosition: { x: number; y: number }
  ) =>
    findAvailableNodePosition({
      type,
      preferredPosition,
      visibleNodes,
      nodePositions,
      nodeSizes,
      getNodeWidth,
      getNodeHeight,
    }),
  [nodePositions, nodeSizes, visibleNodes]);

  const { copyFrameLink, copyNodeLink } = useCanvasShareLinks({
    currentPageId,
    visibleNodes,
    getFrameById: getFrameRect,
    persistCanvasStateNow,
  });
  const {
    handleCopySelection,
    handleDuplicateSelection,
    handlePasteSelection,
  } = useCanvasClipboard({
    canvasRef,
    currentPageId,
    visibleNodes,
    nodePositions,
    nodeSizes,
    edges,
    pan,
    zoom,
    getNodeWidth,
    getNodeHeight,
    findAvailableNodePosition: getAvailableNodePosition,
    onNodeMove,
    onNodeResize,
    setNodeSelection,
    getSelectionBounds,
    getSelectionScope,
  });

  // What had focus when a canvas menu opened (the step root for Shift+F10): tells which step a menu
  // belongs to when that step is deleted from it.
  const menuReturnFocusRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const active = document.activeElement;
    menuReturnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, [menuOpen]);

  // Every way of deleting steps ends here (step "Acciones" menu, context menu, Delete key), so this is
  // the one place that keeps focus off <body> when the step that owns focus goes away.
  const handleDeleteNodes = useCallback((nodeIds: string[]) => {
    const scope = Array.from(new Set(nodeIds)).filter((nodeId) => Boolean(visibleNodes[nodeId]));
    if (scope.length === 0) return;

    const canvas = canvasRef.current;
    const focusOwner = getStepOwningFocus(canvas, menuReturnFocusRef.current);
    for (const nodeId of scope) {
      onDeleteNode(nodeId);
    }
    clearNodeSelection();
    if (focusOwner && scope.includes(focusOwner)) {
      const nextStepId = focusNearestStepAfterRemoval(canvas, scope, focusOwner);
      if (nextStepId) setNodeSelection([nextStepId]);
    }
  }, [canvasRef, clearNodeSelection, onDeleteNode, setNodeSelection, visibleNodes]);

  const handleCreateFrameSelection = useCallback((nodeIds: string[]) => {
    const scope = Array.from(new Set(nodeIds)).filter((nodeId) => Boolean(visibleNodes[nodeId] && nodePositions[nodeId]));
    if (scope.length === 0) return null;
    const frameId = onCreateFrameFromSelection(scope);
    if (frameId) {
      clearNodeSelection();
      setSelectedFrameId(frameId);
    }
    return frameId;
  }, [clearNodeSelection, nodePositions, onCreateFrameFromSelection, setSelectedFrameId, visibleNodes]);

  const {
    handleFrameDragStart,
    handleFrameRightClick,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleNodeDragStart,
    handleNodeResizeStart,
    handlePortDragStart,
    handleNodeRightClick,
  } = useCanvasInteractions({
    canvasRef,
    presentationMode,
    isHandModeActive,
    isEditingTarget,
    closeMenus,
    visibleNodes,
    nodes,
    edges,
    nodePositions,
    nodeSizes,
    selectedNodeIds,
    setSelectedFrameId,
    setNodeSelection,
    clearNodeSelection,
    marqueeStart,
    setMarqueeStart,
    marqueeCurrent,
    setMarqueeCurrent,
    marqueeBaseSelectionRef,
    isPanning,
    setIsPanning,
    lastMouse,
    setLastMouse,
    setPan,
    zoom,
    draggingNode,
    setDraggingNode,
    draggingFrame,
    setDraggingFrame,
    resizingNode,
    setResizingNode,
    resizeDirection,
    setResizeDirection,
    dragStartCanvas,
    setDragStartCanvas,
    dragStartNodePos,
    setDragStartNodePos,
    dragStartNodeSize,
    setDragStartNodeSize,
    connectingFrom,
    setConnectingFrom,
    setConnectingMouse,
    setCanvasContextMenu,
    setNodeContextMenu,
    setFrameContextMenu,
    screenToCanvas,
    getFrameRect,
    getNodeRect,
    getNodeWidth,
    getNodeHeight,
    getMinNodeWidth,
    minNodeHeight: MIN_NODE_HEIGHT,
    rectanglesOverlap,
    addEdge,
    onMoveFrame,
    onNodeMove,
    onNodeResize,
  });

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  const handleFrameSelect = useCallback((frameId: string) => (event: React.MouseEvent) => {
    event.stopPropagation();
    closeMenus();
    clearNodeSelection();
    setSelectedFrameId(frameId);
  }, [clearNodeSelection, closeMenus, setSelectedFrameId]);

  const handleNodeSelect = useCallback((nodeId: string, event: React.MouseEvent<HTMLDivElement>) => {
    closeMenus();
    if (event.shiftKey) {
      if (selectedNodeIds.includes(nodeId)) {
        setNodeSelection(selectedNodeIds.filter((currentNodeId) => currentNodeId !== nodeId));
      } else {
        setNodeSelection([...selectedNodeIds, nodeId]);
      }
    } else {
      setNodeSelection([nodeId]);
    }
  }, [closeMenus, selectedNodeIds, setNodeSelection]);

  // Add node from node's + button
  const handleAddNodeForComponent = useCallback((
    type: NodeType,
    preferredPosition?: { x: number; y: number },
    config?: Partial<NodeConfig>
  ) => {
    if (!preferredPosition) {
      return onAddNode(type, undefined, config);
    }
    return addNodeWithCollisionAvoidance({
      type,
      config,
      preferredPosition,
      visibleNodes,
      nodePositions,
      nodeSizes,
      getNodeWidth,
      getNodeHeight,
      onAddNode,
    });
  }, [nodePositions, nodeSizes, onAddNode, visibleNodes]);

  const moveSelection = useCallback((dx: number, dy: number, nodeIds?: string[]) => {
    for (const nodeId of nodeIds ?? getSelectionScope()) {
      const position = nodePositions[nodeId];
      if (position) onNodeMove(nodeId, position.x + dx, position.y + dy);
    }
  }, [getSelectionScope, nodePositions, onNodeMove]);

  useCanvasShortcuts({
    canvasRef,
    presentationMode,
    selectedFrameId,
    getSelectionScope,
    getVisibleCenter,
    screenToCanvas,
    handleCopySelection,
    handleDuplicateSelection,
    handlePasteSelection,
    handleDeleteNodes,
    onDeleteFrame,
    setSelectedFrameId,
    onAddNode,
    closeMenus,
    clearSelection: clearNodeSelection,
    setActiveTool,
    isEditingTarget,
    setSpacePressed,
    undoCanvas,
    redoCanvas,
    toggleFocusMode,
    nodeShortcuts: NODE_SHORTCUTS,
    menuOpen,
    zoomIn,
    zoomOut,
    zoomReset,
    fitToScreen,
    openAddStepMenu,
    openNodeContextMenu,
    moveSelection,
    panBy,
  });

  const nodesArray = Object.entries(visibleNodes);
  const {
    nodeContextMenuTitle,
    nodeContextMenuItems,
    frameContextMenuTitle,
    frameContextMenuItems,
  } = useCanvasContextMenus({
    nodeContextMenuNodeId: nodeContextMenu?.nodeId ?? null,
    frameContextMenuFrameId: frameContextMenu?.frameId ?? null,
    visibleNodes,
    nodePositions,
    getNodeWidth,
    getSelectionScope,
    handleDuplicateSelection,
    handleCopySelection,
    onAddNode,
    addEdge,
    copyNodeLink,
    copyFrameLink,
    handleCreateFrameSelection,
    handleDeleteNodes,
    onStartRenameFrame: setRenamingFrameId,
    onDeleteFrame,
    setSelectedFrameId,
    closeMenus,
  });
  const marqueeVisible = Boolean(marqueeStart && marqueeCurrent);
  const marqueeLeft = marqueeVisible ? Math.min(marqueeStart!.x, marqueeCurrent!.x) * zoom + pan.x : 0;
  const marqueeTop = marqueeVisible ? Math.min(marqueeStart!.y, marqueeCurrent!.y) * zoom + pan.y : 0;
  const marqueeWidth = marqueeVisible ? Math.abs(marqueeCurrent!.x - marqueeStart!.x) * zoom : 0;
  const marqueeHeight = marqueeVisible ? Math.abs(marqueeCurrent!.y - marqueeStart!.y) * zoom : 0;

  return (
    <div
      ref={canvasRef}
      className="canvas-bg absolute inset-0"
      style={{
        cursor: presentationMode
          ? isPanning ? "grabbing" : "default"
          : connectingFrom ? "crosshair" : isPanning ? "grabbing" : draggingNode || draggingFrame ? "grabbing" : isHandModeActive ? "grab" : "default",
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={handleContextMenu}
      onClick={closeMenus}
    >
      <CanvasSelectionMarquee
        visible={marqueeVisible && !presentationMode}
        left={marqueeLeft}
        top={marqueeTop}
        width={marqueeWidth}
        height={marqueeHeight}
      />

      <CanvasSurface pan={pan} zoom={zoom}>
        <EdgeRenderer
          edges={visibleEdges}
          nodes={nodes}
          nodePositions={nodePositions}
          connectingFrom={connectingFrom}
          connectingMouse={connectingMouse}
          pan={pan}
          zoom={zoom}
        />

        {!presentationMode ? (
          <CanvasFramesLayer
            frames={visibleFrames}
            selectedFrameId={selectedFrameId}
            onFrameDragStart={handleFrameDragStart}
            onFrameRightClick={handleFrameRightClick}
            onFrameSelect={handleFrameSelect}
            renamingFrameId={renamingFrameId}
            onRenameFrame={onRenameFrame}
            onRenameEnd={() => setRenamingFrameId(null)}
          />
        ) : null}

        <CanvasNodesLayer
          nodes={nodesArray}
          nodePositions={nodePositions}
          nodeSizes={nodeSizes}
          selectedNodeIds={selectedNodeIds}
          presentationMode={presentationMode}
          isHandModeActive={isHandModeActive}
          getNodeWidth={getNodeWidth}
          getNodeHeight={getNodeHeight}
          onNodeRightClick={handleNodeRightClick}
          onNodeDragStart={handleNodeDragStart}
          onPortDragStart={(nodeId) => () => handlePortDragStart(nodeId)}
          onNodeResizeStart={handleNodeResizeStart}
          onNodeSelect={handleNodeSelect}
          onDeleteNode={(nodeId) => handleDeleteNodes(getSelectionScope(nodeId))}
          onCopyNode={(nodeId) => handleCopySelection(getSelectionScope(nodeId))}
          onDuplicateNode={(nodeId) => {
            handleDuplicateSelection(getSelectionScope(nodeId));
          }}
          onAddDownstreamNode={handleAddNodeForComponent}
        />
      </CanvasSurface>

      <ZoomControls
        zoom={zoom}
        activeTool={activeTool}
        spacePressed={spacePressed}
        onToolChange={presentationMode ? undefined : setActiveTool}
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onZoomTo={zoomAtCenter}
        onFitToScreen={fitToScreen}
        canFit={canFit}
      />

      <CanvasMenusOverlay
        canvasContextMenu={canvasContextMenu}
        nodeContextMenu={nodeContextMenu}
        frameContextMenu={frameContextMenu}
        nodeContextMenuTitle={nodeContextMenuTitle}
        nodeContextMenuItems={nodeContextMenuItems}
        frameContextMenuTitle={frameContextMenuTitle}
        frameContextMenuItems={frameContextMenuItems}
        nodeGroups={CONTEXT_MENU_NODE_GROUPS}
        onAddNode={onAddNode}
        onCloseMenus={closeMenus}
      />
    </div>
  );
}
