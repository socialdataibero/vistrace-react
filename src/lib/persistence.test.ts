import { describe, expect, it, vi } from "vitest";
import {
  buildPersistedAppState,
  buildSafeVistraceTitle,
  buildVistraceFile,
  parsePersistedAppState,
  parseVistraceFile,
  readPersistedUploadedTables,
  writePersistedUploadedTables,
} from "@/lib/persistence";
import type { PersistedAppState, VistraceExportedTable } from "@/lib/persistence";

function createPersistedState(): PersistedAppState {
  return {
    version: 1,
    savedAt: "2025-01-01T00:00:00.000Z",
    nodePositions: {
      node1: { x: 10, y: 20 },
    },
    nodeSizes: {
      node1: { width: 320, height: 220 },
    },
    frames: [
      {
        id: "frame-1",
        pageId: "page-1",
        name: "Frame",
        x: 0,
        y: 0,
        width: 300,
        height: 200,
        nodeIds: ["node1"],
      },
    ],
    canvas: {
      id: "canvas-1",
      title: "vistrace",
      pages: [{ id: "page-1", name: "Page 1", order: 0 }],
      currentPageId: "page-1",
      focusMode: false,
    },
    dag: {
      nodes: {},
      edges: [],
    },
  };
}

describe("parsePersistedAppState", () => {
  it("restores the empty config of a node saved by a store that drops empty objects", () => {
    const state = createPersistedState();
    state.dag.nodes.chart = { id: "chart", type: "chart", pageId: "page-1", inputIds: [], status: "idle", result: null } as unknown as PersistedAppState["dag"]["nodes"][string];
    expect(parsePersistedAppState(JSON.stringify(state))?.dag.nodes.chart.config).toEqual({});
  });

  it("normalizes legacy state without nodeIds on frames", () => {
    const legacy = JSON.stringify({
      nodePositions: { node1: { x: 10, y: 20 } },
      canvas: {
        id: "canvas-1",
        title: "Legacy",
        pages: [{ id: "page-1", name: "Page 1", order: 0 }],
        currentPageId: "page-1",
        focusMode: false,
      },
      dag: {
        nodes: {},
        edges: [],
      },
      frames: [
        {
          id: "frame-1",
          pageId: "page-1",
          name: "Frame",
          x: 0,
          y: 0,
          width: 100,
          height: 100,
        },
      ],
    });

    expect(parsePersistedAppState(legacy)).toMatchObject({
      version: 2,
      frames: [
        {
          id: "frame-1",
          nodeIds: [],
        },
      ],
    });
  });

  it("raises persisted source nodes to the new minimum height", () => {
    const state = createPersistedState();
    state.nodeSizes = {
      source: { width: 320, height: 220 },
      group: { width: 320, height: 220 },
      sql: { width: 320, height: 220 },
    };
    state.dag.nodes = {
      source: {
        id: "source",
        type: "from",
        config: {},
        inputIds: [],
        result: null,
        status: "idle",
        pageId: "page-1",
      },
      group: {
        id: "group",
        type: "group",
        config: {},
        inputIds: [],
        result: null,
        status: "idle",
        pageId: "page-1",
      },
      sql: {
        id: "sql",
        type: "sql",
        config: {},
        inputIds: [],
        result: null,
        status: "idle",
        pageId: "page-1",
      },
    };

    expect(parsePersistedAppState(JSON.stringify(state))).toMatchObject({
      nodeSizes: {
        source: { width: 320, height: 405 },
        group: { width: 320, height: 769 },
        sql: { width: 320, height: 485 },
      },
    });
  });

  it("resets legacy auto-sized table nodes back to the natural default height", () => {
    const state = createPersistedState();
    state.nodeSizes = {
      source: { width: 320, height: 405 },
      group: { width: 320, height: 769 },
      table: { width: 320, height: 400 },
    };
    state.dag.nodes = {
      source: {
        id: "source",
        type: "from",
        config: {},
        inputIds: [],
        result: null,
        status: "idle",
        pageId: "page-1",
      },
      group: {
        id: "group",
        type: "group",
        config: {},
        inputIds: [],
        result: null,
        status: "idle",
        pageId: "page-1",
      },
      table: {
        id: "table",
        type: "table",
        config: {},
        inputIds: [],
        result: null,
        status: "idle",
        pageId: "page-1",
      },
    };

    expect(parsePersistedAppState(JSON.stringify(state))).toMatchObject({
      nodeSizes: {
        source: { width: 320, height: 405 },
        group: { width: 320, height: 769 },
        table: { width: 320, height: 315 },
      },
    });
  });

  it("keeps the height of a manually resized node in a newly saved canvas", () => {
    const { canvas, nodePositions } = createPersistedState();
    const nodeSizes = { node1: { width: 320, height: 700 } };
    const state = buildPersistedAppState({
      canvas,
      nodePositions,
      nodeSizes,
      dag: {
        edges: [],
        nodes: {
          node1: {
            id: "node1",
            type: "join",
            config: {},
            inputIds: [],
            result: null,
            status: "idle",
            pageId: "page-1",
          },
        },
      },
    });
    expect(parsePersistedAppState(JSON.stringify(state))?.nodeSizes).toEqual(nodeSizes);
  });
});

describe("buildPersistedAppState", () => {
  it("stamps the current time and normalizes frames", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-02-03T04:05:06.000Z"));

    const state = buildPersistedAppState({
      nodePositions: {},
      canvas: {
        id: "canvas-1",
        title: "New",
        pages: [{ id: "page-1", name: "Page 1", order: 0 }],
        currentPageId: "page-1",
        focusMode: false,
      },
      dag: {
        nodes: {},
        edges: [],
      },
      frames: [
        {
          id: "frame-1",
          pageId: "page-1",
          name: "Frame",
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          nodeIds: ["node1"],
        },
      ],
    });

    expect(state.savedAt).toBe("2025-02-03T04:05:06.000Z");
    expect(state.version).toBe(2);
    expect(state.frames?.[0]?.nodeIds).toEqual(["node1"]);

    vi.useRealTimers();
  });
});

describe("vistrace file helpers", () => {
  it("sanitizes exported titles into safe filenames", () => {
    expect(buildSafeVistraceTitle("  Sales Dashboard 2025 / LATAM  ")).toBe(
      "sales-dashboard-2025-latam"
    );
  });

  it("round-trips the modern file format", () => {
    const appState = createPersistedState();
    const tables: VistraceExportedTable[] = [
      {
        name: "orders",
        columns: [{ name: "amount", type: "INTEGER", nullable: false }],
        rowCount: 1,
        rows: [{ amount: 10 }],
      },
    ];

    const parsed = parseVistraceFile(JSON.stringify(buildVistraceFile(appState, tables)));

    expect(parsed).toMatchObject({
      format: "vistrace",
      appState: {
        canvas: { title: "vistrace" },
      },
      data: {
        tables: [{ name: "orders", rowCount: 1 }],
      },
    });
  });

  it("rejects files without a canvas graph or with nameless tables", () => {
    expect(parseVistraceFile(JSON.stringify({ format: "vistrace", appState: { canvas: {} } }))).toBeNull();
    expect(parseVistraceFile(JSON.stringify({ format: "vistrace", appState: { canvas: {}, dag: { nodes: {} } } }))).toBeNull();
    const parsed = parseVistraceFile(JSON.stringify({
      format: "vistrace",
      appState: { canvas: {}, dag: { nodes: {}, edges: [] } },
      data: { tables: [{ rows: [] }, { name: "ok", rows: [] }] },
    }));
    expect(parsed?.data.tables.map((table) => table.name)).toEqual(["ok"]);
  });
});

describe("uploaded tables persistence", () => {
  it("filters invalid rows when reading uploaded tables", () => {
    writePersistedUploadedTables([
      {
        name: "valid_table",
        columns: [{ name: "id", type: "INTEGER", nullable: false }],
        rowCount: 1,
        rows: [{ id: 1 }],
      },
    ]);

    localStorage.setItem(
      "vistrace-uploaded-tables",
      JSON.stringify([
        ...readPersistedUploadedTables(),
        { invalid: true },
      ])
    );

    expect(readPersistedUploadedTables()).toEqual([
      {
        name: "valid_table",
        columns: [{ name: "id", type: "INTEGER", nullable: false }],
        rowCount: 1,
        rows: [{ id: 1 }],
      },
    ]);
  });
});
