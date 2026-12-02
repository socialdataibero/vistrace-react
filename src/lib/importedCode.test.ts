import { describe, expect, it } from "vitest";
import { markImportedCodeUntrusted } from "@/lib/importedCode";
import { PersistedAppState } from "@/lib/persistence";

const state = {
  version: 1,
  savedAt: "",
  nodePositions: {},
  canvas: { id: "c", title: "t", pages: [], currentPageId: "p", focusMode: false },
  dag: {
    nodes: {
      js: { id: "js", type: "javascript", pageId: "p", config: { code: "return input;" }, inputIds: [] },
      chart: { id: "chart", type: "chart", pageId: "p", config: { customEnabled: true, customCode: "fetch('x'); Plot.plot({})" }, inputIds: [] },
      sql: { id: "sql", type: "sql", pageId: "p", config: { query: "SELECT 1" }, inputIds: [] },
    },
    edges: [],
  },
} as unknown as PersistedAppState;

describe("markImportedCodeUntrusted", () => {
  it("marks only JavaScript nodes and keeps their code", () => {
    const marked = markImportedCodeUntrusted(state);
    expect(marked.dag.nodes.js.config).toEqual({ code: "return input;", untrusted: true });
    expect(marked.dag.nodes.sql.config).toEqual({ query: "SELECT 1" });
  });

  it("turns off custom chart code so it does not run on load", () => {
    const marked = markImportedCodeUntrusted(state);
    expect(marked.dag.nodes.chart.config).toEqual({ customEnabled: false, customCode: "fetch('x'); Plot.plot({})" });
  });
});
