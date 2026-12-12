import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CanvasApp from "./CanvasApp";
import { canvasFixture, iberoContext, sessionToken } from "@/test/iberoFixtures";
import { canvasStoreApi } from "@/stores/canvasStore";
import { dagStoreApi } from "@/stores/dagStore";
import { dataStoreApi } from "@/stores/dataStore";
import type { DataTable } from "@/types/data";
import { useUIStore } from "@/stores/uiStore";
import { useAuthStore } from "@/stores/authStore";
import { useIberoStore } from "@/stores/iberoStore";
import { t } from "@/i18n";
import { getStepDisplayName } from "@/lib/stepDisplayName";
import { getNodeKindLabel } from "@/lib/nodeKinds";
import { WELCOME_DISMISSED_KEY } from "@/components/help/WelcomeDialog";
import { SIDEBAR_STORAGE_KEY } from "./CanvasSidebar";

vi.mock("@/hooks/useDuckDB", () => ({ useDuckDB: () => ({ ready: true, loading: false, error: null }) }));
/** Last props the (mocked) canvas received: lets the tests read the reveal requests sent to it. */
const canvasProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock("./InfiniteCanvas", () => ({
  default: (props: Record<string, unknown>) => {
    canvasProps.current = props;
    return <div>Canvas surface</div>;
  },
}));
/** Last props the data panel received: lets a test call a callback of an older render. The real panel renders. */
const dataPanelProps = vi.hoisted(() => ({ current: null as { onAddFromNode: (tableName: string) => void } | null }));
vi.mock("@/components/panels/DataPanel", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/panels/DataPanel")>();
  const RealDataPanel = actual.default;
  return {
    ...actual,
    default: (props: Parameters<typeof RealDataPanel>[0]) => {
      dataPanelProps.current = props;
      return <RealDataPanel {...props} />;
    },
  };
});
vi.mock("@/db/duckdb", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/duckdb")>()),
  clearAllTables: vi.fn(async () => {}),
  importTableData: vi.fn(async () => {}),
}));

/** uiStore only exports its hook: read and toggle it through a throwaway hook. */
function setDataPanelOpen(open: boolean) {
  const { result, unmount } = renderHook(() => useUIStore((state) => state));
  if (result.current.dataPanelOpen !== open) act(() => result.current.toggleDataPanel());
  unmount();
}

function selectedNodeId() {
  const { result, unmount } = renderHook(() => useUIStore((state) => state.selectedNodeId));
  const value = result.current;
  unmount();
  return value;
}

beforeEach(() => {
  sessionStorage.clear();
  useIberoStore.getState().setContext(null);
  setDataPanelOpen(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("canvas load failure", () => {
  it("preserves Ibero credentials, mappings and snapshots during a successful startup", async () => {
    const context = iberoContext();
    useIberoStore.getState().setContext(context);
    useIberoStore.getState().registerTable("data", { datasetId: context.datasetId, resourceId: "resource-a" });
    const ibero = localStorage.getItem("vistrace-ibero");
    const snapshots = [{ id: "snapshot", timestamp: "saved", data: JSON.stringify(canvasFixture()) }];
    localStorage.setItem("vistrace-snapshots", JSON.stringify(snapshots));
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("null")));
    render(<CanvasApp />);
    expect(await screen.findByText("Canvas surface")).toBeInTheDocument();
    expect(localStorage.getItem("vistrace-ibero")).toBe(ibero);
    expect(JSON.parse(localStorage.getItem("vistrace-snapshots")!)).toEqual(snapshots);
    expect(canvasStoreApi.getState().snapshots).toEqual(snapshots);
  });

  it.each(["http", "network"])("keeps the saved canvas and blocks autosave after a %s failure", async (failure) => {
    const original = canvasFixture();
    canvasStoreApi.setState({ title: original.canvas.title, pages: original.canvas.pages });
    sessionStorage.setItem("vistrace-handoff", JSON.stringify(original));
    const fetchMock = vi.fn();
    if (failure === "http") fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));
    else fetchMock.mockRejectedValue(new Error("Network unavailable"));
    vi.stubGlobal("fetch", fetchMock);
    render(<CanvasApp />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el análisis");
    expect(screen.queryByText("Canvas surface")).not.toBeInTheDocument();
    expect(canvasStoreApi.getState().pages).toEqual(original.canvas.pages);
    expect(sessionStorage.getItem("vistrace-handoff")).not.toBeNull();
    vi.useFakeTimers();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function startWithHandoff(mutate?: (state: ReturnType<typeof canvasFixture>) => void) {
  const state = canvasFixture();
  mutate?.(state);
  localStorage.setItem(WELCOME_DISMISSED_KEY, "1");
  sessionStorage.setItem("vistrace-handoff", JSON.stringify(state));
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("null")));
  render(<CanvasApp />);
  return state;
}

describe("app chrome", () => {
  it("exposes the landmarks with their Spanish names", async () => {
    useIberoStore.getState().setContext(iberoContext());
    startWithHandoff();
    expect(await screen.findByRole("main", { name: t("shell.app.canvasLabel") })).toHaveAttribute("id", "lienzo");
    expect(screen.getByRole("complementary", { name: t("shell.app.sidebarLabel") })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: t("shell.pages.heading") })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: t("shell.app.accountLabel") })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: t("shell.app.toolsLabel") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("shell.ibero.update") })).toBeInTheDocument();
  });

  it("shows the analysis title as the only h1 and in the document title", async () => {
    startWithHandoff();
    expect(await screen.findByRole("heading", { level: 1, name: "Canvas" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.title).toBe("Canvas — vistrace");
  });

  it("names a reopened Ibero Data analysis after it when the title is a placeholder", async () => {
    useIberoStore.getState().setContext({ ...iberoContext(), analysisTitle: "prueba 2" });
    startWithHandoff((state) => {
      state.canvas.title = "Untitled Canvas";
    });
    expect(await screen.findByRole("heading", { level: 1, name: "prueba 2" })).toBeInTheDocument();
    expect(document.title).toBe("prueba 2 — vistrace");
  });

  it("puts the skip link first in the tab order and moves focus to the canvas", async () => {
    startWithHandoff();
    await screen.findByText("Canvas surface");
    const focusable = Array.from(
      document.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])"),
    );
    const skip = screen.getByRole("link", { name: t("shell.app.skipToCanvas") });
    expect(focusable[0]).toBe(skip);
    fireEvent.click(skip);
    expect(document.activeElement).toBe(screen.getByRole("main", { name: t("shell.app.canvasLabel") }));
  });

  it("orders the chrome sidebar, account, tools, then the canvas", async () => {
    startWithHandoff();
    const main = await screen.findByRole("main");
    const order = [
      screen.getByRole("complementary"),
      screen.getByRole("region", { name: t("shell.app.accountLabel") }),
      screen.getByRole("region", { name: t("shell.app.toolsLabel") }),
      main,
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("collapses the sidebar into a compact card and remembers it", async () => {
    startWithHandoff();
    fireEvent.click(await screen.findByRole("button", { name: t("shell.app.hideSidebar") }));
    expect(screen.queryByRole("navigation", { name: t("shell.pages.heading") })).not.toBeInTheDocument();
    const show = screen.getByRole("button", { name: t("shell.app.showSidebar") });
    expect(show).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("heading", { level: 1, name: "Canvas" })).toBeInTheDocument();
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe("true");
    expect(SIDEBAR_STORAGE_KEY.startsWith("vistrace-")).toBe(false);
    fireEvent.click(show);
    expect(screen.getByRole("navigation", { name: t("shell.pages.heading") })).toBeInTheDocument();
  });

  it("deletes a page after confirmation and removes its steps", async () => {
    startWithHandoff((state) => {
      state.canvas.pages.push({ id: "page-b", name: "Page 2", order: 1 });
    });
    const nav = await screen.findByRole("navigation", { name: t("shell.pages.heading") });
    const row = within(nav).getByRole("button", { current: "page" });
    fireEvent.keyDown(row, { key: "Delete" });
    fireEvent.click(await screen.findByRole("button", { name: t("shell.pages.deleteConfirm") }));
    expect(canvasStoreApi.getState().pages.map((page) => page.id)).toEqual(["page-b"]);
    expect(canvasStoreApi.getState().currentPageId).toBe("page-b");
    expect(within(nav).getByRole("button", { name: "Página 2" })).toHaveAttribute("aria-current", "page");
    // The steps and connections of the deleted page are gone from the analysis too.
    expect(dagStoreApi.getState().nodes).toEqual({});
    expect(dagStoreApi.getState().edges).toEqual([]);
  });

  it("keeps the app root from scrolling when something is scrolled into view", async () => {
    startWithHandoff();
    await screen.findByText("Canvas surface");
    const root = document.querySelector<HTMLElement>(".vt-app")!;
    root.scrollLeft = 166;
    root.scrollTop = 40;
    fireEvent.scroll(root);
    expect(root.scrollLeft).toBe(0);
    expect(root.scrollTop).toBe(0);
  });

  it("marks the app root while the narrow drawer is open, so the account cluster can step below it", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      media: query,
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    startWithHandoff();
    await screen.findByText("Canvas surface");
    const root = document.querySelector<HTMLElement>(".vt-app")!;
    expect(root).toHaveAttribute("data-sidebar", "collapsed");
    fireEvent.click(screen.getByRole("button", { name: t("shell.app.showSidebar") }));
    expect(root).toHaveAttribute("data-sidebar", "open");
    expect(root).toHaveAttribute("data-sidebar-overlay", "true");
  });

  it("renders the toolbar directly inside the tools section", async () => {
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    expect(tools.firstElementChild).toHaveAttribute("role", "toolbar");
  });
});

describe("adding steps from the bottom toolbar", () => {
  const newNodeIds = (before: string[]) =>
    Object.keys(dagStoreApi.getState().nodes).filter((nodeId) => !before.includes(nodeId));

  it("selects the new step, asks the canvas to reveal it, keeps focus on the button and announces it", async () => {
    const user = userEvent.setup();
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    const label = t("nodeTypes.types.join.label");
    const button = within(tools).getByRole("button", { name: label });

    await user.click(button);

    const [nodeId] = newNodeIds(before);
    expect(dagStoreApi.getState().nodes[nodeId]?.type).toBe("join");
    expect(selectedNodeId()).toBe(nodeId);
    expect(canvasProps.current?.revealRequest).toMatchObject({ nodeId, select: true });
    expect(button).toHaveFocus();
    expect(within(tools).getByRole("status")).toHaveTextContent(t("toolbar.stepAdded", { label }));

    // Adding again issues a new request (new token) for the new step, anchored on the one just selected.
    const firstRequest = canvasProps.current?.revealRequest as { token: number };
    await user.click(button);
    const [, secondId] = newNodeIds(before);
    expect(selectedNodeId()).toBe(secondId);
    expect(canvasProps.current?.revealRequest).toMatchObject({ nodeId: secondId, select: true });
    expect((canvasProps.current?.revealRequest as { token: number }).token).not.toBe(firstRequest.token);
    expect(button).toHaveFocus();
  });

  it("announces a step added from the canvas itself (keys, «+», context menu) like the toolbar does", async () => {
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    const onAddNode = canvasProps.current?.onAddNode as (type: string) => string;

    act(() => { onAddNode("join"); });

    const [nodeId] = newNodeIds(before);
    expect(dagStoreApi.getState().nodes[nodeId]?.type).toBe("join");
    expect(within(tools).getByRole("status")).toHaveTextContent(
      t("toolbar.stepAdded", { label: t("nodeTypes.types.join.label") }),
    );
  });

  it("adds «Crear gráfica desde código» as one chart step created with the code variant, and announces its name", async () => {
    const user = userEvent.setup();
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    const label = t("nodeTypes.variants.chartCode.label");
    // Every state in which the new step exists must already carry the variant: it is created in one write.
    const seenConfigs: unknown[] = [];
    const unsubscribe = dagStoreApi.subscribe(() => {
      for (const [nodeId, node] of Object.entries(dagStoreApi.getState().nodes)) {
        if (!before.includes(nodeId)) seenConfigs.push(node.config);
      }
    });

    await user.click(within(tools).getByRole("button", { name: label }));
    unsubscribe();

    const added = newNodeIds(before);
    expect(added).toHaveLength(1);
    const node = dagStoreApi.getState().nodes[added[0]];
    expect(node.type).toBe("chart");
    expect(node.config).toMatchObject({ variant: "code", customEnabled: true });
    expect(seenConfigs.length).toBeGreaterThan(0);
    for (const config of seenConfigs) expect(config).toMatchObject({ variant: "code", customEnabled: true });
    expect(selectedNodeId()).toBe(added[0]);
    expect(within(tools).getByRole("status")).toHaveTextContent(t("toolbar.stepAdded", { label }));
    expect(within(tools).getByRole("status")).toHaveTextContent("Se agregó el paso «Crear gráfica desde código»");
  });

  it("the plain «Crear gráfica» button still creates a catalog chart step", async () => {
    const user = userEvent.setup();
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    await user.click(within(tools).getByRole("button", { name: t("nodeTypes.types.chart.label") }));
    const added = newNodeIds(before);
    expect(added).toHaveLength(1);
    const node = dagStoreApi.getState().nodes[added[0]];
    expect(node.type).toBe("chart");
    expect(node.config).not.toHaveProperty("variant");
    expect(within(tools).getByRole("status")).toHaveTextContent(
      t("toolbar.stepAdded", { label: t("nodeTypes.types.chart.label") }),
    );
  });

  it("the canvas adds a step with the config it is given, merged over the defaults", async () => {
    startWithHandoff();
    await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    const onAddNode = canvasProps.current?.onAddNode as (
      type: string,
      position?: { x: number; y: number },
      config?: Record<string, unknown>,
    ) => string;
    let nodeId = "";
    act(() => {
      nodeId = onAddNode("chart", { x: 40, y: 50 }, { variant: "code", customEnabled: true });
    });
    expect(newNodeIds(before)).toEqual([nodeId]);
    expect(dagStoreApi.getState().nodes[nodeId].config).toMatchObject({ variant: "code", customEnabled: true });
  });

  it("reveals steps added in other ways without changing what they select", async () => {
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    const onAddNode = canvasProps.current?.onAddNode as (type: string, position?: { x: number; y: number }) => string;
    let nodeId = "";
    act(() => {
      nodeId = onAddNode("table", { x: 5000, y: 40 });
    });
    expect(newNodeIds(before)).toEqual([nodeId]);
    expect(canvasProps.current?.revealRequest).toEqual(expect.objectContaining({ nodeId }));
    expect((canvasProps.current?.revealRequest as { select?: boolean }).select).toBeFalsy();
    expect(selectedNodeId()).toBeNull();
    // Announced like the toolbar does, but the selection and the focus stay where they were.
    expect(within(tools).getByRole("status")).toHaveTextContent(
      t("toolbar.stepAdded", { label: t("nodeTypes.types.table.label") }),
    );
  });
});

/** Makes one step the single selected step, as a click on it does. */
function selectNode(nodeId: string | null) {
  const { result, unmount } = renderHook(() => useUIStore((state) => state.setSelectedNode));
  act(() => result.current(nodeId));
  unmount();
}

/**
 * The fixture's frame once the state is loaded: fitted to its member `source` (480×500 at (10, 20)) with the
 * frame padding, so its bottom is 560. Every new-flow `y` below is computed from it.
 */
async function expectFittedFixtureFrame() {
  await screen.findByText("Canvas surface");
  expect(canvasProps.current?.frames).toMatchObject([{ x: -18, y: -24, width: 560, height: 584 }]);
}

const positionOf = (nodeId: string) =>
  (canvasProps.current?.nodePositions as Record<string, { x: number; y: number }>)[nodeId];

describe("where the bottom toolbar puts a new step", () => {
  const newNodeIds = (before: string[]) =>
    Object.keys(dagStoreApi.getState().nodes).filter((nodeId) => !before.includes(nodeId));

  it("connects the new step to the selected one, places it to its right and announces the connection", async () => {
    startWithHandoff();
    await expectFittedFixtureFrame();
    const tools = screen.getByRole("region", { name: t("shell.app.toolsLabel") });
    selectNode("result");
    const before = Object.keys(dagStoreApi.getState().nodes);
    const label = t("nodeTypes.types.table.label");
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(within(tools).getByRole("button", { name: label }));

    const [nodeId] = newNodeIds(before);
    // 446 = 30 + 320 + 96 (right of `result`); 568 = 20 + 500 + 48 (below `source`, which takes the first spot).
    expect(positionOf(nodeId)).toEqual({ x: 446, y: 568 });
    expect(selectedNodeId()).toBe(nodeId);
    expect(canvasProps.current?.revealRequest).toMatchObject({ nodeId, select: true });
    expect(dagStoreApi.getState().edges.filter((edge) => edge.toNodeId === nodeId)).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(60));
    expect(dagStoreApi.getState().edges.filter((edge) => edge.toNodeId === nodeId)).toEqual([
      expect.objectContaining({ fromNodeId: "result", toNodeId: nodeId, toInputIndex: 0 }),
    ]);
    const status = within(tools).getByRole("status");
    expect(status).toHaveTextContent(
      t("toolbar.stepAddedConnected", {
        label,
        source: getStepDisplayName(dagStoreApi.getState().nodes.result),
      }),
    );
    expect(status).toHaveTextContent("Se agregó el paso «Ver tabla», conectado a «tabla_resul», y quedó seleccionado.");
  });

  it("with nothing selected starts a new flow below the page, unconnected, with the usual announcement", async () => {
    startWithHandoff();
    await expectFittedFixtureFrame();
    const tools = screen.getByRole("region", { name: t("shell.app.toolsLabel") });
    expect(selectedNodeId()).toBeNull();
    const before = Object.keys(dagStoreApi.getState().nodes);
    const edgesBefore = dagStoreApi.getState().edges;
    const label = t("nodeTypes.types.sql.label");
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(within(tools).getByRole("button", { name: label }));
    await act(() => vi.advanceTimersByTimeAsync(60));

    const [nodeId] = newNodeIds(before);
    // x = the page's left-most step (10); y = the lowest bottom (the frame, 560) + 160.
    expect(positionOf(nodeId)).toEqual({ x: 10, y: 720 });
    expect(dagStoreApi.getState().edges).toEqual(edgesBefore);
    expect(within(tools).getByRole("status")).toHaveTextContent(t("toolbar.stepAdded", { label }));
  });

  it("a «Fuente de datos» never connects: it starts a new flow even with a step selected", async () => {
    startWithHandoff();
    await expectFittedFixtureFrame();
    const tools = screen.getByRole("region", { name: t("shell.app.toolsLabel") });
    selectNode("result");
    const before = Object.keys(dagStoreApi.getState().nodes);
    const edgesBefore = dagStoreApi.getState().edges;
    const label = t("nodeTypes.types.from.label");
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(within(tools).getByRole("button", { name: label }));
    await act(() => vi.advanceTimersByTimeAsync(60));

    const [nodeId] = newNodeIds(before);
    expect(positionOf(nodeId)).toEqual({ x: 10, y: 720 });
    expect(selectedNodeId()).toBe(nodeId);
    expect(dagStoreApi.getState().edges).toEqual(edgesBefore);
    const status = within(tools).getByRole("status");
    expect(status).toHaveTextContent(t("toolbar.stepAdded", { label }));
    expect(status).not.toHaveTextContent("conectado a");
  });

  it("never connects to a selected step of another page: a new flow here, unconnected, the usual announcement", async () => {
    startWithHandoff((state) => {
      state.canvas.pages.push({ id: "page-b", name: "Other", order: 1, iberoAnalysisId: "analysis-b" });
      state.dag.nodes.other = {
        id: "other", type: "table", pageId: "page-b", config: { hiddenColumns: [] },
        inputIds: [], status: "idle", result: null,
      };
      state.nodePositions.other = { x: 30, y: 40 };
    });
    await expectFittedFixtureFrame();
    const tools = screen.getByRole("region", { name: t("shell.app.toolsLabel") });
    selectNode("other");
    const before = Object.keys(dagStoreApi.getState().nodes);
    const edgesBefore = dagStoreApi.getState().edges;
    const label = t("nodeTypes.types.table.label");
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.click(within(tools).getByRole("button", { name: label }));
    await act(() => vi.advanceTimersByTimeAsync(60));

    const [nodeId] = newNodeIds(before);
    expect(dagStoreApi.getState().nodes[nodeId].pageId).toBe("page-a");
    expect(positionOf(nodeId)).toEqual({ x: 10, y: 720 });
    expect(dagStoreApi.getState().edges).toEqual(edgesBefore);
    const status = within(tools).getByRole("status");
    expect(status).toHaveTextContent(t("toolbar.stepAdded", { label }));
    expect(status).not.toHaveTextContent("conectado a");
  });

  it("on a page whose only content is a frame, «Agregar fuente de datos» starts below the frame", async () => {
    startWithHandoff((state) => {
      state.dag = { nodes: {}, edges: [] };
      state.nodePositions = {};
      state.nodeSizes = {};
      state.frames = (state.frames ?? []).map((frame) => ({ ...frame, nodeIds: [] }));
    });
    await screen.findByText("Canvas surface");
    // The frame has no members, so it keeps its stored rectangle (bottom 700).
    expect(canvasProps.current?.frames).toMatchObject([{ x: 0, y: 0, width: 600, height: 700 }]);

    fireEvent.click(screen.getByRole("button", { name: t("help.emptyHint.addSource") }));

    const [nodeId] = Object.keys(dagStoreApi.getState().nodes);
    expect(dagStoreApi.getState().nodes[nodeId].type).toBe("from");
    // x = FIRST_NODE_X (360), y = 700 + 160: outside the frame.
    expect(positionOf(nodeId)).toEqual({ x: 360, y: 860 });
  });
});

describe("the empty-page card", () => {
  it("«Agregar fuente de datos» announces the new step, like every other way of adding one", async () => {
    startWithHandoff((state) => {
      state.dag = { nodes: {}, edges: [] };
      state.nodePositions = {};
      state.nodeSizes = {};
      state.frames = [];
    });
    await screen.findByText("Canvas surface");
    fireEvent.click(screen.getByRole("button", { name: t("help.emptyHint.addSource") }));
    expect(await screen.findByText(t("toolbar.stepAdded", { label: getNodeKindLabel("from") }))).toBeInTheDocument();
  });
});

describe("adding steps from the data panel", () => {
  const { executeAll, executeNode } = dagStoreApi.getState();
  const ventas: DataTable = {
    name: "ventas",
    rowCount: 10,
    columns: [
      { name: "estado", type: "VARCHAR", nullable: false },
      { name: "total", type: "DOUBLE", nullable: false },
    ],
  };
  const estados: DataTable = {
    name: "estados",
    rowCount: 32,
    columns: [
      { name: "geom", type: "GEOMETRY", nullable: false, role: "geometry" },
      { name: "cve", type: "VARCHAR", nullable: false },
    ],
    suggestedMapFlows: [
      {
        geoTableName: "estados",
        dataTableName: "ventas",
        join: { leftColumn: "cve", rightColumn: "estado", score: 80, sharedValueCount: 20, sampleCoverage: 1, reason: "same key" },
      },
    ],
  };
  const newNodeIds = (before: string[]) =>
    Object.keys(dagStoreApi.getState().nodes).filter((nodeId) => !before.includes(nodeId));

  beforeEach(() => {
    dagStoreApi.setState({ executeAll: vi.fn(async () => {}), executeNode: vi.fn(async () => {}) });
    dataStoreApi.setState({ tables: [ventas, estados] });
  });
  afterEach(() => {
    dagStoreApi.setState({ executeAll, executeNode });
    dataStoreApi.setState({ tables: [] });
  });

  it("«open as source» selects and reveals the new source step, announces it and leaves focus on the button", async () => {
    const user = userEvent.setup();
    startWithHandoff();
    const tools = await screen.findByRole("region", { name: t("shell.app.toolsLabel") });
    const before = Object.keys(dagStoreApi.getState().nodes);
    const button = screen.getByRole("button", { name: t("sidebar.data.row.openAsSource", { table: "ventas" }) });

    await user.click(button);

    const [nodeId] = newNodeIds(before);
    expect(dagStoreApi.getState().nodes[nodeId]?.type).toBe("from");
    expect(selectedNodeId()).toBe(nodeId);
    expect(canvasProps.current?.revealRequest).toMatchObject({ nodeId, select: true });
    expect(within(tools).getByRole("status")).toHaveTextContent(
      t("toolbar.stepAdded", { label: t("nodeTypes.types.from.label") }),
    );
    expect(button).toHaveFocus();
  });

  it("«open as source» twice starts two new flows below the page, at integer positions", async () => {
    const user = userEvent.setup();
    startWithHandoff();
    await expectFittedFixtureFrame();
    const button = screen.getByRole("button", { name: t("sidebar.data.row.openAsSource", { table: "ventas" }) });
    const before = Object.keys(dagStoreApi.getState().nodes);

    await user.click(button);
    const [first] = newNodeIds(before);
    await user.click(button);
    const [, second] = newNodeIds(before);

    expect(positionOf(first)).toEqual({ x: 10, y: 720 });
    // 1316 = 720 + 436 (the floor of a source, which has not grown yet) + 160.
    expect(positionOf(second)).toEqual({ x: 10, y: 1316 });
    for (const nodeId of [first, second]) {
      expect(Number.isInteger(positionOf(nodeId).x)).toBe(true);
      expect(Number.isInteger(positionOf(nodeId).y)).toBe(true);
    }
  });

  it("«open as source» called twice from the same older callback still stacks the two flows", async () => {
    startWithHandoff();
    await expectFittedFixtureFrame();
    // A caller may use the callback of an older render: no render between the calls.
    const addFromNode = dataPanelProps.current!.onAddFromNode;
    const before = Object.keys(dagStoreApi.getState().nodes);

    act(() => {
      addFromNode("ventas");
      addFromNode("ventas");
    });

    const [first, second] = newNodeIds(before);
    expect(positionOf(first)).toEqual({ x: 10, y: 720 });
    expect(positionOf(second)).toEqual({ x: 10, y: 1316 });
  });

  it("a map flow reveals the chart step it selects, without forcing the selection on the canvas", async () => {
    startWithHandoff();
    await screen.findByText("Canvas surface");
    const before = Object.keys(dagStoreApi.getState().nodes);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole("button", { name: t("sidebar.data.row.createMap", { table: "estados" }) }));
    await act(() => vi.advanceTimersByTimeAsync(100));

    const chartId = newNodeIds(before).find((nodeId) => dagStoreApi.getState().nodes[nodeId]?.type === "chart");
    expect(chartId).toBeDefined();
    expect(selectedNodeId()).toBe(chartId);
    expect(canvasProps.current?.revealRequest).toMatchObject({ nodeId: chartId });
    expect((canvasProps.current?.revealRequest as { select?: boolean }).select).toBeFalsy();
  });
});

describe("save status and leaving the page", () => {
  it("shows the pending save, guards leaving and saves on pagehide; nothing after logout", async () => {
    useAuthStore.setState({ token: sessionToken("ana") });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const state = startWithHandoff();
    const fetchMock = vi.mocked(fetch);
    await screen.findByText("Canvas surface");
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.getByText(t("shell.saveStatus.saved"))).toBeInTheDocument();
    const beforeUnload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(beforeUnload()).toBe(false);

    act(() => canvasStoreApi.getState().setTitle(`${state.canvas.title} 2`));
    expect(screen.getByText(t("shell.saveStatus.pending"))).toBeInTheDocument();
    expect(beforeUnload()).toBe(true);
    fetchMock.mockClear();
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ method: "PUT" }));

    act(() => useAuthStore.setState({ token: null }));
    fetchMock.mockClear();
    expect(beforeUnload()).toBe(false);
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("announces the offline state and saves once when the connection returns", async () => {
    useAuthStore.setState({ token: sessionToken("ana") });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    startWithHandoff();
    const fetchMock = vi.mocked(fetch);
    await screen.findByText("Canvas surface");
    await act(() => vi.advanceTimersByTimeAsync(5000));
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getAllByText(t("shell.saveStatus.offline")).length).toBeGreaterThan(0);
    fetchMock.mockClear();
    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ method: "PUT" }));
    onLine.mockRestore();
  });

  /** Every live region whose text mentions the given copy. */
  function liveRegionsWith(text: string) {
    return Array.from(document.querySelectorAll('[role="status"], [aria-live]')).filter((element) =>
      element.textContent?.includes(text),
    );
  }

  it.each([
    ["with the sidebar open", () => {}],
    ["with the sidebar collapsed", () => fireEvent.click(screen.getByRole("button", { name: t("shell.app.hideSidebar") }))],
    ["in focus mode", () => act(() => canvasStoreApi.getState().toggleFocusMode())],
  ])("shows and announces the offline state once %s", async (_, arrange) => {
    useAuthStore.setState({ token: sessionToken("ana") });
    startWithHandoff();
    await screen.findByText("Canvas surface");
    arrange();
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    const offline = liveRegionsWith(t("shell.saveStatus.offline"));
    expect(offline).toHaveLength(1);
    expect(offline[0]).toHaveAttribute("aria-live", "polite");
    expect(offline[0]).toHaveClass("vt-connection-notice");
    expect(offline[0]).toHaveAttribute("data-offline", "true");
    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(liveRegionsWith(t("shell.saveStatus.offline"))).toHaveLength(0);
    expect(liveRegionsWith(t("shell.saveStatus.reconnected"))).toEqual([offline[0]]);
    onLine.mockRestore();
    if (canvasStoreApi.getState().focusMode) act(() => canvasStoreApi.getState().toggleFocusMode());
  });

  it("offers a way out of a presentation, but not in the shared (guest) view", async () => {
    window.history.replaceState({}, "", "/?mode=present");
    try {
      startWithHandoff();
      const exit = await screen.findByRole("button", { name: t("shell.app.presentationExit") });
      expect(exit).toBeInTheDocument();
      // Leaving goes to the same address without the presentation parameters.
      const assign = vi.fn();
      const realLocation = window.location;
      vi.stubGlobal("location", { href: "http://localhost/?mode=present&frame=f1&nodes=a&x=1", assign });
      try {
        fireEvent.click(exit);
      } finally {
        vi.stubGlobal("location", realLocation);
      }
      expect(assign).toHaveBeenCalledWith("http://localhost/?x=1");
    } finally {
      window.history.replaceState({}, "", "/");
    }
  });

  it("has no connection region in the shared (guest) view", async () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<CanvasApp guestSnapshot={canvasFixture()} />);
    await screen.findByText("Canvas surface");
    expect(document.querySelector(".vt-connection-notice")).toBeNull();
  });
});

describe("focus never falls to <body>", () => {
  function emptyAnalysis(state: ReturnType<typeof canvasFixture>) {
    state.dag.nodes = {};
    state.dag.edges = [];
    state.frames = [];
    state.nodePositions = {};
    state.nodeSizes = {};
  }

  it("after adding a source from the empty-page hint", async () => {
    startWithHandoff(emptyAnalysis);
    const add = await screen.findByRole("button", { name: t("help.emptyHint.addSource") });
    add.focus();
    fireEvent.click(add);
    expect(screen.queryByRole("button", { name: t("help.emptyHint.addSource") })).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("main", { name: t("shell.app.canvasLabel") }));
  });

  it("after opening the data panel from the empty-page hint", async () => {
    setDataPanelOpen(false);
    startWithHandoff(emptyAnalysis);
    const hint = await screen.findByRole("region", { name: t("help.emptyHint.title") });
    const open = within(hint).getByRole("button", { name: t("help.emptyHint.openData") });
    open.focus();
    fireEvent.click(open);
    expect(open).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.getElementById("vt-data-heading"));
  });

  it("when focus mode hides and restores the chrome", async () => {
    startWithHandoff();
    const hide = await screen.findByRole("button", { name: t("shell.app.hideSidebar") });
    hide.focus();
    act(() => canvasStoreApi.getState().toggleFocusMode());
    const exit = screen.getByRole("button", { name: new RegExp(t("shell.app.focusModeExit", { keys: "" }).slice(0, 10)) });
    expect(exit).toHaveFocus();
    expect(exit).not.toHaveClass("vt-focus-inverse");
    fireEvent.click(exit);
    expect(canvasStoreApi.getState().focusMode).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("main", { name: t("shell.app.canvasLabel") }));
  });
});

describe("saved versions", () => {
  async function openVersion(name: RegExp) {
    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.versions.openConfirm") }));
    await act(async () => {});
  }

  it("backs up the current content only when it is not already stored", async () => {
    const old = canvasFixture();
    old.canvas.title = "Versión vieja";
    const foreign = canvasFixture();
    foreign.canvas.id = "other-analysis";
    localStorage.setItem(
      "vistrace-snapshots",
      JSON.stringify([
        { id: "v1", timestamp: "2026-01-01T10:00:00.000Z", label: "Versión vieja", data: JSON.stringify(old) },
        { id: "x1", timestamp: "2026-01-02T10:00:00.000Z", label: "De otro análisis", data: JSON.stringify(foreign) },
      ]),
    );
    startWithHandoff();
    await screen.findByText("Canvas surface");

    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    const menu = screen.getByRole("menu");
    expect(within(within(menu).getByRole("group", { name: t("shell.versions.ownGroupName") })).queryByRole("menuitem", { name: /De otro análisis/ })).not.toBeInTheDocument();
    expect(within(within(menu).getByRole("group", { name: t("shell.versions.otherGroupName") })).getByRole("menuitem", { name: /De otro análisis/ })).toBeInTheDocument();
    fireEvent.keyDown(menu, { key: "Escape" });

    await openVersion(/^Versión vieja/);
    expect(canvasStoreApi.getState().title).toBe("Versión vieja");
    const labels = () => canvasStoreApi.getState().snapshots.map((snapshot) => snapshot.label);
    expect(labels()).toEqual(["Versión vieja", "De otro análisis", t("shell.versions.beforeOpening", { label: "Versión vieja" })]);

    // Opening versions back and forth without editing adds nothing new.
    await openVersion(/^Versión vieja/);
    await openVersion(new RegExp(t("shell.versions.beforeOpening", { label: "Versión vieja" })));
    expect(canvasStoreApi.getState().title).toBe("Canvas");
    await openVersion(/^Versión vieja/);
    expect(labels()).toHaveLength(3);
  });
  function storeVersions(...entries: Array<{ id: string; label: string; state: ReturnType<typeof canvasFixture>; timestamp?: string }>) {
    localStorage.setItem(
      "vistrace-snapshots",
      JSON.stringify(
        entries.map((entry, index) => ({
          id: entry.id,
          label: entry.label,
          timestamp: entry.timestamp ?? `2026-01-0${index + 1}T10:00:00.000Z`,
          data: JSON.stringify(entry.state),
        })),
      ),
    );
  }

  const labels = () => canvasStoreApi.getState().snapshots.map((snapshot) => snapshot.label);
  // The strip is a status with a tooltip, so the same text also sits in a hidden description: look at the status only.
  const viewing = (label: string) =>
    screen.queryAllByRole("status").find((node) => node.textContent === t("shell.versions.viewing", { label })) ?? null;

  it("never absorbs an edit made right after opening a version", async () => {
    const first = canvasFixture();
    first.canvas.title = "Primera";
    const second = canvasFixture();
    second.canvas.title = "Segunda";
    storeVersions({ id: "v1", label: "Primera", state: first }, { id: "v2", label: "Segunda", state: second });
    startWithHandoff();
    await screen.findByText("Canvas surface");

    await openVersion(/^Primera/);
    expect(viewing("Primera")).toBeInTheDocument();
    const before = labels().length;
    // Well inside the settle window: a real edit, not the version settling.
    act(() => dagStoreApi.setState({ edges: [] }));
    expect(viewing("Primera")).not.toBeInTheDocument();

    await openVersion(/^Segunda/);
    expect(labels()).toHaveLength(before + 1);
    expect(labels().at(-1)).toBe(t("shell.versions.beforeOpening", { label: "Segunda" }));
  });

  it("never absorbs an edit made right after saving a version", async () => {
    const other = canvasFixture();
    other.canvas.title = "Otra";
    storeVersions({ id: "v1", label: "Otra", state: other });
    startWithHandoff();
    await screen.findByText("Canvas surface");

    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: t("shell.versions.save") }));
    fireEvent.change(screen.getByRole("textbox", { name: t("shell.versions.nameLabel") }), { target: { value: "Guardada" } });
    fireEvent.click(screen.getByRole("button", { name: t("shell.versions.saveButton") }));
    expect(viewing("Guardada")).toBeInTheDocument();
    act(() => dagStoreApi.setState({ edges: [] }));
    expect(viewing("Guardada")).not.toBeInTheDocument();

    await openVersion(/^Otra/);
    expect(labels()).toEqual(["Otra", "Guardada", t("shell.versions.beforeOpening", { label: "Otra" })]);
  });

  it("keeps the version badge while the opened version only settles its layout", async () => {
    const first = canvasFixture();
    first.canvas.title = "Primera";
    storeVersions({ id: "v1", label: "Primera", state: first });
    startWithHandoff();
    await screen.findByText("Canvas surface");
    await openVersion(/^Primera/);
    // The fixture's frame bounds do not match its step: opening normalizes them, which is not an edit.
    expect(viewing("Primera")).toBeInTheDocument();
    await openVersion(/^Primera/);
    expect(labels().filter((label) => label?.startsWith("Antes de abrir"))).toHaveLength(1);
  });

  it("asks before replacing the analysis with a version of another analysis", async () => {
    const foreign = canvasFixture();
    foreign.canvas.id = "other-analysis";
    foreign.canvas.title = "Ajeno";
    storeVersions({ id: "x1", label: "Ajeno", state: foreign });
    startWithHandoff();
    await screen.findByText("Canvas surface");
    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /^Ajeno/ }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.versions.openForeignConfirm") }));
    await act(async () => {});
    expect(canvasStoreApi.getState().id).toBe("other-analysis");
    // The replaced analysis stays reachable: its backup is listed under the other analyses now.
    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    const other = within(screen.getByRole("menu")).getByRole("group", { name: t("shell.versions.otherGroupName") });
    expect(within(other).getByRole("menuitem", { name: new RegExp(t("shell.versions.beforeOpening", { label: "Ajeno" })) })).toBeInTheDocument();
  });

  async function importCopy(state: ReturnType<typeof canvasFixture>, name = "colega.vistrace") {
    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: t("shell.titleCard.importCopy") }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.importCopy.chooseFile") }));
    const file = new File([JSON.stringify(state)], name, { type: "application/json" });
    if (typeof file.text !== "function") Object.defineProperty(file, "text", { value: async () => JSON.stringify(state) });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await act(async () => {});
  }

  it("saves the current content as a version before opening a copy", async () => {
    startWithHandoff();
    await screen.findByText("Canvas surface");
    const copy = canvasFixture();
    copy.canvas.id = "colleague-analysis";
    copy.canvas.title = "De un colega";
    await importCopy(copy);
    expect(canvasStoreApi.getState().title).toBe("De un colega");
    const snapshots = canvasStoreApi.getState().snapshots;
    expect(snapshots.map((snapshot) => snapshot.label)).toEqual([t("shell.versions.beforeImport", { file: "colega.vistrace" })]);
    expect(JSON.parse(snapshots[0].data).canvas).toMatchObject({ id: "canvas", title: "Canvas" });
    // Listed (under the other analyses) and openable after the import.
    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    const other = within(screen.getByRole("menu")).getByRole("group", { name: t("shell.versions.otherGroupName") });
    expect(within(other).getAllByRole("menuitem")).toHaveLength(1);
  });

  it("does not save a backup before opening a copy when the content is the newest version", async () => {
    const current = canvasFixture();
    storeVersions({ id: "v1", label: "Igual", state: current });
    startWithHandoff();
    await screen.findByText("Canvas surface");
    const copy = canvasFixture();
    copy.canvas.id = "colleague-analysis";
    await importCopy(copy);
    expect(labels()).toEqual(["Igual"]);
  });

  it("does not save a backup when the file is not a valid copy", async () => {
    startWithHandoff();
    await screen.findByText("Canvas surface");
    fireEvent.click(screen.getByRole("button", { name: t("shell.titleCard.menu") }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: t("shell.titleCard.importCopy") }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.importCopy.chooseFile") }));
    const file = new File(["no es json"], "roto.vistrace");
    if (typeof file.text !== "function") Object.defineProperty(file, "text", { value: async () => "no es json" });
    await act(async () => {
      fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, { target: { files: [file] } });
    });
    await act(async () => {});
    expect(labels()).toEqual([]);
    expect(canvasStoreApi.getState().title).toBe("Canvas");
  });
});
