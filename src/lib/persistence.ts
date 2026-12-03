import "@/lib/legacyStorage";
import { DAGNode, DAGEdge } from "@/engine/types";
import { CanvasFrame, CanvasPage, VersionSnapshot } from "@/types/canvas";
import { ColumnInfo } from "@/types/nodes";
import { getBaseCanvasNodeHeight, getCanvasNodeWidth } from "@/lib/canvasLayout";

export const STORAGE_KEY = "vistrace-state";
export const SNAPSHOTS_STORAGE_KEY = "vistrace-snapshots";
export const UPLOADED_TABLES_STORAGE_KEY = "vistrace-uploaded-tables";
const STORAGE_VERSION = 2;
export const VISTRACE_FILE_EXTENSION = ".vistrace";
const VISTRACE_FORMAT = "vistrace";
// Files exported before the rename to vistrace.
const LEGACY_FORMAT = "vizcanvas";
const VISTRACE_VERSION = 1;
const TABULAR_PREVIEW_NODE_TYPES = new Set(["from", "sql", "group", "join", "table", "distinct", "controls"]);

export interface PersistedAppState {
  version: number;
  savedAt: string;
  nodePositions: Record<string, { x: number; y: number }>;
  nodeSizes?: Record<string, { width: number; height: number }>;
  frames?: CanvasFrame[];
  canvas: {
    id: string;
    title: string;
    pages: CanvasPage[];
    currentPageId: string;
    focusMode: boolean;
  };
  dag: {
    nodes: Record<string, DAGNode>;
    edges: DAGEdge[];
  };
}

export interface VistraceExportedTable {
  name: string;
  columns: ColumnInfo[];
  rowCount: number;
  rows: Record<string, unknown>[];
  fileSize?: number;
  fileType?: string;
}

export interface VistraceFile {
  format: typeof VISTRACE_FORMAT;
  version: number;
  exportedAt: string;
  appState: PersistedAppState;
  data: {
    tables: VistraceExportedTable[];
  };
}

function normalizeFrames(frames: CanvasFrame[] | undefined): CanvasFrame[] {
  return (frames ?? []).map((frame) => ({
    ...frame,
    nodeIds: Array.isArray(frame.nodeIds) ? frame.nodeIds : [],
  }));
}

const LEGACY_TABULAR_NODE_WIDTH = 320;

function normalizeNodeSizes(state: PersistedAppState, resetLegacyAutoHeight: boolean): PersistedAppState["nodeSizes"] {
  const nodeSizes = state.nodeSizes ?? {};

  return Object.fromEntries(
    Object.entries(nodeSizes).map(([nodeId, size]) => {
      const node = state.dag.nodes[nodeId];
      if (!node) {
        return [nodeId, size];
      }

      const minHeight = getBaseCanvasNodeHeight(node.type);
      // Legacy canvases were saved when every tabular node defaulted to 320 px wide.
      const legacyDefaultWidths = new Set([getCanvasNodeWidth(node.type), LEGACY_TABULAR_NODE_WIDTH]);
      const shouldResetLegacyAutoHeight =
        resetLegacyAutoHeight && TABULAR_PREVIEW_NODE_TYPES.has(node.type) &&
        legacyDefaultWidths.has(size.width) &&
        size.height > minHeight;

      return [
        nodeId,
        {
          ...size,
          height: shouldResetLegacyAutoHeight
            ? minHeight
            : Math.max(size.height, minHeight),
        },
      ];
    })
  );
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

export function dedupePersistedAppState(state: PersistedAppState): PersistedAppState {
  const edgeKeys = new Set<string>();
  const edges = uniqueById(state.dag.edges).filter((e) => {
    const key = `${e.fromNodeId}->${e.toNodeId}:${e.toInputIndex}`;
    return edgeKeys.has(key) ? false : (edgeKeys.add(key), true);
  });
  const nodes = Object.fromEntries(
    Object.entries(state.dag.nodes).map(([id, node]) => [
      id,
      {
        ...node,
        // Stores that drop empty objects (Mongo minimize) leave a new chart node without its config.
        config: node.config ?? {},
        ...(Array.isArray(node.inputIds) ? { inputIds: [...new Set(node.inputIds)] } : {}),
      } as typeof node,
    ])
  );
  return {
    ...state,
    frames: uniqueById(state.frames ?? []),
    canvas: { ...state.canvas, pages: uniqueById(state.canvas.pages) },
    dag: { nodes, edges },
  };
}

function normalizePersistedAppState(parsed: unknown): PersistedAppState | null {
  const state = normalizePersistedAppStateShape(parsed);
  return state ? dedupePersistedAppState(state) : null;
}

function normalizePersistedAppStateShape(parsed: unknown): PersistedAppState | null {
  if (!parsed || typeof parsed !== "object") return null;

  const version = typeof (parsed as { version?: unknown }).version === "number"
    ? (parsed as { version: number }).version
    : 0;

  const state = parsed as PersistedAppState;
  if (version === 0 && (!state.canvas || !state.dag || !state.nodePositions)) return null;
  const isLegacy = version === 0 || version === 1;
  if (!isLegacy && version !== STORAGE_VERSION) {
    console.warn(`[Persistence] Unknown version ${version}, attempting to load`);
  }
  return {
    ...state,
    version: isLegacy ? STORAGE_VERSION : version,
    nodeSizes: normalizeNodeSizes(state, isLegacy),
    frames: normalizeFrames(state.frames),
  };
}

export function readPersistedAppState(): PersistedAppState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parsePersistedAppState(raw);
  } catch {
    return null;
  }
}

export function writePersistedAppState(state: PersistedAppState) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("[Persistence] Failed to save app state:", err);
  }
}

export function parsePersistedAppState(raw: string): PersistedAppState | null {
  try {
    const parsed = JSON.parse(raw);
    return normalizePersistedAppState(parsed);
  } catch {
    return null;
  }
}

export function readPersistedSnapshots(): VersionSnapshot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((snapshot): snapshot is VersionSnapshot => (
      Boolean(snapshot) &&
      typeof snapshot === "object" &&
      typeof snapshot.id === "string" &&
      typeof snapshot.timestamp === "string" &&
      typeof snapshot.data === "string"
    ));
  } catch {
    return [];
  }
}

export function writePersistedSnapshots(snapshots: VersionSnapshot[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(snapshots));
  } catch (err) {
    console.warn("[Persistence] Failed to save snapshots:", err);
  }
}

export function readPersistedUploadedTables(): VistraceExportedTable[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(UPLOADED_TABLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((table): table is VistraceExportedTable => (
      Boolean(table) &&
      typeof table === "object" &&
      typeof table.name === "string" &&
      Array.isArray(table.columns) &&
      Array.isArray(table.rows) &&
      typeof table.rowCount === "number"
    ));
  } catch {
    return [];
  }
}

export function writePersistedUploadedTables(tables: VistraceExportedTable[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(UPLOADED_TABLES_STORAGE_KEY, JSON.stringify(tables));
  } catch (err) {
    console.warn("[Persistence] Failed to save uploaded tables:", err);
  }
}

export function buildPersistedAppState(input: Omit<PersistedAppState, "version" | "savedAt">): PersistedAppState {
  return {
    version: STORAGE_VERSION,
    savedAt: new Date().toISOString(),
    ...input,
    frames: normalizeFrames(input.frames),
  };
}

export function clonePersistedAppState(state: PersistedAppState): PersistedAppState {
  return JSON.parse(JSON.stringify(state)) as PersistedAppState;
}

export function buildSafeVistraceTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "") || "untitled-canvas";
}

export function buildVistraceFile(
  appState: PersistedAppState,
  tables: VistraceExportedTable[]
): VistraceFile {
  return {
    format: VISTRACE_FORMAT,
    version: VISTRACE_VERSION,
    exportedAt: new Date().toISOString(),
    appState,
    data: {
      tables,
    },
  };
}

function hasCanvasGraph(state: unknown): state is PersistedAppState {
  const s = state as Partial<PersistedAppState> | undefined;
  return Boolean(s?.canvas && s.dag && typeof s.dag.nodes === "object" && s.dag.nodes && Array.isArray(s.dag.edges));
}

export function parseVistraceFile(raw: string): VistraceFile | null {
  try {
    const parsed = JSON.parse(raw) as Partial<VistraceFile & PersistedAppState>;

    if ((parsed?.format === VISTRACE_FORMAT || (parsed?.format as unknown) === LEGACY_FORMAT) && hasCanvasGraph(parsed.appState)) {
      const tables = Array.isArray(parsed.data?.tables) ? parsed.data.tables.filter((table) => typeof table?.name === "string") : [];
      return {
        format: VISTRACE_FORMAT,
        version: typeof parsed.version === "number" ? parsed.version : VISTRACE_VERSION,
        exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : new Date().toISOString(),
        appState: {
          ...parsed.appState,
          frames: normalizeFrames(parsed.appState.frames),
        },
        data: {
          tables,
        },
      };
    }

    if (parsed && typeof parsed.version === "number" && hasCanvasGraph(parsed)) {
        return {
          format: VISTRACE_FORMAT,
          version: VISTRACE_VERSION,
          exportedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : new Date().toISOString(),
        appState: {
          ...(parsed as PersistedAppState),
          frames: normalizeFrames((parsed as PersistedAppState).frames),
        },
          data: {
            tables: [],
          },
      };
    }

    return null;
  } catch {
    return null;
  }
}
