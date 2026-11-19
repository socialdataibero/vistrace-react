import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { canvasStoreApi } from "@/stores/canvasStore";
import { dagStoreApi } from "@/stores/dagStore";
import { useIberoStore } from "@/stores/iberoStore";
import { iberoContext } from "@/test/iberoFixtures";
import { useIberoAnalysisTitle } from "./useIberoAnalysisTitle";

function setup(title: string, pageAnalysisId = "a1") {
  useIberoStore.getState().setContext({ ...iberoContext(), analysisId: "a1", analysisTitle: "prueba 2" });
  canvasStoreApi.setState({
    title,
    pages: [{ id: "p", name: "Page 1", order: 0, iberoAnalysisId: pageAnalysisId }],
    currentPageId: "p",
  });
}

beforeEach(() => {
  useIberoStore.getState().setContext(null);
  dagStoreApi.setState({
    nodes: {
      source: { id: "source", type: "from", pageId: "p", config: { tableName: "ventas", filters: [] }, inputIds: [], status: "idle", result: null },
    },
    edges: [],
  });
});

describe("useIberoAnalysisTitle", () => {
  it.each(["Untitled Canvas", "", "Análisis sin título", "Análisis — ventas"])("replaces the placeholder %j", (title) => {
    setup(title);
    renderHook(() => useIberoAnalysisTitle(true, false));
    expect(canvasStoreApi.getState().title).toBe("prueba 2");
  });

  it("keeps a title that only looks generated: its suffix is not a source table", () => {
    setup("Análisis — mi resumen");
    renderHook(() => useIberoAnalysisTitle(true, false));
    expect(canvasStoreApi.getState().title).toBe("Análisis — mi resumen");
  });

  it("keeps a title the person chose", () => {
    setup("Mi análisis");
    renderHook(() => useIberoAnalysisTitle(true, false));
    expect(canvasStoreApi.getState().title).toBe("Mi análisis");
  });

  it("does nothing when the current page belongs to another analysis", () => {
    setup("Untitled Canvas", "otro");
    renderHook(() => useIberoAnalysisTitle(true, false));
    expect(canvasStoreApi.getState().title).toBe("Untitled Canvas");
  });

  it("does nothing for guests or before hydration", () => {
    setup("Untitled Canvas");
    renderHook(() => useIberoAnalysisTitle(true, true));
    expect(canvasStoreApi.getState().title).toBe("Untitled Canvas");
    renderHook(() => useIberoAnalysisTitle(false, false));
    expect(canvasStoreApi.getState().title).toBe("Untitled Canvas");
  });

  it("does nothing without an analysis title in the context", () => {
    setup("Untitled Canvas");
    useIberoStore.getState().setContext({ ...iberoContext(), analysisId: "a1", analysisTitle: undefined });
    renderHook(() => useIberoAnalysisTitle(true, false));
    expect(canvasStoreApi.getState().title).toBe("Untitled Canvas");
  });

  it("applies only once per analysis, so clearing the title later is respected", () => {
    setup("Untitled Canvas");
    renderHook(() => useIberoAnalysisTitle(true, false));
    expect(canvasStoreApi.getState().title).toBe("prueba 2");
    act(() => canvasStoreApi.getState().setTitle(""));
    expect(canvasStoreApi.getState().title).toBe("");
  });
});
