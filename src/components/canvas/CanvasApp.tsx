"use client";

import { useEffect, useCallback, useRef, useState } from "react";
import { useDuckDB } from "@/hooks/useDuckDB";
import { canvasStoreApi, useCanvasStore } from "@/stores/canvasStore";
import { useDataStore } from "@/stores/dataStore";
import { useUIStore } from "@/stores/uiStore";
import { useDagStore, dagStoreApi } from "@/stores/dagStore";
import InfiniteCanvas from "./InfiniteCanvas";
import Toolbar from "./Toolbar";
import DataPanel from "@/components/panels/DataPanel";
import StylePanel from "@/components/panels/StylePanel";
import TitleCard from "@/components/panels/TitleCard";
import AIPanel from "@/components/panels/AIPanel";
import PageTabs from "@/components/panels/PageTabs";
import ShortcutsModal from "@/components/ui/ShortcutsModal";
import HelpGuideModal from "@/components/ui/HelpGuideModal";
import UserMenu from "@/components/auth/UserMenu";
import Dialog from "@/components/ui/Dialog";
import { NodeType, FromConfig, SQLConfig } from "@/types/nodes";
import { CanvasFrame } from "@/types/canvas";
import { buildDeletedPageState, buildDuplicatedPageState } from "@/lib/canvasPages";
import {
  buildCenteredDownstreamNodePosition,
  buildFirstNodeVerticalPosition,
  buildLaneDownstreamNodePosition,
  findPreferredAnchorNodeId,
  findAvailableNodePosition,
} from "@/lib/canvasPlacement";
import {
  buildFrameBoundsFromNodeRects,
  getBaseCanvasNodeHeight,
  getCanvasNodeHeight,
  getCanvasPlacementHeight,
  getCanvasNodeWidth,
  getLiveCanvasNodeRect,
  normalizeFrameMembership,
} from "@/lib/canvasLayout";
import { getDefaultNodeConfig } from "@/lib/nodeConfig";
import {
  buildPersistedAppState,
  readPersistedSnapshots,
  parsePersistedAppState,
  PersistedAppState,
} from "@/lib/persistence";
import { CanvasConflictError, fetchRemoteCanvasState, saveRemoteCanvasState } from "@/db/canvasState";
import { createShare } from "@/db/shares";
import { clearHydratedNodeExecution, hasReferencedSampleData } from "@/lib/canvasAIHelpers";
import { useCanvasHistory } from "@/hooks/useCanvasHistory";
import { useCanvasPresentation } from "@/hooks/useCanvasPresentation";
import { useVistraceIO } from "@/hooks/useVistraceIO";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useMapFlowCreation } from "@/hooks/useMapFlowCreation";
import { useAIPlanOrchestration } from "@/hooks/useAIPlanOrchestration";
import { v4 as uuidv4 } from "uuid";
import IberoPublishDialog from "@/components/panels/IberoPublishDialog";
import { remapSqlTables } from "@/lib/sqlTables";
import { markImportedCodeUntrusted } from "@/lib/importedCode";
import { replaceIberoPages } from "@/lib/iberoCanvas";
import { iberoWorkspace, useIberoStore } from "@/stores/iberoStore";
import { FiUploadCloud } from "react-icons/fi";

export default function CanvasApp({ guestSnapshot = null }: { guestSnapshot?: PersistedAppState | null } = {}) {
  const isGuest = Boolean(guestSnapshot);
  const { ready, loading, error } = useDuckDB({ skip: isGuest });
  const canvasId = useCanvasStore((s) => s.id);
  const title = useCanvasStore((s) => s.title);
  useDocumentTitle(title || "Lienzo sin título");
  const pages = useCanvasStore((s) => s.pages);
  const focusMode = useCanvasStore((s) => s.focusMode);
  const toggleFocusMode = useCanvasStore((s) => s.toggleFocusMode);
  const shortcutsModalOpen = useUIStore((s) => s.shortcutsModalOpen);
  const toggleShortcutsModal = useUIStore((s) => s.toggleShortcutsModal);
  const helpGuideOpen = useUIStore((s) => s.helpGuideOpen);
  const toggleHelpGuide = useUIStore((s) => s.toggleHelpGuide);
  const setSelectedNode = useUIStore((s) => s.setSelectedNode);
  const selectedNodeId = useUIStore((s) => s.selectedNodeId);
  const setDataPanelOpen = useUIStore((s) => s.setDataPanelOpen);
  const dataPanelOpen = useUIStore((s) => s.dataPanelOpen);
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
  const [initialResultNodeId, setInitialResultNodeId] = useState<string>();
  const [hydrated, setHydrated] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ title: string; message: string; type?: "info" | "error" | "warning" } | null>(null);
  const sampleDataRestoreAttemptedRef = useRef(false);
  const framesRef = useRef<CanvasFrame[]>([]);
  const handoffRawRef = useRef<string | null>(null);
  // After a conflict every further save would fail the same way and could hide the newer version, so saving stops until reload.
  const saveBlockedRef = useRef(false);
  const saveErrorShownRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const autosaveStartedRef = useRef(false);
  const lastQueuedSaveRef = useRef<{ fingerprint: string } | null>(null);
  const iberoContext = useIberoStore((s) => s.context);
  const workspace = iberoWorkspace(iberoContext);
  const [iberoPublishOpen, setIberoPublishOpen] = useState(false);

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

  const saveCanvas = useCallback((options?: { keepalive?: boolean }) => {
    if (saveBlockedRef.current) return;
    pendingSaveRef.current = false;
    const state = buildRemoteSaveState();
    const save = { fingerprint: JSON.stringify({ ...state, savedAt: "" }) };
    if (lastQueuedSaveRef.current?.fingerprint === save.fingerprint) return;
    lastQueuedSaveRef.current = save;
    void saveRemoteCanvasState(state, workspace, options).then(() => {
      saveErrorShownRef.current = false;
    }).catch((err) => {
      if (lastQueuedSaveRef.current === save) lastQueuedSaveRef.current = null;
      console.warn("[persist] Failed to save canvas:", err);
      if (err instanceof CanvasConflictError) saveBlockedRef.current = true;
      // One dialog per failure streak, not one per keystroke while the server is down.
      if (saveErrorShownRef.current && !(err instanceof CanvasConflictError)) return;
      saveErrorShownRef.current = true;
      setDialog({
        type: "error",
        title: err instanceof CanvasConflictError ? "El canvas cambió en otro lugar" : "No se pudo guardar el canvas",
        message: err instanceof CanvasConflictError
          ? err.message
          : `Tus últimos cambios no están guardados; se reintentará con el siguiente cambio. ${err instanceof Error ? err.message : String(err)}`,
      });
    });
  }, [buildRemoteSaveState, workspace]);

  const persistCanvasStateNow = useCallback(() => {
    if (!hydrated || isGuest) return;
    saveCanvas();
  }, [hydrated, isGuest, saveCanvas]);

  useEffect(() => {
    if (!hydrated || isGuest) return;
    if (!autosaveStartedRef.current) {
      autosaveStartedRef.current = true;
      // A plain load starts from the saved version. An imported handoff still needs to persist.
      if (!handoffRawRef.current) {
        lastQueuedSaveRef.current = { fingerprint: JSON.stringify({ ...buildRemoteSaveState(), savedAt: "" }) };
      }
    }
    pendingSaveRef.current = true;
    const timeout = setTimeout(() => saveCanvas(), 1500);
    // Closing or leaving the tab inside the debounce window would otherwise drop the last changes.
    const onPageHide = () => {
      if (pendingSaveRef.current) saveCanvas({ keepalive: true });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [buildRemoteSaveState, hydrated, isGuest, saveCanvas]);

  const handleSaveSnapshot = useCallback(() => {
    const snapshotData = JSON.stringify(buildCurrentPersistedState());
    canvasStoreApi.getState().saveSnapshot(snapshotData, title);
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
      setDialog({ type: "warning", title: "Nada que compartir", message: "Esta página no tiene nodos todavía." });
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
      await navigator.clipboard?.writeText(url).catch(() => {});
      setDialog({
        type: "info",
        title: "Enlace de solo lectura creado",
        message: `Copiado al portapapeles. Válido para un invitado único (24 h):\n\n${url}`,
      });
    } catch (err) {
      setDialog({
        type: "error",
        title: "No se pudo compartir",
        message: err instanceof Error ? err.message : "Error al crear el enlace",
      });
    }
  }, [canvasId, currentPageId, edges, frames, nodePositions, nodeSizes, pages, title]);

  const handleRestoreSnapshot = useCallback(async (snapshotId: string) => {
    const snapshot = canvasStoreApi.getState().snapshots.find((entry) => entry.id === snapshotId);
    if (!snapshot) {
      setDialog({ type: "error", title: "Versión no encontrada", message: "No se encontró la versión seleccionada." });
      return;
    }

    const parsedState = parsePersistedAppState(snapshot.data);
    if (!parsedState) {
      setDialog({ type: "error", title: "Formato inválido", message: "La versión guardada no tiene un formato válido." });
      return;
    }

    // Keep what was on screen as a version too, so restoring never loses work (SDI-139 usability: error prevention).
    canvasStoreApi.getState().saveSnapshot(JSON.stringify(buildCurrentPersistedState()), "Copia automática antes de restaurar");
    applyPersistedState(parsedState);
    await dagStoreApi.getState().executeAll();
  }, [applyPersistedState, buildCurrentPersistedState]);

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

  const handleAddNode = useCallback((type: NodeType, position?: { x: number; y: number }) => {
    const config = getDefaultNodeConfig(type);
    const nodeId = addNode(type, config, currentPageId);
    const pageNodes = Object.entries(nodes).filter(([, node]) => node.pageId === currentPageId);
    const pageNodeCount = pageNodes.length;
    const pageVisibleNodes = Object.fromEntries(pageNodes);
    const anchorNodeId = findPreferredAnchorNodeId({
      selectedNodeId,
      visibleNodes: pageVisibleNodes,
      nodePositions,
      nodeSizes,
      getNodeWidth: (nodeType) => getCanvasNodeWidth(nodeType as NodeType),
    });
    const anchorNode = anchorNodeId ? nodes[anchorNodeId] : undefined;
    const anchorNodePosition = anchorNodeId ? nodePositions[anchorNodeId] : undefined;
    const pos = position || (
      pageNodeCount === 0 && typeof window !== "undefined"
        ? buildFirstNodeVerticalPosition({
            surfaceHeight: window.innerHeight,
            nodeHeight: getCanvasNodeHeight(type, "", {}),
          })
        : anchorNode &&
            anchorNode.pageId === currentPageId &&
            anchorNodeId &&
            anchorNodePosition
          ? findAvailableNodePosition({
              type,
              preferredPosition: buildCenteredDownstreamNodePosition({
                sourcePosition: anchorNodePosition,
                sourceSize: {
                  width: nodeSizes[anchorNodeId]?.width ?? getCanvasNodeWidth(anchorNode.type),
                  height: nodeSizes[anchorNodeId]?.height ?? getCanvasNodeHeight(anchorNode.type, "", {}),
                },
                targetHeight: getCanvasPlacementHeight(type),
                targetType: type,
              }),
              visibleNodes: pageVisibleNodes,
              nodePositions,
              nodeSizes,
              getNodeWidth: (nodeType) => getCanvasNodeWidth(nodeType as NodeType),
              getNodeHeight: (nodeType) => getCanvasNodeHeight(nodeType as NodeType, "", {}),
            })
        : { x: 200 + Math.random() * 400, y: 200 + Math.random() * 300 }
    );
    setNodePositions((prev) => ({ ...prev, [nodeId]: pos }));
    return nodeId;
  }, [addNode, currentPageId, nodePositions, nodeSizes, nodes, selectedNodeId]);

  const handleAddToolbarNode = useCallback((type: NodeType) => {
    const pageNodes = Object.entries(nodes).filter(([, node]) => node.pageId === currentPageId);
    const pageVisibleNodes = Object.fromEntries(pageNodes);
    const anchorNodeId = findPreferredAnchorNodeId({
      selectedNodeId,
      visibleNodes: pageVisibleNodes,
      nodePositions,
      nodeSizes,
      getNodeWidth: (nodeType) => getCanvasNodeWidth(nodeType as NodeType),
    }) ?? undefined;

    if (!anchorNodeId) {
      return handleAddNode(type);
    }

    const anchorNode = nodes[anchorNodeId];
    const anchorNodePosition = nodePositions[anchorNodeId];
    if (!anchorNode || anchorNode.pageId !== currentPageId || !anchorNodePosition) {
      return handleAddNode(type);
    }

    const preferredPosition = findAvailableNodePosition({
      type,
      preferredPosition: buildLaneDownstreamNodePosition({
        sourcePosition: anchorNodePosition,
        sourceSize: {
          width: nodeSizes[anchorNodeId]?.width ?? getCanvasNodeWidth(anchorNode.type),
          height: nodeSizes[anchorNodeId]?.height ?? getCanvasNodeHeight(anchorNode.type, "", {}),
        },
      }),
      visibleNodes: pageVisibleNodes,
      nodePositions,
      nodeSizes,
      getNodeWidth: (nodeType) => getCanvasNodeWidth(nodeType as NodeType),
      getNodeHeight: (nodeType) => getCanvasNodeHeight(nodeType as NodeType, "", {}),
    });

    return handleAddNode(type, preferredPosition);
  }, [currentPageId, handleAddNode, nodePositions, nodeSizes, nodes, selectedNodeId]);

  const handleSelectPage = useCallback((pageId: string) => {
    canvasStoreApi.getState().setCurrentPage(pageId);
    setSelectedNode(null);
  }, [setSelectedNode]);

  const handleAddPage = useCallback(() => {
    const pageId = canvasStoreApi.getState().addPage();
    setSelectedNode(null);
    return pageId;
  }, [setSelectedNode]);

  const handleRenamePage = useCallback((pageId: string, name: string) => {
    canvasStoreApi.getState().renamePage(pageId, name);
  }, []);

  const handleDeletePage = useCallback((pageId: string) => {
    const canvasState = canvasStoreApi.getState();
    const dagState = dagStoreApi.getState();
    const nextState = buildDeletedPageState({
      pageId,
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
    importVistrace: handleImportVistrace,
  } = useVistraceIO({
    title,
    buildCurrentPersistedState,
    applyPersistedState,
  });

  const handleAddFromNode = useCallback((tableName: string) => {
    const config: FromConfig = { tableName, filters: [] };
    const nodeId = addNode("from", config, currentPageId);
    const pageNodeCount = Object.values(nodes).filter((node) => node.pageId === currentPageId).length;
    const pos = pageNodeCount === 0 && typeof window !== "undefined"
      ? buildFirstNodeVerticalPosition({
          surfaceHeight: window.innerHeight,
          nodeHeight: getCanvasNodeHeight("from", "", {}),
        })
      : { x: 200 + Math.random() * 400, y: 200 + Math.random() * 300 };
    setNodePositions((prev) => ({ ...prev, [nodeId]: pos }));
    setTimeout(() => dagStoreApi.getState().executeNode(nodeId), 100);
  }, [addNode, currentPageId, nodes]);

  const handleCreateMapFlow = useMapFlowCreation({
    addNode,
    currentPageId,
    nodes,
    nodePositions,
    nodeSizes,
    tables,
    setNodePositions,
    setSelectedNode,
    onError: (title, message) => setDialog({ type: "error", title, message }),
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
      name: name || `Frame ${frames.filter((frame) => frame.pageId === currentPageId).length + 1}`,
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
    selectedNodeId,
    tables,
    setNodePositions,
    setSelectedNode,
  });

  useEffect(() => {
    if (hydrated) return;
    if (guestSnapshot) {
      applyGuestState(markImportedCodeUntrusted(guestSnapshot));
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
          title: "Lienzo sin título",
          pages: [{ id: blankPageId, name: "Página 1", order: 0 }],
          currentPageId: blankPageId,
          focusMode: false,
        },
        dag: { nodes: {}, edges: [] },
      });

      // A canvas from Ibero Data may have been built by another editor of the organization.
      const parsedHandoff = handoffRaw ? parsePersistedAppState(handoffRaw) : null;
      const handoffState = parsedHandoff ? markImportedCodeUntrusted(parsedHandoff) : null;
      canvasStoreApi.setState({ snapshots: readPersistedSnapshots() });
      if (handoffState && remote) {
        applyPersistedState(replaceIberoPages(remote, handoffState));
      } else if (handoffState) {
        applyPersistedState(handoffState);
      } else {
        applyPersistedState(remote ?? blankState);
      }
      const resultNodeId = handoffState?.canvas.pages.find(
        (page) => page.id === handoffState.canvas.currentPageId
      )?.iberoResultNodeId;
      if (resultNodeId && window.matchMedia("(max-width: 860px)").matches) {
        setInitialResultNodeId(resultNodeId);
        setDataPanelOpen(false);
      }
      sessionStorage.removeItem("vistrace-handoff");
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, applyPersistedState, guestSnapshot, applyGuestState, setDataPanelOpen, workspace]);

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
        const table = await uploadFile(new File([blob], "sample_data.csv", { type: "text/csv" }));
        const { nodes: liveNodes, updateNodeConfig } = dagStoreApi.getState();
        if (table.name !== "sample_data") {
          for (const node of Object.values(liveNodes)) {
            if (node.type === "from" && (node.config as FromConfig).tableName.trim().toLowerCase() === "sample_data") {
              updateNodeConfig(node.id, { tableName: table.name }, { autoExecute: false });
            } else if (node.type === "sql") {
              const { query } = node.config as SQLConfig;
              const remapped = remapSqlTables(query, { sample_data: table.name });
              if (remapped !== query) updateNodeConfig(node.id, { query: remapped }, { autoExecute: false });
            }
          }
        }
        await dagStoreApi.getState().executeAll();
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

  if (loadError) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50 text-gray-900">
        <div className="max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <p role="alert" className="mb-4 text-red-600">{loadError}</p>
          <button onClick={() => window.location.reload()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700">Reintentar</button>
        </div>
      </div>
    );
  }

  if (!hydrated || (loading && !ready && !isGuest)) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
          <p className="text-sm text-gray-500">Cargando canvas...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="text-4xl">⚠️</div>
          <p role="alert" className="text-sm text-red-600">No se pudo cargar el catálogo: {error}</p>
          <button
            onClick={() => window.location.reload()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <main className="contents" aria-label="Lienzo">
      <InfiniteCanvas
        nodePositions={nodePositions}
        nodeSizes={nodeSizes}
        frames={frames}
        presentationMode={presentationMode}
        presentationFrameId={presentationFrameId}
        linkedNodeIds={sharedNodeIds}
        initialResultNodeId={initialResultNodeId}
        isGuest={isGuest}
        onNodeMove={handleNodeMove}
        onNodeResize={handleNodeResize}
        onDeleteNode={handleDeleteNode}
        onAddNode={handleAddNode}
        onCreateFrameFromSelection={createFrameFromNodeIds}
        onMoveFrame={handleMoveFrame}
        onDeleteFrame={handleDeleteFrame}
        onRenameFrame={handleRenameFrame}
        undoCanvas={undoCanvas}
        redoCanvas={redoCanvas}
        toggleFocusMode={toggleFocusMode}
        persistCanvasStateNow={persistCanvasStateNow}
      />
      </main>

      {presentationMode && showPresentationTitle && presentationTitle && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center pt-4">
          <div className="rounded-full border border-white/80 bg-white/92 px-4 py-2 text-sm font-semibold text-slate-700 shadow-lg backdrop-blur">
            {presentationTitle}
          </div>
        </div>
      )}

      {!(focusMode || presentationMode) && (
        <>
          <section aria-label="Proyecto y fuentes de datos" className="pointer-events-none absolute left-0 top-0 z-20 flex flex-col gap-2 p-3">
            <div className="pointer-events-auto">
              <TitleCard
                onSaveSnapshot={handleSaveSnapshot}
                onRestoreSnapshot={(snapshotId) => { void handleRestoreSnapshot(snapshotId); }}
                onExportVistrace={handleExportVistrace}
                onImportVistrace={handleImportVistrace}
                onSharePage={handleSharePage}
              />
            </div>
            {dataPanelOpen && (
              <div className="pointer-events-auto">
                <DataPanel onAddFromNode={handleAddFromNode} onCreateMapFlow={handleCreateMapFlow} />
              </div>
            )}
          </section>

          {/* Top Right - User Menu + Style Panel */}
          <section aria-label="Cuenta y publicación" className="pointer-events-none absolute right-0 top-0 z-20 flex flex-col items-end gap-2 p-3">
            <div className="pointer-events-auto flex items-center gap-2">
              {iberoContext?.canPublish && !isGuest && (
                <button
                  onClick={() => setIberoPublishOpen(true)}
                  aria-label="Guardar en Ibero Data"
                  title={`${iberoContext.organizationName} / ${iberoContext.datasetTitle}`}
                  className="ibero-publish-primary flex h-11 min-w-11 items-center justify-center gap-2 px-4 text-sm font-semibold"
                >
                  <FiUploadCloud size={15} />
                  <span className="hidden min-[520px]:inline">Guardar en Ibero Data</span>
                </button>
              )}
              <UserMenu />
            </div>
            {stylePanelOpen && (
              <div className="pointer-events-auto">
                <StylePanel />
              </div>
            )}
          </section>

          {/* Bottom Center - Toolbar */}
          <section aria-label="Barra de herramientas" className="pointer-events-none absolute bottom-0 left-1/2 z-20 -translate-x-1/2 pb-4 max-[861px]:inset-x-3 max-[861px]:bottom-[116px] max-[861px]:translate-x-0 max-[861px]:pb-0">
            <div className="pointer-events-auto">
              <Toolbar onAddNode={handleAddToolbarNode} />
            </div>
          </section>

          {/* Page Tabs - Bottom Left */}
          <nav aria-label="Páginas del lienzo" className="pointer-events-none absolute bottom-[100px] left-3 z-20 max-w-[30vw] pb-4 min-[1100px]:bottom-0 min-[1100px]:max-w-[calc(50vw-332px)] max-[861px]:bottom-[60px] max-[861px]:right-3 max-[861px]:max-w-none max-[861px]:pb-0">
              <div className="pointer-events-auto w-fit max-w-full">
                <PageTabs
                  onSelectPage={handleSelectPage}
                  onAddPage={handleAddPage}
                  onRenamePage={handleRenamePage}
                  onDeletePage={handleDeletePage}
                  onDuplicatePage={handleDuplicatePage}
                />
              </div>
            </nav>

          {/* Right Side - AI Panel */}
          {aiPanelOpen && (
            <aside aria-label="Asistente de IA" className="pointer-events-none absolute bottom-0 right-0 z-20 p-3 pb-4">
              <div className="pointer-events-auto">
                <AIPanel onApplyPlan={applyAIPlan} />
              </div>
            </aside>
          )}
        </>
      )}

      {/* Focus mode indicator */}
        {focusMode && !presentationMode && (
          <div className="absolute bottom-4 left-1/2 z-30 -translate-x-1/2">
            <button
              onClick={toggleFocusMode}
              className="rounded-full bg-black/70 px-4 py-2 text-xs text-white backdrop-blur hover:bg-black/80"
            >
              {`Pulsa ${typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent) ? "\u2318" : "Ctrl"}+. para salir del modo enfoque`}
            </button>
          </div>
        )}

      {/* Shortcuts Modal */}
      {shortcutsModalOpen && <ShortcutsModal onClose={toggleShortcutsModal} />}
      {helpGuideOpen && (
        <HelpGuideModal
          onClose={toggleHelpGuide}
          onOpenShortcuts={() => { toggleHelpGuide(); toggleShortcutsModal(); }}
        />
      )}
      {iberoPublishOpen && (
        <IberoPublishDialog
          key={currentPageId}
          nodes={nodes}
          pages={pages}
          currentPageId={currentPageId}
          selectedNodeId={selectedNodeId}
          buildState={buildRemoteSaveState}
          onPublished={(analysisId, resultNodeId) => canvasStoreApi.setState((state) => ({
            pages: state.pages.map((page) => page.id === currentPageId
              ? { ...page, iberoAnalysisId: analysisId, iberoResultNodeId: resultNodeId }
              : page),
          }))}
          workspaceNotice={dialog}
          onDismissNotice={() => setDialog(null)}
          onClose={() => setIberoPublishOpen(false)}
        />
      )}
      {dialog && !iberoPublishOpen && (
        <Dialog
          open={true}
          title={dialog.title}
          message={dialog.message}
          type={dialog.type}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
