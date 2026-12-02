import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import CanvasApp from "./CanvasApp";
import { canvasFixture, iberoContext } from "@/test/iberoFixtures";
import { canvasStoreApi } from "@/stores/canvasStore";
import { dagStoreApi } from "@/stores/dagStore";
import { dataStoreApi } from "@/stores/dataStore";
import { useIberoStore } from "@/stores/iberoStore";

const duckDBState = vi.hoisted(() => ({ ready: true, loading: false, error: null as string | null }));
vi.mock("@/hooks/useDuckDB", () => ({ useDuckDB: () => duckDBState }));
vi.mock("./InfiniteCanvas", () => ({ default: () => <div>Canvas surface</div> }));

beforeEach(() => {
  sessionStorage.clear();
  Object.assign(duckDBState, { ready: true, loading: false, error: null });
  dataStoreApi.setState({ tables: [], initialized: false, loading: false, error: null });
  dagStoreApi.setState({ nodes: {}, edges: [] });
  useIberoStore.getState().setContext(null);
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
    const ibero = sessionStorage.getItem("vistrace-ibero");
    expect(ibero).not.toBeNull();
    const snapshots = [{ id: "snapshot", timestamp: "saved", data: JSON.stringify(canvasFixture()) }];
    localStorage.setItem("vistrace-snapshots", JSON.stringify(snapshots));
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("null")));
    render(<CanvasApp />);
    expect(await screen.findByText("Canvas surface")).toBeInTheDocument();
    expect(sessionStorage.getItem("vistrace-ibero")).toBe(ibero);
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
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el canvas");
    expect(screen.queryByText("Canvas surface")).not.toBeInTheDocument();
    expect(canvasStoreApi.getState().pages).toEqual(original.canvas.pages);
    expect(sessionStorage.getItem("vistrace-handoff")).not.toBeNull();
    vi.useFakeTimers();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});


describe("sample data restoration", () => {
  it.each([true, false])("remaps the returned upload name in SQL and sources (source present: %s)", async (withSource) => {
    const state = canvasFixture();
    state.dag.nodes.source.config = { tableName: "sample_data", filters: [] };
    state.dag.nodes.query = { ...state.dag.nodes.source, id: "query", type: "sql", config: {
      query: "SELECT 'sample_data' AS label FROM sample_data", autoRun: true,
    } };
    if (!withSource) {
      delete state.dag.nodes.source;
      delete state.dag.nodes.result;
      state.dag.edges = [];
    }
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/sample_data.csv") return new Response("value\n1");
      if (url.includes("/files/upload")) return new Response(JSON.stringify({ tableName: "sample_data_1", columns: [], rowCount: 1 }));
      if (url.includes("/analysis/map-flows")) return new Response("[]");
      if (url.includes("/query/execute-limited")) return new Response(JSON.stringify({ columns: [], rows: [], totalRows: 0, sql: "" }));
      return new Response(JSON.stringify({ state }));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<CanvasApp />);
    await waitFor(() => expect(dagStoreApi.getState().nodes.query?.config).toMatchObject({
      query: `SELECT 'sample_data' AS label FROM "sample_data_1"`,
    }));
    if (withSource) expect(dagStoreApi.getState().nodes.source.config).toMatchObject({ tableName: "sample_data_1" });
    await waitFor(() => expect(dagStoreApi.getState().nodes.query.status).toBe("success"));
    expect(dataStoreApi.getState().tables.map((table) => table.name)).toEqual(["sample_data_1"]);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/sample_data.csv")).toHaveLength(1);
  });
});

describe("catalog load failure", () => {
  it("shows the existing retry screen when table initialization fails", async () => {
    Object.assign(duckDBState, { ready: false, error: "Error 503" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("null")));
    render(<CanvasApp />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el catálogo");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByText("Canvas surface")).not.toBeInTheDocument();
  });
});
