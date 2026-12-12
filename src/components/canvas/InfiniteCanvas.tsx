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
import { t, tp } from "@/i18n";
import { getStepDisplayName } from "@/lib/stepDisplayName";
import { listConnectTargets } from "@/lib/connectTargets";
import { resizeNodeBy } from "@/lib/canvasResize";
import { CONTEXT_MENU_NODE_GROUPS, NODE_SHORTCUTS, type AddNodeHandler } from "@/lib/nodeConfig";
import { getCanvasNodeHeight, getCanvasNodeWidth } from "@/lib/canvasLayout";
import {
  buildFirstNodeVerticalPosition,
  collectPlacementPage,
  findAvailableNodePosition,
  newStepSize,
  placeStep,
  rectanglesOverlap,
} from "@/lib/canvasPlacement";
import { getInputPortCount } from "@/lib/inputPorts";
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
/** Every step is drawn at least this wide (`.data-node` in globals.css): the keyboard never goes under it. */
const DRAWN_MIN_NODE_WIDTH = 300;
/** Wait before announcing a keyboard resize, so a held key is announced once, with the final size. */
const RESIZE_ANNOUNCE_DELAY_MS = 400;
/** How long the «link copied» note stays on screen. */
const LINK_NOTICE_MS = 2500;

function getNodeWidth(type: string): number {
  return getCanvasNodeWidth(type as NodeType);
}

function getNodeHeight(type: string): number {
  return getCanvasNodeHeight(type as NodeType, "", {});
}

function getMinNodeWidth(type: string): number {
  return MIN_NODE_WIDTH[type] ?? DEFAULT_MIN_NODE_WIDTH;
}

/** The narrowest a step is ever drawn: dragging a handle under it would make the step jump when released. */
function getDrawnMinNodeWidth(type: string): number {
  return Math.max(getMinNodeWidth(type), DRAWN_MIN_NODE_WIDTH);
}

/** Where the first step of a page with no step and no frame goes (same point as CanvasApp's). */
function firstStepPosition(type: NodeType): { x: number; y: number } {
  return buildFirstNodeVerticalPosition({
    surfaceHeight: typeof window !== "undefined" ? window.innerHeight : 900,
    nodeHeight: getCanvasNodeHeight(type, "", {}),
  });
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
    edgeContextMenu,
    setEdgeContextMenu,
    selectedEdgeId,
    setSelectedEdgeId,
    closeMenus,
  } = useCanvasTransientState();

  const nodes = useDagStore((s) => s.nodes);
  const edges = useDagStore((s) => s.edges);
  const addEdge = useDagStore((s) => s.addEdge);
  const removeEdge = useDagStore((s) => s.removeEdge);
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
    if (!canvasContextMenu && !nodeContextMenu && !frameContextMenu && !edgeContextMenu) return;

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
  }, [canvasContextMenu, closeMenus, edgeContextMenu, frameContextMenu, nodeContextMenu]);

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
    toggleKeyboardSelection,
    selectAllWithKeyboard,
    selectOnKeyboardFocus,
    releaseKeyboardSelection,
    isKeyboardSelectionKept,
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
  const menuOpen = Boolean(canvasContextMenu || nodeContextMenu || frameContextMenu || edgeContextMenu);
  const [renamingFrameId, setRenamingFrameId] = useState<string | null>(null);
  const canFit = Object.keys(visibleNodes).length > 0 || visibleFrames.length > 0;

  const fitToScreen = useCallback(() => {
    return fitToBounds([
      getSelectionBounds(Object.keys(visibleNodes)),
      ...visibleFrames.map((frame) => ({
        minX: frame.x,
        minY: frame.y,
        maxX: frame.x + frame.width,
        maxY: frame.y + frame.height,
      })),
    ]);
  }, [fitToBounds, getSelectionBounds, visibleFrames, visibleNodes]);

  // A presentation (a shared view included) with no frame or steps to focus opens framed on its whole page,
  // once per page: whoever opens the link sees the content, not the empty corner at 100 %.
  const framedPageRef = useRef<string | null>(null);
  useEffect(() => {
    if (!presentationMode || activePresentationFrame || activeLinkedNodeIds.length > 0) return;
    if (!canFit || framedPageRef.current === currentPageId) return;
    if (fitToScreen()) framedPageRef.current = currentPageId;
  }, [activeLinkedNodeIds, activePresentationFrame, canFit, currentPageId, fitToScreen, presentationMode]);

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
      avoidOverlap: true,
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
      frames: visibleFrames,
    }),
  [nodePositions, nodeSizes, visibleFrames, visibleNodes]);

  // Polite message after a connection is removed (the connections are not reachable by Tab, so this is
  // how a screen reader hears that the key press or menu item did something).
  // The token makes a repeated message (same connection removed, restored by undo and removed again) a new node.
  const [announcement, setAnnouncement] = useState({ token: 0, text: "" });

  const announce = useCallback((text: string) => {
    setAnnouncement((current) => ({ token: current.token + 1, text }));
  }, []);

  // «Copiar enlace…» has no other sign that it worked: a short note on screen, and the live region.
  const [linkNotice, setLinkNotice] = useState<{ token: number; text: string } | null>(null);
  const linkNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (linkNoticeTimerRef.current) clearTimeout(linkNoticeTimerRef.current);
  }, []);
  const handleLinkCopied = useCallback((presentation: boolean) => {
    const text = t(presentation ? "canvas.share.presentationLinkCopied" : "canvas.share.linkCopied");
    announce(text);
    setLinkNotice((current) => ({ token: (current?.token ?? 0) + 1, text }));
    if (linkNoticeTimerRef.current) clearTimeout(linkNoticeTimerRef.current);
    linkNoticeTimerRef.current = setTimeout(() => setLinkNotice(null), LINK_NOTICE_MS);
  }, [announce]);

  const { copyFrameLink, copyNodeLink } = useCanvasShareLinks({
    currentPageId,
    visibleNodes,
    getFrameById: getFrameRect,
    persistCanvasStateNow,
    onCopied: handleLinkCopied,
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

  // Where EdgeRenderer draws the connections' hit paths: above the frames, under the steps.
  const [edgeHitHost, setEdgeHitHost] = useState<HTMLDivElement | null>(null);

  // Every way of deleting steps ends here (step "Acciones" menu, context menu, Delete key), so this is
  // the one place that keeps focus off <body> when the step that owns focus goes away.
  const handleDeleteNodes = useCallback((nodeIds: string[]) => {
    const scope = Array.from(new Set(nodeIds)).filter((nodeId) => Boolean(visibleNodes[nodeId]));
    if (scope.length === 0) return;

    const canvas = canvasRef.current;
    const focusOwner = getStepOwningFocus(canvas, menuReturnFocusRef.current);
    // A selection built with the keyboard outlives the deletion of a step that only had focus (its menu).
    const keptSelection = isKeyboardSelectionKept()
      ? selectedNodeIds.filter((nodeId) => !scope.includes(nodeId))
      : [];
    for (const nodeId of scope) {
      onDeleteNode(nodeId);
    }
    // Focus stays where it is (the canvas, or a step outside the deleted selection): the live region is the
    // only sign. When the focused step itself goes, focus moving on to the next step says it.
    if (!focusOwner || !scope.includes(focusOwner)) announce(tp("canvas.selection.deleted", scope.length));
    if (keptSelection.length > 0) {
      // Focus goes on to the next step without taking the selection.
      if (focusOwner && scope.includes(focusOwner)) focusNearestStepAfterRemoval(canvas, scope, focusOwner);
      return;
    }
    clearNodeSelection();
    if (focusOwner && scope.includes(focusOwner)) {
      const nextStepId = focusNearestStepAfterRemoval(canvas, scope, focusOwner);
      if (nextStepId) setNodeSelection([nextStepId]);
    }
  }, [announce, canvasRef, clearNodeSelection, isKeyboardSelectionKept, onDeleteNode, selectedNodeIds, setNodeSelection, visibleNodes]);

  const removeConnection = useCallback((edgeId: string) => {
    const edge = edges.find((candidate) => candidate.id === edgeId);
    if (!edge) return;
    const message = t("canvas.edge.removed", {
      from: getStepDisplayName(nodes[edge.fromNodeId]),
      to: getStepDisplayName(nodes[edge.toNodeId]),
    });
    removeEdge(edgeId);
    setSelectedEdgeId(null);
    announce(message);
  }, [announce, edges, nodes, removeEdge, setSelectedEdgeId]);

  // Keyboard path of dragging from the output port: the step menu's «Conectar con…» lists these targets
  // and connects with the same store action the drop uses.
  const connectMenuNodeId = nodeContextMenu?.nodeId ?? null;
  const connectTargets = React.useMemo(
    () => (connectMenuNodeId ? listConnectTargets({ sourceId: connectMenuNodeId, nodes: visibleNodes, edges }) : []),
    [connectMenuNodeId, edges, visibleNodes]
  );

  const openConnectView = useCallback(() => {
    setNodeContextMenu((menu) => (menu ? { ...menu, view: "connect" } : menu));
  }, [setNodeContextMenu]);

  const connectSteps = useCallback((fromNodeId: string, toNodeId: string, toInputIndex: number) => {
    const names = { from: getStepDisplayName(nodes[fromNodeId]), to: getStepDisplayName(nodes[toNodeId]) };
    const twoInputs = getInputPortCount(nodes[toNodeId]?.type ?? "") > 1;
    const edgeId = presentationMode ? null : addEdge(fromNodeId, toNodeId, toInputIndex);
    closeMenus();
    if (!edgeId) announce(t("canvas.connect.failed", names));
    else if (twoInputs) announce(t("canvas.connect.doneInput", { ...names, n: toInputIndex + 1 }));
    else announce(t("canvas.connect.done", names));
  }, [addEdge, announce, closeMenus, nodes, presentationMode]);

  // Dropping a dragged connection on a step: the store refuses what would close a circle, and that has to
  // be said (the same polite region as the keyboard path).
  const dropConnection = useCallback((fromNodeId: string, toNodeId: string, toInputIndex?: number) => {
    const edgeId = addEdge(fromNodeId, toNodeId, toInputIndex);
    if (!edgeId) {
      announce(t("canvas.connect.cycle", { from: getStepDisplayName(nodes[fromNodeId]), to: getStepDisplayName(nodes[toNodeId]) }));
    }
    return edgeId;
  }, [addEdge, announce, nodes]);

  // A connection stays picked only while it is on view.
  useEffect(() => {
    if (selectedEdgeId && !visibleEdges.some((edge) => edge.id === selectedEdgeId)) setSelectedEdgeId(null);
  }, [selectedEdgeId, setSelectedEdgeId, visibleEdges]);

  // Picking a step or a frame (by pointer, keyboard focus or marquee) drops the picked connection.
  useEffect(() => {
    if (selectedNodeIds.length > 0 || selectedFrameId) setSelectedEdgeId(null);
  }, [selectedFrameId, selectedNodeIds, setSelectedEdgeId]);

  const clearAllSelection = useCallback(() => {
    releaseKeyboardSelection();
    clearNodeSelection();
    setSelectedEdgeId(null);
  }, [clearNodeSelection, releaseKeyboardSelection, setSelectedEdgeId]);

  const edgesInteractive =
    !presentationMode &&
    !isHandModeActive &&
    !connectingFrom &&
    !draggingNode &&
    !draggingFrame &&
    !resizingNode;

  // A connection that cannot be picked any more (hand tool, presentation, drawing a new one, dragging) is
  // not left picked and invisible, where Delete would still remove it.
  useEffect(() => {
    if (!edgesInteractive && selectedEdgeId) setSelectedEdgeId(null);
  }, [edgesInteractive, selectedEdgeId, setSelectedEdgeId]);

  const handleEdgeSelect = useCallback((edgeId: string) => {
    closeMenus();
    clearNodeSelection();
    setSelectedFrameId(null);
    setSelectedEdgeId(edgeId);
  }, [clearNodeSelection, closeMenus, setSelectedEdgeId, setSelectedFrameId]);

  const handleEdgeContextMenu = useCallback((edgeId: string, event: React.MouseEvent) => {
    closeMenus();
    clearNodeSelection();
    setSelectedFrameId(null);
    setSelectedEdgeId(edgeId);
    setEdgeContextMenu({ x: event.clientX, y: event.clientY, edgeId });
  }, [clearNodeSelection, closeMenus, setEdgeContextMenu, setSelectedEdgeId, setSelectedFrameId]);

  // Any press on the canvas that is not on a connection drops the picked connection (capture phase: steps
  // and frames stop the bubbling of their own presses).
  const handleMouseDownCapture = useCallback((event: React.MouseEvent) => {
    if ((event.target as Element | null)?.closest?.("[data-edge-hit]")) return;
    setSelectedEdgeId(null);
  }, [setSelectedEdgeId]);

  // Closing the menu that created a frame gives focus back to the step it was opened on; that focus must not
  // turn into a step selection and drop the frame that was just selected.
  // It is the step that had focus when the menu opened, and only its first focus is ignored; the next key or
  // press anywhere ends the exception (no clock to outlast).
  const frameJustCreatedRef = useRef<string | null>(null);
  const frameJustCreatedCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => frameJustCreatedCleanupRef.current?.(), []);

  const handleCreateFrameSelection = useCallback((nodeIds: string[]) => {
    const scope = Array.from(new Set(nodeIds)).filter((nodeId) => Boolean(visibleNodes[nodeId] && nodePositions[nodeId]));
    if (scope.length === 0) return null;
    const frameId = onCreateFrameFromSelection(scope);
    if (frameId) {
      clearNodeSelection();
      setSelectedFrameId(frameId);
      const focusOwner = getStepOwningFocus(canvasRef.current, menuReturnFocusRef.current);
      frameJustCreatedCleanupRef.current?.();
      if (focusOwner) {
        frameJustCreatedRef.current = focusOwner;
        const end = () => {
          frameJustCreatedRef.current = null;
          window.removeEventListener("keydown", end, true);
          window.removeEventListener("pointerdown", end, true);
          frameJustCreatedCleanupRef.current = null;
        };
        window.addEventListener("keydown", end, true);
        window.addEventListener("pointerdown", end, true);
        frameJustCreatedCleanupRef.current = end;
      }
    }
    return frameId;
  }, [canvasRef, clearNodeSelection, nodePositions, onCreateFrameFromSelection, setSelectedFrameId, visibleNodes]);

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
    getMinNodeWidth: getDrawnMinNodeWidth,
    // A step with a stored height is drawn at least as tall as its base height (CanvasNodesLayer minHeight).
    getMinNodeHeight: getNodeHeight,
    rectanglesOverlap,
    addEdge: dropConnection,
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
    // A pointer selection ends the one built with the keyboard.
    releaseKeyboardSelection();
    if (event.shiftKey) {
      if (selectedNodeIds.includes(nodeId)) {
        setNodeSelection(selectedNodeIds.filter((currentNodeId) => currentNodeId !== nodeId));
      } else {
        setNodeSelection([...selectedNodeIds, nodeId]);
      }
    } else {
      setNodeSelection([nodeId]);
    }
  }, [closeMenus, releaseKeyboardSelection, selectedNodeIds, setNodeSelection]);

  // Keyboard focus on a step that is not selected: it becomes the selection, unless the selection was built
  // with Shift+Space or Ctrl/⌘+A (then Tab only moves focus and the selection stays).
  const handleNodeKeyboardFocus = useCallback((nodeId: string) => {
    if (frameJustCreatedRef.current === nodeId) {
      frameJustCreatedCleanupRef.current?.();
      return;
    }
    if (selectOnKeyboardFocus(nodeId)) closeMenus();
  }, [closeMenus, selectOnKeyboardFocus]);

  // Keyboard path of Shift+click and the marquee.
  const toggleStepSelection = useCallback((nodeId: string) => {
    const node = visibleNodes[nodeId];
    if (!node || presentationMode) return;
    const result = toggleKeyboardSelection(nodeId);
    if (!result) return;
    const name = getStepDisplayName(node);
    if (result.change === "pinned") announce(t("canvas.selection.pinned", { name }));
    else if (result.change === "added") announce(tp("canvas.selection.added", result.count, { name }));
    else if (result.count === 0) announce(t("canvas.selection.removedNone", { name }));
    else announce(tp("canvas.selection.removed", result.count, { name }));
  }, [announce, presentationMode, toggleKeyboardSelection, visibleNodes]);

  const selectAllSteps = useCallback(() => {
    if (presentationMode) return;
    const count = selectAllWithKeyboard();
    if (count > 0) announce(tp("canvas.selection.all", count));
  }, [announce, presentationMode, selectAllWithKeyboard]);

  /** The steps and frames of this page, measured now, for the shared placement rule. */
  const collectPage = useCallback((type: NodeType) =>
    collectPlacementPage({
      nodes: visibleNodes,
      pageId: currentPageId,
      nodePositions,
      nodeSizes,
      frames,
      emptyPagePosition: firstStepPosition(type),
    }),
  [currentPageId, frames, nodePositions, nodeSizes, visibleNodes]);

  // «+» of a step and the step menu's «Crear gráfica» / «Ver tabla»: right of the source step, down its
  // column to the first free place. A step without an input port (a source) starts a new flow below.
  // The caller connects the new step.
  const handleAddDownstreamFrom = useCallback((
    sourceNodeId: string,
    type: NodeType,
    config?: Partial<NodeConfig>
  ) => {
    const position = placeStep({
      page: collectPage(type),
      size: newStepSize(type),
      inputIds: getInputPortCount(type) > 0 ? [sourceNodeId] : [],
    });
    return onAddNode(type, position, config);
  }, [collectPage, onAddNode]);

  // «A» menu and one-letter shortcuts: they keep their point, but never land on another step.
  const handleAddNodeAtFreePoint = useCallback((
    type: NodeType,
    position?: { x: number; y: number },
    config?: Partial<NodeConfig>
  ) => {
    if (!position) return onAddNode(type, undefined, config);
    const placed = placeStep({ page: collectPage(type), size: newStepSize(type), preferredPoint: position });
    return onAddNode(type, placed, config);
  }, [collectPage, onAddNode]);

  const moveSelection = useCallback((dx: number, dy: number, nodeIds?: string[]) => {
    for (const nodeId of nodeIds ?? getSelectionScope()) {
      const position = nodePositions[nodeId];
      if (position) onNodeMove(nodeId, position.x + dx, position.y + dy);
    }
  }, [getSelectionScope, nodePositions, onNodeMove]);

  // Keyboard path of the resize handles (Alt+Shift+arrows): the top-left corner stays and the step never
  // goes under the minimum of its type. The height floor is the base height of the type, the one CanvasApp
  // already restores when a stored height is lower.
  const resizeAnnounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (resizeAnnounceTimerRef.current) clearTimeout(resizeAnnounceTimerRef.current);
  }, []);

  const resizeStepBy = useCallback((nodeId: string, dWidth: number, dHeight: number) => {
    const node = visibleNodes[nodeId];
    if (!node || presentationMode) return;
    const element = canvasRef.current?.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`);
    // A collapsed step is drawn as its header only (its stored height comes back on expanding): there is no
    // height to change from the keyboard, and saying one would describe a box that is not on screen.
    if (dHeight !== 0 && element?.getAttribute("data-collapsed") === "true") return;
    const stored = nodeSizes[nodeId];
    const current = {
      // A width stored under 300 (the mouse allows 260) is still drawn 300 wide: start from what shows.
      width: Math.max(stored?.width ?? (element?.offsetWidth || getNodeWidth(node.type)), DRAWN_MIN_NODE_WIDTH),
      height: stored?.height ?? (element?.offsetHeight || getNodeHeight(node.type)),
    };
    const next = resizeNodeBy({
      size: current,
      dWidth,
      dHeight,
      minWidth: getDrawnMinNodeWidth(node.type),
      minHeight: getNodeHeight(node.type),
    });
    const name = getStepDisplayName(node);
    let message: string;
    // A step can already be under the minimum (one that fits its content); then it says the size it has.
    if (dWidth < 0 && next.width >= current.width) {
      message = t("canvas.resize.minWidth", { name, width: Math.min(next.width, current.width) });
    } else if (dHeight < 0 && next.height >= current.height) {
      message = t("canvas.resize.minHeight", { name, height: Math.min(next.height, current.height) });
    } else {
      onNodeResize(nodeId, next);
      message = t("canvas.resize.changed", { name, width: next.width, height: next.height });
    }
    if (resizeAnnounceTimerRef.current) clearTimeout(resizeAnnounceTimerRef.current);
    resizeAnnounceTimerRef.current = setTimeout(() => announce(message), RESIZE_ANNOUNCE_DELAY_MS);
  }, [announce, canvasRef, nodeSizes, onNodeResize, presentationMode, visibleNodes]);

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
    onAddNode: handleAddNodeAtFreePoint,
    closeMenus,
    clearSelection: clearAllSelection,
    selectedEdgeId,
    onDeleteEdge: removeConnection,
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
    resizeStep: resizeStepBy,
    toggleStepSelection,
    selectAllSteps,
    isKeyboardSelectionKept,
  });

  const nodesArray = Object.entries(visibleNodes);
  const {
    nodeContextMenuTitle,
    nodeContextMenuItems,
    frameContextMenuTitle,
    frameContextMenuItems,
    edgeContextMenuTitle,
    edgeContextMenuItems,
  } = useCanvasContextMenus({
    nodeContextMenuNodeId: nodeContextMenu?.nodeId ?? null,
    nodeContextMenuView: nodeContextMenu?.view === "connect" ? "connect" : "actions",
    connectTargets,
    onOpenConnectView: openConnectView,
    onConnect: connectSteps,
    frameContextMenuFrameId: frameContextMenu?.frameId ?? null,
    edgeContextMenuEdgeId: edgeContextMenu?.edgeId ?? null,
    edges: visibleEdges,
    onRemoveEdge: removeConnection,
    visibleNodes,
    nodePositions,
    getSelectionScope,
    handleDuplicateSelection,
    handleCopySelection,
    addDownstreamNode: handleAddDownstreamFrom,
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
      onMouseDownCapture={handleMouseDownCapture}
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
          interactive={edgesInteractive}
          selectedEdgeId={selectedEdgeId}
          onEdgeSelect={handleEdgeSelect}
          onEdgeContextMenu={handleEdgeContextMenu}
          hitHost={edgeHitHost}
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

        {/* The hit paths of the connections go here: after the frames, so a frame does not cover them. */}
        <div ref={setEdgeHitHost} />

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
          onNodeKeyboardFocus={handleNodeKeyboardFocus}
          onDeleteNode={(nodeId) => handleDeleteNodes(getSelectionScope(nodeId))}
          onCopyNode={(nodeId) => handleCopySelection(getSelectionScope(nodeId))}
          onDuplicateNode={(nodeId) => {
            handleDuplicateSelection(getSelectionScope(nodeId));
          }}
          onAddDownstreamNode={handleAddDownstreamFrom}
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
        edgeContextMenu={edgeContextMenu}
        nodeContextMenuView={nodeContextMenu?.view === "connect" ? "connect" : "actions"}
        nodeContextMenuTitle={nodeContextMenuTitle}
        nodeContextMenuItems={nodeContextMenuItems}
        frameContextMenuTitle={frameContextMenuTitle}
        frameContextMenuItems={frameContextMenuItems}
        edgeContextMenuTitle={edgeContextMenuTitle}
        edgeContextMenuItems={edgeContextMenuItems}
        nodeGroups={CONTEXT_MENU_NODE_GROUPS}
        onAddNode={canvasContextMenu?.avoidOverlap ? handleAddNodeAtFreePoint : onAddNode}
        onCloseMenus={closeMenus}
      />

      {linkNotice ? (
        <p
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-md bg-surface px-3 py-1 text-xs text-success-ink shadow-sm"
        >
          {linkNotice.text}
        </p>
      ) : null}
      <p role="status" aria-live="polite" className="sr-only"><span key={announcement.token}>{announcement.text}</span></p>
    </div>
  );
}
