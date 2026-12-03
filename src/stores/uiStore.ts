import { createStore, useStore } from "@/lib/createStore";

export type ActiveTool =
  | "select"
  | "hand";

interface UIState {
  dataPanelOpen: boolean;
  stylePanelOpen: boolean;
  aiPanelOpen: boolean;
  activeTool: ActiveTool;
  selectedNodeId: string | null;
  shortcutsModalOpen: boolean;
  helpGuideOpen: boolean;

  setDataPanelOpen: (open: boolean) => void;
  toggleDataPanel: () => void;
  toggleStylePanel: () => void;
  toggleAIPanel: () => void;
  setActiveTool: (tool: ActiveTool) => void;
  setSelectedNode: (nodeId: string | null) => void;
  toggleShortcutsModal: () => void;
  toggleHelpGuide: () => void;
}

const uiStore = createStore<UIState>((set) => ({
  dataPanelOpen: true,
  stylePanelOpen: false,
  aiPanelOpen: false,
  activeTool: "select",
  selectedNodeId: null,
  shortcutsModalOpen: false,
  helpGuideOpen: false,

  setDataPanelOpen: (dataPanelOpen) => set({ dataPanelOpen }),
  toggleDataPanel: () =>
    set((state) => ({ dataPanelOpen: !state.dataPanelOpen })),
  toggleStylePanel: () =>
    set((state) => ({ stylePanelOpen: !state.stylePanelOpen })),
  toggleAIPanel: () =>
    set((state) => ({ aiPanelOpen: !state.aiPanelOpen })),
  setActiveTool: (tool) => set({ activeTool: tool }),
  setSelectedNode: (nodeId) => set({ selectedNodeId: nodeId }),
  toggleShortcutsModal: () =>
    set((state) => ({ shortcutsModalOpen: !state.shortcutsModalOpen })),
  toggleHelpGuide: () => set((state) => ({ helpGuideOpen: !state.helpGuideOpen })),
}));

export function useUIStore<S>(selector: (state: UIState) => S): S {
  return useStore(uiStore, selector);
}
