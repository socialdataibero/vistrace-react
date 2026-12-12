"use client";

import React, { useEffect, useCallback, useRef, useState } from "react";
import { useDuckDB } from "@/hooks/useDuckDB";
import { canvasStoreApi, useCanvasStore } from "@/stores/canvasStore";
import { useDataStore } from "@/stores/dataStore";
import { useUIStore } from "@/stores/uiStore";
import { useDagStore, dagStoreApi } from "@/stores/dagStore";
import InfiniteCanvas from "./InfiniteCanvas";
import Toolbar from "./Toolbar";
import CanvasSidebar, { useSidebarCollapsed } from "./CanvasSidebar";
import DataPanel from "@/components/panels/DataPanel";
import StylePanel from "@/components/panels/StylePanel";
import TitleCard from "@/components/panels/TitleCard";
import AIPanel, { type AIAssistantStatus } from "@/components/panels/AIPanel";
import PagesPanel from "@/components/panels/PagesPanel";
import ShortcutsModal from "@/components/ui/ShortcutsModal";
import SaveStatusIndicator, { ConnectionNotice } from "@/components/ui/SaveStatusIndicator";
import Tooltip from "@/components/ui/Tooltip";
import UserMenu from "@/components/auth/UserMenu";
import HelpCenter, { HelpButton } from "@/components/help/HelpCenter";
import EmptyCanvasHint from "@/components/help/EmptyCanvasHint";
import Dialog from "@/components/ui/Dialog";
import { NodeConfig, NodeType, FromConfig } from "@/types/nodes";
import { CanvasFrame } from "@/types/canvas";
import { buildDeletedPagesState, buildDuplicatedPageState } from "@/lib/canvasPages";
import {
  buildFirstNodeVerticalPosition,
  collectPlacementPage,
  newStepSize,
  placeStep,
} from "@/lib/canvasPlacement";
import {
  buildFrameBoundsFromNodeRects,
  getBaseCanvasNodeHeight,
  getCanvasNodeHeight,
  getCanvasNodeWidth,
  getLiveCanvasNodeRect,
  normalizeFrameMembership,
} from "@/lib/canvasLayout";
import { getDefaultNodeConfig } from "@/lib/nodeConfig";
import { getNodeKindLabel } from "@/lib/nodeKinds";
import { getInputPortCount } from "@/lib/inputPorts";
import { getStepDisplayName } from "@/lib/stepDisplayName";
import {
  buildPersistedAppState,
  readPersistedSnapshots,
  parsePersistedAppState,
  PersistedAppState,
} from "@/lib/persistence";
import { fetchRemoteCanvasState, saveRemoteCanvasState } from "@/db/canvasState";
import { createShare } from "@/db/shares";
import { clearHydratedNodeExecution, hasReferencedSampleData } from "@/lib/canvasAIHelpers";
import { humanizeError, humanizeShareError } from "@/lib/errorMessages";
import { copyText } from "@/lib/clipboard";
import { useCanvasHistory } from "@/hooks/useCanvasHistory";
import { presentationExitUrl, useCanvasPresentation } from "@/hooks/useCanvasPresentation";
import { useVistraceIO } from "@/hooks/useVistraceIO";
import { useMapFlowCreation } from "@/hooks/useMapFlowCreation";
import { useAIPlanOrchestration } from "@/hooks/useAIPlanOrchestration";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useSaveStatus } from "@/hooks/useSaveStatus";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { useIberoAnalysisTitle } from "@/hooks/useIberoAnalysisTitle";
import type { CanvasRevealRequest } from "@/hooks/useCanvasViewport";
import { v4 as uuidv4 } from "uuid";
import IberoPublishDialog from "@/components/panels/IberoPublishDialog";
import { replaceIberoPages } from "@/lib/iberoCanvas";
import { iberoWorkspace, useIberoStore } from "@/stores/iberoStore";
import { FiUploadCloud } from "react-icons/fi";
import { t } from "@/i18n";
import { displayCanvasTitle } from "@/i18n/display";
import { formatDateTime } from "@/i18n/format";

/** How long after opening a version its own layout follow-ups (frame bounds, step heights) are not counted as edits. */
const VERSION_SETTLE_MS = 800;

function isMacPlatform() {
  return typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);
}

/** Content of a saved state, ignoring when it was saved and the execution results of its steps. */
function contentSignature(state: PersistedAppState): string {
  return JSON.stringify({
    ...state,
    savedAt: "",
    dag: { ...state.dag, nodes: clearHydratedNodeExecution(state.dag?.nodes ?? {}) },
  });
}

/**
 * The state exactly as the live analysis reads back (buildRemoteSaveState) right after `state` is applied:
 * same normalization as applyPersistedState, so a stored version and the live content compare equal.
 */
function appliedState(state: PersistedAppState): PersistedAppState {
  const nodes = clearHydratedNodeExecution(state.dag.nodes);
  const nodeSizes = state.nodeSizes ?? {};
  return buildPersistedAppState({
    nodePositions: state.nodePositions,
    nodeSizes,
    frames: normalizeFrameMembership(state.frames ?? [], nodes, state.nodePositions, nodeSizes),
    canvas: {
      id: state.canvas.id,
      title: state.canvas.title,
      pages: state.canvas.pages,
      currentPageId: state.canvas.currentPageId,
      focusMode: state.canvas.focusMode,
    },
    dag: { nodes, edges: state.dag.edges },
  });
}

/** Content without layout measurements (positions, step sizes, frame bounds). */
function structureSignature(state: PersistedAppState): string {
  return contentSignature({
    ...state,
    nodePositions: {},
    nodeSizes: {},
    frames: (state.frames ?? []).map((frame) => ({ ...frame, x: 0, y: 0, width: 0, height: 0 })),
  });
}

function storedSignature(data: string): string | null {
  const parsed = parsePersistedAppState(data);
  return parsed ? contentSignature(appliedState(parsed)) : null;
}

interface VersionBaseline {
  /** Signature of the version's own content, as it reads back once applied. */
  full: string;
  structure: string;
}

function versionBaseline(state: PersistedAppState): VersionBaseline {
  return { full: contentSignature(state), structure: structureSignature(state) };
}

/**
 * Where the first step of a page with no step and no frame goes (unchanged): FIRST_NODE_X, vertically centred
 * in the window. The placement rule returns it as the page's empty position.
 */
function firstStepPosition(type: NodeType) {
  return buildFirstNodeVerticalPosition({
    surfaceHeight: typeof window !== "undefined" ? window.innerHeight : 900,
    nodeHeight: getCanvasNodeHeight(type, "", {}),
  });
}

function focusCanvas() {
  document.getElementById("lienzo")?.focus({ preventScroll: true });
}

export default function CanvasApp({ guestSnapshot = null }: { guestSnapshot?: PersistedAppState | null } = {}) {
  const isGuest = Boolean(guestSnapshot);
  const { ready, loading, error } = useDuckDB({ skip: isGuest });
  const canvasId = useCanvasStore((s) => s.id);
  const title = useCanvasStore((s) => s.title);
  const pages = useCanvasStore((s) => s.pages);
  const focusMode = useCanvasStore((s) => s.focusMode);
  const toggleFocusMode = useCanvasStore((s) => s.toggleFocusMode);
  const shortcutsModalOpen = useUIStore((s) => s.shortcutsModalOpen);
  const toggleShortcutsModal = useUIStore((s) => s.toggleShortcutsModal);
  const setSelectedNode = useUIStore((s) => s.setSelectedNode);
  const selectedNodeId = useUIStore((s) => s.selectedNodeId);
  const dataPanelOpen = useUIStore((s) => s.dataPanelOpen);
  const toggleDataPanel = useUIStore((s) => s.toggleDataPanel);
  const stylePanelOpen = useUIStore((s) => s.stylePanelOpen);
  const aiPanelOpen = useUIStore((s) => s.aiPanelOpen);
  const tables = useDataStore((s) => s.tables);
  const uploadFile = useDataStore((s) => s.uploadFile);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const addNode = useDagStore((s) => s.addNode);
  const nodes = useDagStore((s) => s.nodes);
  const edges = useDagStore((s) => s.edges);

  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>({});
  const [nodeSizes, setNodeSizes] = useState<Record<string, { width: number; height: number }>>({});
  const [frames, setFrames] = useState<CanvasFrame[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ title: string; message: string; type?: "info" | "error" | "warning" } | null>(null);
  const sampleDataRestoreAttemptedRef = useRef(false);
  const framesRef = useRef<CanvasFrame[]>([]);
  const handoffRawRef = useRef<string | null>(null);
  const iberoContext = useIberoStore((s) => s.context);
  const workspace = iberoWorkspace(iberoContext);
  const [iberoPublishOpen, setIberoPublishOpen] = useState(false);
  const [iberoSavedAt, setIberoSavedAt] = useState<number | null>(null);
  /** Saved version currently open. UI-only: never persisted, never in the stores. */
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  /** Until when layout-only updates after opening a version are its own settling, not an edit. */
  const versionSettleUntilRef = useRef(0);
  /** Content of the version currently open, taken from the version itself (see the "Viendo versión" effect). */
  const versionBaselineRef = useRef<VersionBaseline | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed, sidebarOverlay] = useSidebarCollapsed();
  /** Where keyboard focus goes after the next commit, when an action unmounts the focused control. */
  const pendingFocusRef = useRef<(() => HTMLElement | null) | null>(null);
  const focusExitRef = useRef<HTMLButtonElement>(null);
  /** Last step added, for the canvas to bring into view (a new token per added step). UI-only. */
  const [revealRequest, setRevealRequest] = useState<CanvasRevealRequest | null>(null);
  const revealTokenRef = useRef(0);
  /** Polite announcement of the step added from the bottom toolbar; the token re-announces a repeated text. */
  const [toolbarAnnouncement, setToolbarAnnouncement] = useState<{ token: number; text: string } | null>(null);

  /**
   * Asks the canvas to bring a step into view once it renders (`select` also makes it the single selected
   * step). Every way of adding steps calls this; each call gets a new token, applied once. Returns the token.
   */
  const requestReveal = useCallback((nodeId: string, options?: { select?: boolean }) => {
    revealTokenRef.current += 1;
    const token = revealTokenRef.current;
    setRevealRequest({ nodeId, token, select: options?.select });
    return token;
  }, []);

  /** Polite announcement of a step added from the bottom toolbar or the data panel. */
  const announceStepAdded = useCallback((token: number, type: NodeType, config?: Partial<NodeConfig>) => {
    setToolbarAnnouncement({ token, text: t("toolbar.stepAdded", { label: getNodeKindLabel(type, config) }) });
  }, []);

  useEffect(() => {
    framesRef.current = frames;
  }, [frames]);

  useEffect(() => {
    const nextPositionUpdates: Record<string, { x: number; y: number }> = {};

    setNodeSizes((prev) => {
      let changed = false;
      const next = { ...prev };

      for (const [nodeId, node] of Object.entries(nodes)) {
        const minHeight = getBaseCanvasNodeHeight(node.type);
        const currentSize = prev[nodeId];
        const currentHeight = currentSize?.height ?? minHeight;
        if (currentHeight >= minHeight) continue;

        next[nodeId] = {
          width: currentSize?.width ?? getCanvasNodeWidth(node.type),
          height: minHeight,
        };

        const currentPosition = nodePositions[nodeId];
        if (currentPosition) {
          nextPositionUpdates[nodeId] = {
            x: currentPosition.x,
            y: Math.round(currentPosition.y - (minHeight - currentHeight) / 2),
          };
        }
        changed = true;
      }

      return changed ? next : prev;
    });

    if (Object.keys(nextPositionUpdates).length > 0) {
      setNodePositions((prev) => ({
        ...prev,
        ...nextPositionUpdates,
      }));
    }
  }, [nodePositions, nodes]);

  const buildCurrentPersistedState = useCallback(() => buildPersistedAppState({
    nodePositions,
    nodeSizes,
    frames,
    canvas: {
      id: canvasId,
      title,
      pages,
      currentPageId,
      focusMode,
    },
    dag: {
      nodes,
      edges,
    },
  }), [canvasId, currentPageId, edges, focusMode, frames, nodePositions, nodeSizes, nodes, pages, title]);

  const buildRemoteSaveState = useCallback(() => buildPersistedAppState({
    nodePositions,
    nodeSizes,
    frames,
    canvas: {
      id: canvasId,
      title,
      pages,
      currentPageId,
      focusMode,
    },
    dag: {
      nodes: clearHydratedNodeExecution(nodes),
      edges,
    },
  }), [canvasId, currentPageId, edges, focusMode, frames, nodePositions, nodeSizes, nodes, pages, title]);

  const persistCanvasStateNow = useCallback(() => {
    if (!hydrated || isGuest) return;
    void saveRemoteCanvasState(buildRemoteSaveState(), workspace).catch((err) => {
      console.warn("[persist] Failed to save canvas:", err);
    });
  }, [hydrated, isGuest, buildRemoteSaveState, workspace]);

  useEffect(() => {
    if (!hydrated || isGuest) return;
    const timeout = setTimeout(() => {
      void saveRemoteCanvasState(buildRemoteSaveState(), workspace).catch((err) => {
        console.warn("[persist] Canvas autosave failed:", err);
      });
    }, 1500);
    return () => clearTimeout(timeout);
  }, [hydrated, isGuest, buildRemoteSaveState, workspace]);

  const handleSaveSnapshot = useCallback((label?: string) => {
    const snapshotData = JSON.stringify(buildCurrentPersistedState());
    const store = canvasStoreApi.getState();
    store.saveSnapshot(snapshotData, label?.trim() || title);
    const saved = canvasStoreApi.getState().snapshots.at(-1);
    return saved?.id ?? null;
  }, [buildCurrentPersistedState, title]);

  const buildHistoryState = useCallback(() => ({
    ...buildPersistedAppState({
      nodePositions,
      nodeSizes,
      frames,
      canvas: {
        id: canvasId,
        title,
        pages,
        currentPageId,
        focusMode,
      },
      dag: {
        nodes: clearHydratedNodeExecution(nodes),
        edges,
      },
    }),
    savedAt: "history",
  }), [canvasId, currentPageId, edges, focusMode, frames, nodePositions, nodeSizes, nodes, pages, title]);

  const applyPersistedState = useCallback((state: PersistedAppState) => {
    sampleDataRestoreAttemptedRef.current = false;
    setNodePositions(state.nodePositions);
    setNodeSizes(state.nodeSizes ?? {});
    const restoredNodes = clearHydratedNodeExecution(state.dag.nodes);
    const restoredFrames = normalizeFrameMembership(
      state.frames ?? [],
      restoredNodes,
      state.nodePositions,
      state.nodeSizes ?? {}
    );
    setFrames(restoredFrames);
    canvasStoreApi.setState({
      id: state.canvas.id,
      title: state.canvas.title,
      pages: state.canvas.pages,
      currentPageId: state.canvas.currentPageId,
      focusMode: state.canvas.focusMode,
    });
    dagStoreApi.setState({
      nodes: restoredNodes,
      edges: state.dag.edges,
    });
    setSelectedNode(null);
  }, [setSelectedNode]);
  const applyGuestState = useCallback((state: PersistedAppState) => {
    setNodePositions(state.nodePositions);
    setNodeSizes(state.nodeSizes ?? {});
    const restoredNodes = state.dag.nodes;
    const restoredFrames = normalizeFrameMembership(
      state.frames ?? [],
      restoredNodes,
      state.nodePositions,
      state.nodeSizes ?? {}
    );
    setFrames(restoredFrames);
    canvasStoreApi.setState({
      id: state.canvas.id,
      title: state.canvas.title,
      pages: state.canvas.pages,
      currentPageId: state.canvas.currentPageId,
      focusMode: false,
    });
    dagStoreApi.setState({
      nodes: restoredNodes,
      edges: state.dag.edges,
    });
    setSelectedNode(null);
  }, [setSelectedNode]);

  const handleSharePage = useCallback(async () => {
    const liveNodes = dagStoreApi.getState().nodes;
    const pageNodeEntries = Object.entries(liveNodes).filter(
      ([, node]) => node.pageId === currentPageId
    );
    if (pageNodeEntries.length === 0) {
      setDialog({ type: "warning", title: t("shell.share.emptyTitle"), message: t("shell.share.emptyMessage") });
      return;
    }
    const pageNodeIds = new Set(pageNodeEntries.map(([id]) => id));
    const pageNodes = Object.fromEntries(pageNodeEntries);
    const pageEdges = edges.filter(
      (e) => pageNodeIds.has(e.fromNodeId) && pageNodeIds.has(e.toNodeId)
    );
    const pagePositions = Object.fromEntries(
      Object.entries(nodePositions).filter(([id]) => pageNodeIds.has(id))
    );
    const pageSizes = Object.fromEntries(
      Object.entries(nodeSizes).filter(([id]) => pageNodeIds.has(id))
    );
    const pageFrames = frames.filter((f) => f.pageId === currentPageId);
    const currentPage = pages.find((p) => p.id === currentPageId);

    const snapshot = buildPersistedAppState({
      nodePositions: pagePositions,
      nodeSizes: pageSizes,
      frames: pageFrames,
      canvas: {
        id: canvasId,
        title,
        pages: currentPage ? [{ ...currentPage, order: 0 }] : pages,
        currentPageId,
        focusMode: false,
      },
      dag: { nodes: pageNodes, edges: pageEdges },
    });

    try {
      const { url } = await createShare(snapshot);
      const copied = await copyText(url);
      setDialog({
        type: "info",
        title: t("shell.share.createdTitle"),
        message: t(copied ? "shell.share.createdMessageCopied" : "shell.share.createdMessageManual", { url }),
      });
    } catch (err) {
      setDialog({
        type: "error",
        title: t("shell.share.failedTitle"),
        message: humanizeShareError(err),
      });
    }
  }, [canvasId, currentPageId, edges, frames, nodePositions, nodeSizes, pages, title]);

  const handleSaveVersion = useCallback((label: string) => {
    const savedId = handleSaveSnapshot(label);
    // The version just saved is the one being viewed now; nothing is applied, so there is nothing to settle.
    versionBaselineRef.current = savedId ? versionBaseline(buildRemoteSaveState()) : null;
    versionSettleUntilRef.current = 0;
    setActiveVersionId(savedId);
  }, [buildRemoteSaveState, handleSaveSnapshot]);

  /** True when the current content is already stored: the version open and unchanged, or the newest version. */
  const isCurrentContentStored = useCallback(() => {
    const currentSignature = contentSignature(buildRemoteSaveState());
    const stored = canvasStoreApi.getState().snapshots;
    const openVersion = activeVersionId ? stored.find((entry) => entry.id === activeVersionId) : undefined;
    if (openVersion && versionBaselineRef.current?.full === currentSignature) return true;
    return [openVersion, stored.at(-1)].some(
      (entry) => entry !== undefined && storedSignature(entry.data) === currentSignature,
    );
  }, [activeVersionId, buildRemoteSaveState]);

  const handleRestoreSnapshot = useCallback(async (snapshotId: string) => {
    const snapshot = canvasStoreApi.getState().snapshots.find((entry) => entry.id === snapshotId);
    if (!snapshot) {
      setDialog({ type: "error", title: t("shell.versions.notFoundTitle"), message: t("shell.versions.notFoundMessage") });
      return;
    }

    const parsedState = parsePersistedAppState(snapshot.data);
    if (!parsedState) {
      setDialog({ type: "error", title: t("shell.versions.invalidTitle"), message: t("shell.versions.invalidMessage") });
      return;
    }

    // Keep a way back that survives a reload, but only when the current content is not already stored:
    // not the version open and unchanged, and not the newest saved version.
    if (!isCurrentContentStored()) {
      handleSaveSnapshot(
        t("shell.versions.beforeOpening", { label: displayCanvasTitle(snapshot.label?.trim() || parsedState.canvas.title) }),
      );
    }
    applyPersistedState(parsedState);
    // The baseline is the version's own content, never whatever renders while it settles.
    versionBaselineRef.current = versionBaseline(appliedState(parsedState));
    versionSettleUntilRef.current = Date.now() + VERSION_SETTLE_MS;
    setActiveVersionId(snapshot.id);
    await dagStoreApi.getState().executeAll();
  }, [applyPersistedState, handleSaveSnapshot, isCurrentContentStored]);

  const { undoCanvas, redoCanvas } = useCanvasHistory({
    hydrated,
    buildHistoryState,
    applyHistoryState: applyPersistedState,
    onAfterRestore: async () => {
      await dagStoreApi.getState().executeAll();
    },
  });

  const {
    presentationMode: derivedPresentationMode,
    presentationFrameId,
    sharedNodeIds,
    presentationTitle,
    showPresentationTitle,
  } = useCanvasPresentation({
    hydrated,
    currentPageId,
    pages,
    frames,
    nodes,
    setCurrentPage: (pageId) => canvasStoreApi.getState().setCurrentPage(pageId),
  });

  const presentationMode = derivedPresentationMode || isGuest;

  // A step without a given position starts a new flow below everything on the page (steps and frames), or
  // takes the first-step position on a page with no step and no frame. A given position is used as given.
  const handleAddNode = useCallback((type: NodeType, position?: { x: number; y: number }, initialConfig?: Partial<NodeConfig>, options?: { select?: boolean }) => {
    const config = { ...getDefaultNodeConfig(type), ...initialConfig } as NodeConfig;
    const nodeId = addNode(type, config, currentPageId);
    const pos = position ?? placeStep({
      page: collectPlacementPage({
        nodes,
        pageId: currentPageId,
        nodePositions,
        nodeSizes,
        frames,
        emptyPagePosition: firstStepPosition(type),
      }),
      size: newStepSize(type),
    });
    setNodePositions((prev) => ({ ...prev, [nodeId]: pos }));
    // The canvas pans to the new step when it lands outside the visible area.
    requestReveal(nodeId, options);
    return nodeId;
  }, [addNode, currentPageId, frames, nodePositions, nodeSizes, nodes, requestReveal]);

  // The canvas adds steps (F and C keys, the «+» of a step, the context menu, the empty-page card): same
  // selection and polite announcement as the toolbar ("and it was selected" has to be true), without moving
  // the focus.
  const handleCanvasAddNode = useCallback((type: NodeType, position?: { x: number; y: number }, initialConfig?: Partial<NodeConfig>) => {
    const nodeId = handleAddNode(type, position, initialConfig, { select: true });
    setSelectedNode(nodeId);
    announceStepAdded(revealTokenRef.current, type, initialConfig);
    return nodeId;
  }, [announceStepAdded, handleAddNode, setSelectedNode]);

  // Bottom toolbar: like the «+» of the selected step when the new type takes an input (to its right, connected
  // 50 ms later); otherwise, or with no selected step on this page, a new flow below.
  const handleAddToolbarNode = useCallback((type: NodeType, config?: Partial<NodeConfig>) => {
    const anchorId = selectedNodeId &&
      nodes[selectedNodeId]?.pageId === currentPageId &&
      nodePositions[selectedNodeId] &&
      getInputPortCount(type) > 0
      ? selectedNodeId
      : null;

    if (!anchorId) {
      return { nodeId: handleAddNode(type, undefined, config), connectedFrom: null };
    }

    const page = collectPlacementPage({
      nodes,
      pageId: currentPageId,
      nodePositions,
      nodeSizes,
      frames,
      emptyPagePosition: firstStepPosition(type),
    });
    const position = placeStep({ page, size: newStepSize(type), inputIds: [anchorId] });
    const nodeId = handleAddNode(type, position, config);
    setTimeout(() => dagStoreApi.getState().addEdge(anchorId, nodeId), 50);
    return { nodeId, connectedFrom: anchorId };
  }, [currentPageId, frames, handleAddNode, nodePositions, nodeSizes, nodes, selectedNodeId]);

  // Bottom toolbar: then the new step becomes the single selected step and is announced (with the step it was
  // connected to, when it was). Focus stays on the toolbar button so the person can keep adding.
  const handleToolbarAddStep = useCallback((type: NodeType, position?: { x: number; y: number }, config?: Partial<NodeConfig>) => {
    const { nodeId, connectedFrom } = position
      ? { nodeId: handleAddNode(type, position, config), connectedFrom: null }
      : handleAddToolbarNode(type, config);
    setSelectedNode(nodeId);
    const token = requestReveal(nodeId, { select: true });
    if (connectedFrom !== null) {
      setToolbarAnnouncement({
        token,
        text: t("toolbar.stepAddedConnected", {
          label: getNodeKindLabel(type, config),
          source: getStepDisplayName(dagStoreApi.getState().nodes[connectedFrom]),
        }),
      });
    } else {
      announceStepAdded(token, type, config);
    }
    return nodeId;
  }, [announceStepAdded, handleAddNode, handleAddToolbarNode, requestReveal, setSelectedNode]);

  // Undo/redo and other whole-state changes leave the opened version behind.
  const handleUndoCanvas = useCallback(() => {
    setActiveVersionId(null);
    return undoCanvas();
  }, [undoCanvas]);

  const handleRedoCanvas = useCallback(() => {
    setActiveVersionId(null);
    return redoCanvas();
  }, [redoCanvas]);

  const handleSelectPage = useCallback((pageId: string) => {
    canvasStoreApi.getState().setCurrentPage(pageId);
    setSelectedNode(null);
  }, [setSelectedNode]);

  const handleAddPage = useCallback(() => {
    const n = canvasStoreApi.getState().pages.length + 1;
    const pageId = canvasStoreApi.getState().addPage(t("shell.pages.defaultName", { n }));
    setSelectedNode(null);
    return pageId;
  }, [setSelectedNode]);

  const handleRenamePage = useCallback((pageId: string, name: string) => {
    canvasStoreApi.getState().renamePage(pageId, name);
  }, []);

  const handleDeletePages = useCallback((pageIds: string[]) => {
    const canvasState = canvasStoreApi.getState();
    const dagState = dagStoreApi.getState();
    const nextState = buildDeletedPagesState({
      pageIds,
      pages: canvasState.pages,
      currentPageId: canvasState.currentPageId,
      nodes: dagState.nodes,
      edges: dagState.edges,
      nodePositions,
      nodeSizes,
      frames,
      selectedNodeId,
    });

    if (!nextState) return;

    dagStoreApi.setState({
      nodes: nextState.nodes,
      edges: nextState.edges,
    });
    setNodePositions(nextState.nodePositions);
    setNodeSizes(nextState.nodeSizes);
    setFrames(nextState.frames);
    canvasStoreApi.setState({
      pages: nextState.pages,
      currentPageId: nextState.currentPageId,
    });

    if (nextState.shouldClearSelectedNode) {
      setSelectedNode(null);
    }
  }, [frames, nodePositions, nodeSizes, selectedNodeId, setSelectedNode]);

  const handleDuplicatePage = useCallback((pageId: string) => {
    const canvasState = canvasStoreApi.getState();
    const dagState = dagStoreApi.getState();
    const nextState = buildDuplicatedPageState({
      pageId,
      pages: canvasState.pages,
      nodes: dagState.nodes,
      edges: dagState.edges,
      nodePositions,
      nodeSizes,
      frames,
      generateId: uuidv4,
    });

    if (!nextState) return pageId;

    dagStoreApi.setState({
      nodes: nextState.nodes,
      edges: nextState.edges,
    });
    setNodePositions(nextState.nodePositions);
    setNodeSizes(nextState.nodeSizes);
    setFrames(nextState.frames);
    canvasStoreApi.setState({
      pages: nextState.pages,
      currentPageId: nextState.currentPageId,
    });

    setSelectedNode(null);
    setTimeout(() => {
      void dagStoreApi.getState().executeAll();
    }, 0);

    return nextState.newPageId;
  }, [frames, nodePositions, nodeSizes, setSelectedNode]);


  const {
    exportVistrace: handleExportVistrace,
    importVistrace,
  } = useVistraceIO({
    title,
    buildCurrentPersistedState,
    applyPersistedState,
    // Opening a copy replaces the whole analysis: keep the current content as a version first.
    onBeforeReplace: (file) => {
      if (!isCurrentContentStored()) handleSaveSnapshot(t("shell.versions.beforeImport", { file: file.name }));
    },
  });

  const handleImportVistrace = useCallback(async (file: File) => {
    await importVistrace(file);
    setActiveVersionId(null);
  }, [importVistrace]);

  const handleAddFromNode = useCallback((tableName: string) => {
    const config: FromConfig = { tableName, filters: [] };
    const nodeId = addNode("from", config, currentPageId);
    // A new flow below the page. A caller may use the callback of an older render:
    // read the steps, positions and frames now. The new step is in the store but not in `prev`.
    setNodePositions((prev) => {
      const page = collectPlacementPage({
        nodes: dagStoreApi.getState().nodes,
        pageId: currentPageId,
        nodePositions: prev,
        nodeSizes,
        frames: framesRef.current,
        emptyPagePosition: firstStepPosition("from"),
      });
      return { ...prev, [nodeId]: placeStep({ page, size: newStepSize("from") }) };
    });
    // Same as the bottom toolbar: the new source step is selected, brought into view and announced.
    // Focus stays on the data panel button.
    setSelectedNode(nodeId);
    announceStepAdded(requestReveal(nodeId, { select: true }), "from");
    setTimeout(() => dagStoreApi.getState().executeNode(nodeId), 100);
  }, [addNode, announceStepAdded, currentPageId, nodeSizes, requestReveal, setSelectedNode]);

  const handleCreateMapFlow = useMapFlowCreation({
    addNode,
    currentPageId,
    nodes,
    nodePositions,
    nodeSizes,
    frames,
    tables,
    setNodePositions,
    setSelectedNode,
    onError: (title, message) => setDialog({ type: "error", title, message }),
    onRevealNode: requestReveal,
  });

  const handleNodeMove = useCallback((nodeId: string, x: number, y: number) => {
    setNodePositions((prev) => ({ ...prev, [nodeId]: { x, y } }));
  }, []);

  const handleNodeResize = useCallback((
    nodeId: string,
    size: { width: number; height: number },
    position?: { x: number; y: number }
  ) => {
    setNodeSizes((prev) => ({ ...prev, [nodeId]: size }));
    if (position) {
      setNodePositions((prev) => ({ ...prev, [nodeId]: position }));
    }
  }, []);

  const createFrameFromNodeIds = useCallback((nodeIds: string[], name?: string) => {
    const scopedNodes = Array.from(new Set(nodeIds))
      .map((nodeId) => {
        const node = nodes[nodeId];
        if (!node || node.pageId !== currentPageId) return null;
        return getLiveCanvasNodeRect(node, nodeId, nodePositions, nodeSizes);
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

    if (scopedNodes.length === 0) return null;

    const scopedNodeIds = scopedNodes.map((entry) => entry.id);
    const bounds = buildFrameBoundsFromNodeRects(scopedNodes);
    if (!bounds) return null;
    const frameId = uuidv4();
    const nextFrame: CanvasFrame = {
      id: frameId,
      pageId: currentPageId,
      name: name || t("shell.frames.defaultName", { n: frames.filter((frame) => frame.pageId === currentPageId).length + 1 }),
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      nodeIds: scopedNodeIds,
    };

    setFrames((prev) => [...prev, nextFrame]);
    return frameId;
  }, [currentPageId, frames, nodePositions, nodeSizes, nodes]);

  const handleMoveFrame = useCallback((frameId: string, x: number, y: number) => {
    const currentFrame = framesRef.current.find((frame) => frame.id === frameId);
    if (!currentFrame) return;

    const nextX = Math.round(x);
    const nextY = Math.round(y);
    const deltaX = nextX - currentFrame.x;
    const deltaY = nextY - currentFrame.y;

    if (deltaX === 0 && deltaY === 0) return;

    setFrames((prev) => prev.map((frame) => (
      frame.id === frameId ? { ...frame, x: nextX, y: nextY } : frame
    )));

    if (currentFrame.nodeIds.length === 0) return;

    setNodePositions((prevPositions) => {
      const nextPositions = { ...prevPositions };
      for (const nodeId of currentFrame.nodeIds) {
        const current = prevPositions[nodeId];
        if (!current) continue;
        nextPositions[nodeId] = {
          x: Math.round(current.x + deltaX),
          y: Math.round(current.y + deltaY),
        };
      }
      return nextPositions;
    });
  }, []);

  const handleDeleteFrame = useCallback((frameId: string) => {
    setFrames((prev) => prev.filter((frame) => frame.id !== frameId));
  }, []);

  const handleRenameFrame = useCallback((frameId: string, name: string) => {
    setFrames((prev) => prev.map((frame) => (
      frame.id === frameId ? { ...frame, name: name.trim() || frame.name } : frame
    )));
  }, []);

  const handleDeleteNode = useCallback((nodeId: string) => {
    dagStoreApi.getState().removeNode(nodeId);
    setNodePositions((prev) => {
      const next = { ...prev };
      delete next[nodeId];
      return next;
    });
    setNodeSizes((prev) => {
      const next = { ...prev };
      delete next[nodeId];
      return next;
    });
    setFrames((prev) =>
      prev.map((frame) => ({
        ...frame,
        nodeIds: frame.nodeIds.filter((memberNodeId) => memberNodeId !== nodeId),
      }))
    );
  }, []);

  useEffect(() => {
    if (!hydrated || typeof document === "undefined" || frames.length === 0) return;

    const frameRequest = window.requestAnimationFrame(() => {
      setFrames((prev) => {
        let hasChanges = false;

        const nextFrames = prev.map((frame) => {
          const memberRects = frame.nodeIds
            .map((nodeId) => {
              const node = nodes[nodeId];
              if (!node || node.pageId !== frame.pageId) return null;
              return getLiveCanvasNodeRect(node, nodeId, nodePositions, nodeSizes);
            })
            .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

          const expectedBounds = buildFrameBoundsFromNodeRects(memberRects);
          if (!expectedBounds) return frame;

          if (
            expectedBounds.x === frame.x &&
            expectedBounds.y === frame.y &&
            expectedBounds.width === frame.width &&
            expectedBounds.height === frame.height
          ) {
            return frame;
          }

          hasChanges = true;
          return {
            ...frame,
            x: expectedBounds.x,
            y: expectedBounds.y,
            width: expectedBounds.width,
            height: expectedBounds.height,
          };
        });

        return hasChanges ? nextFrames : prev;
      });
    });

    return () => window.cancelAnimationFrame(frameRequest);
  }, [frames, hydrated, nodePositions, nodeSizes, nodes]);

  const applyAIPlan = useAIPlanOrchestration({
    addNode,
    currentPageId,
    nodePositions,
    nodeSizes,
    frames,
    selectedNodeId,
    tables,
    setNodePositions,
    setSelectedNode,
    onRevealNode: requestReveal,
  });

  useEffect(() => {
    if (hydrated) return;
    if (guestSnapshot) {
      applyGuestState(guestSnapshot);
      setHydrated(true);
      return;
    }

    const stored = sessionStorage.getItem("vistrace-handoff");
    if (stored) handoffRawRef.current = stored;
    const handoffRaw = handoffRawRef.current;

    let cancelled = false;
    void (async () => {
      let remote: PersistedAppState | null;
      try {
        remote = await fetchRemoteCanvasState(workspace);
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "No se pudo cargar el canvas. Intenta de nuevo.");
        return;
      }
      if (cancelled) return;
      const blankPageId = uuidv4();
      const blankState = buildPersistedAppState({
        nodePositions: {},
        nodeSizes: {},
        frames: [],
        canvas: {
          id: uuidv4(),
          title: "Untitled Canvas",
          pages: [{ id: blankPageId, name: "Page 1", order: 0 }],
          currentPageId: blankPageId,
          focusMode: false,
        },
        dag: { nodes: {}, edges: [] },
      });

      const handoffState = handoffRaw ? parsePersistedAppState(handoffRaw) : null;
      canvasStoreApi.setState({ snapshots: readPersistedSnapshots() });
      if (handoffState && remote) {
        applyPersistedState(replaceIberoPages(remote, handoffState));
      } else if (handoffState) {
        applyPersistedState(handoffState);
      } else {
        applyPersistedState(remote ?? blankState);
      }
      sessionStorage.removeItem("vistrace-handoff");
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, applyPersistedState, guestSnapshot, applyGuestState, workspace]);

  useEffect(() => {
    if (!hydrated || !ready || isGuest) return;
    if (sampleDataRestoreAttemptedRef.current) return;

    const currentNodes = dagStoreApi.getState().nodes;
    const sampleDataLoaded = tables.some((table) => table.name === "sample_data");
    if (!hasReferencedSampleData(currentNodes) || sampleDataLoaded) return;

    sampleDataRestoreAttemptedRef.current = true;
    void (async () => {
      try {
        const response = await fetch("/sample_data.csv", { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`No se pudo cargar sample_data.csv (${response.status})`);
        }

        const blob = await response.blob();
        await uploadFile(new File([blob], "sample_data.csv", { type: "text/csv" }));
      } catch (restoreError) {
        console.error("Failed to restore sample_data after hydration:", restoreError);
        sampleDataRestoreAttemptedRef.current = false;
        // Upload failures no longer replace the canvas (SDI-113), so tell the user the analysis is missing its data.
        setDialog({
          type: "error",
          title: "No se pudieron restaurar los datos de ejemplo",
          message: `Este análisis usa los datos de ejemplo y no se pudieron volver a cargar. ${
            restoreError instanceof Error ? restoreError.message : String(restoreError)
          }`,
        });
      }
    })();
  }, [hydrated, ready, tables, uploadFile, isGuest]);

  useEffect(() => {
    if (!hydrated || !ready || isGuest) return;
    void dagStoreApi.getState().executeAll();
  }, [hydrated, ready, isGuest, tables]);

  const saveStatus = useSaveStatus({
    enabled: hydrated && !isGuest,
    trigger: buildRemoteSaveState,
    onReconnect: persistCanvasStateNow,
  });
  useUnsavedChangesGuard({ enabled: hydrated && !isGuest, pending: saveStatus.unsaved, onFlush: persistCanvasStateNow });
  useIberoAnalysisTitle(hydrated, isGuest);

  // The "Viendo versión" badge goes away with the first change made after opening the version. Right after
  // opening, layout-only updates (frame bounds, minimum step heights) are the version settling and become part
  // of the baseline; a content change is an edit at any time and is never absorbed.
  useEffect(() => {
    if (!activeVersionId) {
      versionBaselineRef.current = null;
      return;
    }
    const baseline = versionBaselineRef.current;
    if (!baseline) return;
    const live = buildRemoteSaveState();
    const signature = contentSignature(live);
    if (signature === baseline.full) return;
    if (Date.now() < versionSettleUntilRef.current && structureSignature(live) === baseline.structure) {
      versionBaselineRef.current = { ...baseline, full: signature };
      return;
    }
    versionBaselineRef.current = null;
    setActiveVersionId(null);
  }, [activeVersionId, buildRemoteSaveState]);

  const showingLoadScreen = !loadError && (!hydrated || (loading && !ready && !isGuest));
  const displayTitle = displayCanvasTitle(title);
  useDocumentTitle(
    showingLoadScreen
      ? t("shell.app.loadingTitle")
      : isGuest
        ? t("shell.app.guestDocumentTitle", { title: displayTitle })
        : displayTitle,
  );

  const currentPage = pages.find((page) => page.id === currentPageId);
  const currentPageHasSteps = Object.values(nodes).some((node) => node.pageId === currentPageId);

  const chromeHidden = focusMode || presentationMode;

  // An action may unmount the control that had focus (the empty-page hint, the hidden chrome): put focus
  // somewhere useful instead of letting it fall to <body>.
  useEffect(() => {
    const resolve = pendingFocusRef.current;
    if (!resolve) return;
    pendingFocusRef.current = null;
    const target = resolve();
    target?.focus();
    if (!target || document.activeElement !== target) focusCanvas();
  });

  const chromeHiddenRef = useRef(chromeHidden);
  useEffect(() => {
    if (chromeHiddenRef.current === chromeHidden) return;
    chromeHiddenRef.current = chromeHidden;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (chromeHidden && focusMode && !presentationMode && focusExitRef.current) {
      focusExitRef.current.focus();
    } else {
      focusCanvas();
    }
  }, [chromeHidden, focusMode, presentationMode]);

  const handleOpenData = useCallback(() => {
    setSidebarCollapsed(false);
    if (!dataPanelOpen) toggleDataPanel();
    pendingFocusRef.current = () => document.getElementById("vt-data-heading");
  }, [dataPanelOpen, setSidebarCollapsed, toggleDataPanel]);

  const handleAddSourceStep = useCallback(() => {
    const nodeId = handleAddNode("from");
    announceStepAdded(revealTokenRef.current, "from");
    pendingFocusRef.current = () => document.querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`);
  }, [announceStepAdded, handleAddNode]);

  // AI assistant: AIPanel stays mounted and keeps the conversation; here only what is shown (UI state).
  const toggleAIPanel = useUIStore((s) => s.toggleAIPanel);
  const [aiMinimized, setAiMinimized] = useState(false);
  const [aiStatus, setAiStatus] = useState<AIAssistantStatus>("idle");
  const aiExpanded = aiPanelOpen && !aiMinimized;

  const handleToggleAI = useCallback(() => {
    if (aiExpanded) {
      toggleAIPanel();
      return;
    }
    if (!aiPanelOpen) toggleAIPanel();
    setAiMinimized(false);
    pendingFocusRef.current = () => document.querySelector<HTMLElement>("[data-vt-ai-input]");
  }, [aiExpanded, aiPanelOpen, toggleAIPanel]);

  const handleCloseAI = useCallback(() => {
    setAiMinimized(false);
    if (aiPanelOpen) toggleAIPanel();
    pendingFocusRef.current = () => document.querySelector<HTMLElement>('[data-toolbar-key="ai-assistant"]');
  }, [aiPanelOpen, toggleAIPanel]);

  const resetRootScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    // Scrolling a hidden control into view must never shift the whole app (fallback for engines without overflow: clip).
    const root = event.currentTarget;
    if (event.target !== root) return;
    if (root.scrollLeft !== 0) root.scrollLeft = 0;
    if (root.scrollTop !== 0) root.scrollTop = 0;
  }, []);

  const skipToCanvas = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    document.getElementById("lienzo")?.focus();
  }, []);

  if (loadError) {
    const human = humanizeError(loadError);
    return (
      <main className="flex h-screen items-center justify-center bg-surface-subtle text-ink">
        <div className="max-w-md rounded-xl border border-slate-200 bg-surface p-6 shadow-sm">
          <div role="alert">
            <h1 className="text-base font-semibold text-ink">{t("shell.app.loadErrorTitle")}</h1>
            <p className="mt-2 text-sm text-danger-ink">{human.title}</p>
            {human.hint ? <p className="mt-1 text-sm text-ink-muted">{human.hint}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-accent-strong px-4 py-2 text-sm text-white hover:bg-accent-strong-hover"
          >
            {t("shell.app.retry")}
          </button>
        </div>
      </main>
    );
  }

  if (showingLoadScreen) {
    return (
      <main className="flex h-screen w-screen items-center justify-center bg-surface-subtle">
        <div className="flex flex-col items-center gap-4">
          <div aria-hidden="true" className="h-10 w-10 animate-spin rounded-full border-4 border-accent-track border-t-accent-strong" />
          <p role="status" className="text-sm text-ink-muted">{t("shell.app.loading")}</p>
        </div>
      </main>
    );
  }

  if (error) {
    const human = humanizeError(error);
    return (
      <main className="flex h-screen w-screen items-center justify-center bg-surface-subtle">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <div role="alert">
            <h1 className="text-base font-semibold text-ink">{t("shell.app.initErrorTitle")}</h1>
            <p className="mt-2 text-sm text-danger-ink">{human.title}</p>
            {human.hint ? <p className="mt-1 text-sm text-ink-muted">{human.hint}</p> : null}
          </div>
          <details className="text-left text-xs text-ink-muted">
            <summary className="cursor-pointer">{t("common.errorDetails.technicalDetails")}</summary>
            <pre className="mt-1 whitespace-pre-wrap break-words">{human.raw}</pre>
          </details>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-accent-strong px-4 py-2 text-sm text-white hover:bg-accent-strong-hover"
          >
            {t("shell.app.retry")}
          </button>
        </div>
      </main>
    );
  }

  const iberoLinked = Boolean(currentPage?.iberoAnalysisId);
  const showEmptyHint = !isGuest && !chromeHidden && !currentPageHasSteps;

  return (
    <div
      className="vt-app relative h-screen w-screen overflow-hidden"
      data-sidebar={sidebarCollapsed ? "collapsed" : "open"}
      data-chrome={chromeHidden ? "hidden" : "visible"}
      data-sidebar-overlay={sidebarOverlay ? "true" : undefined}
      onScroll={resetRootScroll}
    >
      <a href="#lienzo" className="vt-skip-link" onClick={skipToCanvas}>
        {t("shell.app.skipToCanvas")}
      </a>

      {!chromeHidden && (
        <>
          <CanvasSidebar
            collapsed={sidebarCollapsed}
            onCollapsedChange={setSidebarCollapsed}
            overlay={sidebarOverlay}
            dataOpen={dataPanelOpen}
            renderTitle={({ trailing, compact }) => (
              <TitleCard
                compact={compact}
                trailing={trailing}
                onSaveSnapshot={handleSaveVersion}
                onRestoreSnapshot={(snapshotId) => { void handleRestoreSnapshot(snapshotId); }}
                onExportVistrace={handleExportVistrace}
                onImportVistrace={handleImportVistrace}
                onSharePage={handleSharePage}
                activeVersionId={activeVersionId}
                saveStatus={<SaveStatusIndicator status={saveStatus.status} />}
              />
            )}
            pages={
              <PagesPanel
                onSelectPage={handleSelectPage}
                onAddPage={handleAddPage}
                onRenamePage={handleRenamePage}
                onDeletePages={handleDeletePages}
                onDuplicatePage={handleDuplicatePage}
                className="min-h-0 flex-1"
              />
            }
            data={
              <DataPanel
                className="min-h-0 flex-1"
                onAddFromNode={handleAddFromNode}
                onCreateMapFlow={handleCreateMapFlow}
              />
            }
          />

          <section aria-label={t("shell.app.accountLabel")} className="vt-account">
            <div className="flex items-center gap-2">
              {iberoContext?.canPublish && !isGuest && (
                <Tooltip
                  label={t("shell.ibero.destination", {
                    organization: iberoContext.organizationName,
                    dataset: iberoContext.datasetTitle,
                  })}
                  mode="description"
                  placement="bottom"
                >
                  <button
                    type="button"
                    onClick={() => setIberoPublishOpen(true)}
                    className="flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium text-accent-ink shadow-md ring-1 ring-slate-200 transition hover:bg-accent-soft"
                  >
                    <FiUploadCloud size={15} aria-hidden="true" />
                    <span className="vt-hide-narrow">
                      {iberoLinked ? t("shell.ibero.update") : t("shell.ibero.save")}
                    </span>
                  </button>
                </Tooltip>
              )}
              <HelpButton />
              <UserMenu />
            </div>
            {iberoSavedAt !== null ? (
              <p role="status" className="rounded-md bg-surface px-2 py-0.5 text-xs text-success-ink shadow-sm">
                {t("shell.ibero.saved", { time: formatDateTime(iberoSavedAt, { timeStyle: "short" }) })}
              </p>
            ) : null}
          </section>

          <section aria-label={t("shell.app.toolsLabel")} className="vt-bottom-bar">
            <Toolbar
              onAddNode={handleToolbarAddStep}
              ai={{ pressed: aiExpanded, status: aiExpanded ? "idle" : aiStatus, onToggle: handleToggleAI }}
            />
            <p role="status" aria-live="polite" className="sr-only">
              {toolbarAnnouncement ? <span key={toolbarAnnouncement.token}>{toolbarAnnouncement.text}</span> : null}
            </p>
          </section>

          {stylePanelOpen && (
            <div className="vt-style-panel">
              <StylePanel />
            </div>
          )}
        </>
      )}

      {!isGuest && (
        <AIPanel
          onApplyPlan={applyAIPlan}
          open={aiPanelOpen && !chromeHidden}
          minimized={aiMinimized}
          onMinimizedChange={setAiMinimized}
          onClose={handleCloseAI}
          onStatusChange={setAiStatus}
        />
      )}

      {!isGuest && <ConnectionNotice status={saveStatus.status} reconnected={saveStatus.reconnected} />}

      {presentationMode && showPresentationTitle && presentationTitle && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center pt-4">
          <div className="rounded-full border border-white/80 bg-white/92 px-4 py-2 text-sm font-semibold text-ink-secondary shadow-lg backdrop-blur">
            {presentationTitle}
          </div>
        </div>
      )}

      {derivedPresentationMode && !isGuest && (
        <div className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2">
          <button
            type="button"
            onClick={() => window.location.assign(presentationExitUrl(window.location.href))}
            className="rounded-full bg-black/75 px-4 py-2 text-xs text-white backdrop-blur hover:bg-black/85"
          >
            {t("shell.app.presentationExit")}
          </button>
        </div>
      )}

      {focusMode && !presentationMode && (
        <div className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2">
          <button
            ref={focusExitRef}
            type="button"
            onClick={toggleFocusMode}
            aria-keyshortcuts={isMacPlatform() ? "Meta+." : "Control+."}
            className="rounded-full bg-black/75 px-4 py-2 text-xs text-white backdrop-blur hover:bg-black/85"
          >
            {t("shell.app.focusModeExit", { keys: isMacPlatform() ? "⌘+." : "Ctrl+." })}
          </button>
        </div>
      )}

      <main id="lienzo" tabIndex={-1} aria-label={t("shell.app.canvasLabel")} className="absolute inset-0">
        {chromeHidden ? <h1 className="sr-only">{displayTitle}</h1> : null}
        <InfiniteCanvas
          nodePositions={nodePositions}
          nodeSizes={nodeSizes}
          frames={frames}
          presentationMode={presentationMode}
          presentationFrameId={presentationFrameId}
          linkedNodeIds={sharedNodeIds}
          revealRequest={revealRequest}
          onNodeMove={handleNodeMove}
          onNodeResize={handleNodeResize}
          onDeleteNode={handleDeleteNode}
          onAddNode={handleCanvasAddNode}
          onCreateFrameFromSelection={createFrameFromNodeIds}
          onMoveFrame={handleMoveFrame}
          onDeleteFrame={handleDeleteFrame}
          onRenameFrame={handleRenameFrame}
          undoCanvas={handleUndoCanvas}
          redoCanvas={handleRedoCanvas}
          toggleFocusMode={toggleFocusMode}
          persistCanvasStateNow={persistCanvasStateNow}
        />
      </main>

      {showEmptyHint && (
        <EmptyCanvasHint
          onOpenData={handleOpenData}
          onAddSource={handleAddSourceStep}
          dataPanelOpen={dataPanelOpen && !sidebarCollapsed}
        />
      )}

      {shortcutsModalOpen && <ShortcutsModal onClose={toggleShortcutsModal} />}
      {iberoPublishOpen && (
        <IberoPublishDialog
          key={currentPageId}
          nodes={nodes}
          pages={pages}
          currentPageId={currentPageId}
          selectedNodeId={selectedNodeId}
          buildState={buildRemoteSaveState}
          onPublished={(analysisId) => {
            canvasStoreApi.setState({ pages: pages.map((page) => page.id === currentPageId ? { ...page, iberoAnalysisId: analysisId } : page) });
            setIberoSavedAt(Date.now());
          }}
          onClose={() => setIberoPublishOpen(false)}
        />
      )}
      {dialog && (
        <Dialog
          open={true}
          title={dialog.title}
          message={dialog.message}
          type={dialog.type}
          onClose={() => setDialog(null)}
        />
      )}
      <HelpCenter enableWelcome={!isGuest && !presentationMode} />
    </div>
  );
}
