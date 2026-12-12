import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t, tp } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import type { DAGNode } from "@/engine/types";
import type { ColumnInfo } from "@/types/nodes";
import { CHART_RUN_MARKER_PREFIX, type CodeChartState } from "./sandbox/CodeChartSurface";
import { forgetCodeChartReport, getCodeChartReport, requestCodeChartRerun } from "./sandbox/codeChartReports";

type SurfaceProps = { className?: string; title: string; runToken: number; code: string; rows: unknown[]; totalRows: number; onState: (state: CodeChartState) => void };
const surface = vi.hoisted(() => ({
  props: null as SurfaceProps | null,
  /** When set, the fake surface calls it from its own effect each time the code it receives changes. */
  onCodeEffect: null as ((props: SurfaceProps) => void) | null,
}));

vi.mock("./sandbox/CodeChartSurface", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sandbox/CodeChartSurface")>();
  return {
    ...actual,
    default: function FakeSurface(props: SurfaceProps) {
      surface.props = props;
      // The real surface starts a draw from an effect when the code changes, before its parents' effects run.
      React.useEffect(() => {
        surface.onCodeEffect?.(props);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [props.code]);
      return <iframe data-testid="surface" title={props.title} className={props.className} />;
    },
  };
});

const { upstream, updateNodeConfig, links } = vi.hoisted(() => ({
  links: { ids: ["up"] as string[] },
  upstream: {
    id: "up",
    status: undefined as string | undefined,
    result: {
      columns: [{ name: "region", type: "VARCHAR" }, { name: "ventas", type: "DOUBLE" }] as { name: string; type: string }[],
      rows: [{ region: "a", ventas: 1 }, { region: "b", ventas: 2 }] as Record<string, unknown>[],
      totalRows: undefined as number | undefined,
    },
  },
  updateNodeConfig: vi.fn(),
}));

vi.mock("@/stores/dagStore", () => {
  const state = { updateNodeConfig, getUpstreamNodeIds: () => links.ids, nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

// Pass-through wrappers: they behave as the real modules and let a test count the generations or make them fail.
const generation = vi.hoisted(() => ({ calls: 0, failure: null as Error | null }));

vi.mock("./program/generate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./program/generate")>();
  return {
    ...actual,
    generateChartCode: (...args: Parameters<typeof actual.generateChartCode>) => {
      generation.calls += 1;
      return actual.generateChartCode(...args);
    },
  };
});

vi.mock("./program/clean/resolve", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./program/clean/resolve")>();
  return {
    ...actual,
    resolveChartProgram: (...args: Parameters<typeof actual.resolveChartProgram>) => {
      if (generation.failure) throw generation.failure;
      return actual.resolveChartProgram(...args);
    },
  };
});

// Pass-through wrapper: the real filter of the notes, unless a test asks to see every note (then the guarantees of
// the step that the hidden missing-filas note would otherwise cover are tested whatever SHOW_MISSING_FILAS_NOTE is).
const notesFilter = vi.hoisted(() => ({ showAll: false }));

vi.mock("./codeHeader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./codeHeader")>();
  return {
    ...actual,
    visibleCodeHeaderNotes: (...args: Parameters<typeof actual.visibleCodeHeaderNotes>) =>
      notesFilter.showAll ? args[0] : actual.visibleCodeHeaderNotes(...args),
  };
});

// Pass-through wrapper: records when the step asks for the line of a syntax error (it loads the grammar).
const syntaxLineCalls = vi.hoisted(() => ({ enabled: [] as boolean[] }));

vi.mock("./syntaxErrorLine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./syntaxErrorLine")>();
  return {
    ...actual,
    useSyntaxErrorLine: (...args: Parameters<typeof actual.useSyntaxErrorLine>) => {
      syntaxLineCalls.enabled.push(args[0]);
      return actual.useSyntaxErrorLine(...args);
    },
  };
});

import CodeChartStep, { CODE_STEP_LIVE_DELAY_MS, INPUT_NOTICE_DELAY_MS, buildCodeStepStarter, buildCodeStepStarterWithHeader, codeChartInputState } from "./CodeChartStep";
import { SHOW_CODE_STRUCTURE_HELP } from "./CodeStructureHelp";
import { buildStarterHeader, SHOW_MISSING_FILAS_NOTE } from "./codeHeader";
import ChartNodeBody from "./ChartNode";
import ChartCodeCard from "./ChartCodeCard";

const DEFAULT_RESULT = { ...upstream.result };
const RESULT_OBJECT = upstream.result;
/** Puts the previous step in a state of the store: its status and its result (null = no result). */
const setUpstream = (status: string | undefined, result: { columns?: unknown[]; rows: Record<string, unknown>[] } | null) => {
  const target = upstream as unknown as { status?: string; result: unknown };
  target.status = status;
  target.result = result === null ? null : { columns: DEFAULT_RESULT.columns, totalRows: undefined, ...result };
};
const node = (config: Record<string, unknown>) => ({ id: "c1", type: "chart", config: { variant: "code", customEnabled: true, ...config } } as unknown as DAGNode);
const patches = () => updateNodeConfig.mock.calls.map((call) => call[1] as Record<string, unknown>);
const editor = () => screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement;
const emit = (state: CodeChartState) => act(() => surface.props!.onState(state));
const type = (value: string) => fireEvent.change(editor(), { target: { value } });
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const chartArea = (container: HTMLElement) => container.querySelector(".flex-1.min-w-0.min-h-0") as HTMLElement;
const leftSide = (container: HTMLElement) => container.querySelector(".w-64.flex-shrink-0") as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  updateNodeConfig.mockClear();
  surface.props = null;
  generation.calls = 0;
  generation.failure = null;
  notesFilter.showAll = false;
  window.localStorage.clear();
  links.ids = ["up"];
  upstream.status = undefined;
  upstream.result = RESULT_OBJECT;
  Object.assign(upstream.result, DEFAULT_RESULT);
});

afterEach(() => {
  vi.useRealTimers();
});

const header = () => [`// ${t("charts.codeStep.starterLine1")}`, `// ${t("charts.codeStep.starterLine2")}`].join("\n");

/** The acceptance dataset: 16 products, 48 rows, prices below 1000. */
const PRODUCTS = ["Laptop", "Monitor", "Teclado", "Mouse", "Audífonos", "Cámara web", "Bocina", "Micrófono", "Router", "Disco SSD", "Memoria USB", "Tableta", "Impresora", "Escáner", "Proyector", "Cargador"];
const ACCEPTANCE_ROWS = PRODUCTS.flatMap((product, i) => [0, 1, 2].map((k) => ({ product, price: Math.round((40 + ((i * 53 + k * 31) % 900)) * 100) / 100, region: ["Norte", "Centro", "Sur"][(i + k) % 3] })));
const ACCEPTANCE_COLUMNS: ColumnInfo[] = [{ name: "product", type: "VARCHAR", nullable: true }, { name: "price", type: "DOUBLE", nullable: true }, { name: "region", type: "VARCHAR", nullable: true }];

const STARTER_WITH_ROWS = `${header()}
Plot.plot({
  width,
  height,
  marginBottom: 59,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { tickRotate: -45, label: null },
  y: { label: "price" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`;

const STARTER_WITHOUT_ROWS = `${header()}
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: null },
  y: { label: "valor" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "categoria",
      y: "valor",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "categoria",
      y: "valor"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`;

const withHeader = (columns: ColumnInfo[], body: string) => `${buildStarterHeader(columns)}\n${body}`;

describe("CodeChartStep starter", () => {
  it("is the clean vertical bar code over the upstream columns and rows, JSON-escaped, and draws without writing", () => {
    upstream.result.columns = [{ name: 'a"b', type: "VARCHAR" }, { name: "x", type: "VARCHAR" }, { name: "avg_price", type: "DOUBLE" }];
    upstream.result.rows = [{ 'a"b': "uno", x: "p", avg_price: 1.5 }, { 'a"b': "dos", x: "q", avg_price: 2.5 }];
    render(<CodeChartStep node={node({})} />);
    const value = editor().value;
    expect(value.startsWith(`${buildStarterHeader(upstream.result.columns as ColumnInfo[])}\n${header()}\nPlot.plot({`)).toBe(true);
    expect(value).toBe(buildCodeStepStarterWithHeader(upstream.result.columns as ColumnInfo[], upstream.result.rows));
    expect(value).toContain('x: "a\\"b"');
    expect(value).toContain('y: "avg_price"');
    expect(value).toContain('{ y: "mean" }');
    expect(value).toContain("Plot.barY(");
    expect(value).not.toContain("function");
    expect(surface.props?.code).toBe(value);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("with rows: margins, rotation and formats come from the rows (acceptance dataset)", () => {
    expect(buildCodeStepStarter(ACCEPTANCE_COLUMNS, ACCEPTANCE_ROWS)).toBe(STARTER_WITH_ROWS);
  });

  it("without rows: the generic text, and the fallback names without columns", () => {
    expect(buildCodeStepStarter([], [])).toBe(STARTER_WITHOUT_ROWS);
    // The rows decide the numbers: the same columns without rows give the generic margins.
    const generic = buildCodeStepStarter(ACCEPTANCE_COLUMNS, []);
    expect(generic).toContain("marginBottom: 36,");
    expect(generic).toContain("marginLeft: 36,");
    expect(generic).not.toContain("tickRotate");
  });

  it("uses the second column when none is numeric", () => {
    const text = buildCodeStepStarter([{ name: "a", type: "VARCHAR", nullable: true }, { name: "b", type: "VARCHAR", nullable: true }], []);
    expect(text).toContain('x: "a"');
    expect(text).toContain('y: "b"');
    expect(text).toContain('{ y: "sum" }');
  });

  it("the step shows the starter for its rows", () => {
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = ACCEPTANCE_ROWS;
    render(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(withHeader(ACCEPTANCE_COLUMNS, STARTER_WITH_ROWS));
  });

  it("the starter follows the columns until the person edits it", () => {
    const { rerender } = render(<CodeChartStep node={node({})} />);
    upstream.result.columns = [{ name: "pais", type: "VARCHAR" }, { name: "total", type: "DOUBLE" }];
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toContain('x: "pais"');
    expect(editor().value).toContain('y: "total"');
    expect(editor().value).toBe(buildCodeStepStarterWithHeader(upstream.result.columns as ColumnInfo[], upstream.result.rows));
    type("mío");
    upstream.result.columns = [{ name: "otra", type: "VARCHAR" }];
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe("mío");
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("the starter follows the rows until the person edits it", () => {
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = [];
    const { rerender } = render(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(buildCodeStepStarterWithHeader(ACCEPTANCE_COLUMNS, []));
    upstream.result.rows = ACCEPTANCE_ROWS;
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(withHeader(ACCEPTANCE_COLUMNS, STARTER_WITH_ROWS));
    type("mío");
    upstream.result.rows = ACCEPTANCE_ROWS.slice(0, 3);
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe("mío");
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("once code is saved the starter is no longer used, whatever the rows", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = ACCEPTANCE_ROWS;
    rerender(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(editor().value).toBe("x()");
    expect(surface.props?.code).toBe("x()");
  });
});

describe("CodeChartStep starter only while nothing is saved", () => {
  it("with saved code the starter is never built: on mount, a data refresh or a column change", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    upstream.result.rows = ACCEPTANCE_ROWS;
    rerender(<CodeChartStep node={node({ customCode: "x()" })} />);
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    rerender(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(generation.calls).toBe(0);
    expect(editor().value).toBe("x()");
    expect(surface.props?.code).toBe("x()");
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("saved blank code builds no starter either, and shows the empty pill", () => {
    render(<CodeChartStep node={node({ customCode: " " })} />);
    expect(generation.calls).toBe(0);
    expect(screen.getByText(t("charts.codeStep.empty"))).toBeTruthy();
  });

  it("when the saved code goes away (undo) the editor shows the starter for today's rows", () => {
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = ACCEPTANCE_ROWS;
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(withHeader(ACCEPTANCE_COLUMNS, STARTER_WITH_ROWS));
    expect(surface.props?.code).toBe(withHeader(ACCEPTANCE_COLUMNS, STARTER_WITH_ROWS));
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("our own first save keeps the draft and stops building the starter", () => {
    const { rerender } = render(<CodeChartStep node={node({})} />);
    const starter = editor().value;
    type(`${starter} `);
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(patches()).toEqual([{ customCode: `${starter} `, customEnabled: true }]);
    generation.calls = 0;
    rerender(<CodeChartStep node={node({ customCode: `${starter} ` })} />);
    upstream.result.rows = ACCEPTANCE_ROWS;
    rerender(<CodeChartStep node={node({ customCode: `${starter} ` })} />);
    expect(editor().value).toBe(`${starter} `);
    expect(generation.calls).toBe(0);
  });
});

describe("CodeChartStep when the starter cannot be generated", () => {
  const overflow = () => new RangeError("Maximum call stack size exceeded");

  it("without saved code the step renders with an empty starter and writes nothing", () => {
    generation.failure = overflow();
    expect(() => render(<CodeChartStep node={node({})} />)).not.toThrow();
    expect(editor().value).toBe("");
    advance(5000);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("with saved code the step draws it as always", () => {
    generation.failure = overflow();
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(editor().value).toBe("x()");
    expect(surface.props?.code).toBe("x()");
  });

  it("presentation mode renders", () => {
    generation.failure = overflow();
    expect(() => render(<CodeChartStep presentationMode node={node({})} />)).not.toThrow();
    expect(() => render(<CodeChartStep presentationMode node={node({ customCode: "x()" })} />)).not.toThrow();
  });
});

describe("CodeChartStep what is drawn", () => {
  it("no rows and no saved code: the pill, no surface", () => {
    upstream.result.rows = [];
    render(<CodeChartStep node={node({})} />);
    expect(screen.getByText(t("charts.codeStep.connectOrWrite"))).toBeTruthy();
    expect(screen.queryByTestId("surface")).toBeNull();
  });

  it("saved code and no rows: the sandbox draws it with no rows", () => {
    upstream.result.rows = [];
    render(<CodeChartStep node={node({ customCode: "d3.create('svg').node()" })} />);
    expect(surface.props?.code).toBe("d3.create('svg').node()");
    expect(surface.props?.rows).toEqual([]);
  });

  it("saved blank code: the empty pill", () => {
    render(<CodeChartStep node={node({ customCode: "  " })} />);
    expect(screen.getByText(t("charts.codeStep.empty"))).toBeTruthy();
    expect(screen.queryByTestId("surface")).toBeNull();
    expect(editor().value).toBe("  ");
  });

  it("names the chart like the catalog step names code charts", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(screen.getByTestId("surface").getAttribute("title")).toBe(t("charts.chart.descriptionCustom"));
    rerender(<CodeChartStep node={node({ customCode: "x()", title: "Ventas" })} />);
    expect(screen.getByTestId("surface").getAttribute("title")).toBe(t("charts.chart.descriptionCustomTitled", { title: "Ventas" }));
  });

  it("shows the warnings the code reports", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    expect(screen.getByRole("status").textContent).toContain(t("charts.warnings.title"));
  });

  it("words an unknown warning without the Datos tab", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    expect(screen.getByRole("status").textContent).toContain(t("charts.warnings.otherCode"));
  });

  it("the warnings stay while the next drawing is computed over the previous one", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    emit({ phase: "loading", hasDrawing: true });
    expect(screen.getByRole("status").textContent).toContain(t("charts.warnings.title"));
    emit({ phase: "drawn", warnings: [] });
    expect(screen.queryByRole("status")).toBeNull();
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    emit({ phase: "error", error: { kind: "runtime", message: "boom" }, hasDrawing: false });
    expect(screen.queryByText(t("charts.warnings.title"))).toBeNull();
  });
});

describe("CodeChartStep live update", () => {
  it("typing writes once after the pause, not before", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("y()");
    advance(CODE_STEP_LIVE_DELAY_MS - 1);
    expect(updateNodeConfig).not.toHaveBeenCalled();
    advance(1);
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
    expect(updateNodeConfig).toHaveBeenCalledWith("c1", { customCode: "y()", customEnabled: true });
    advance(5000);
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
  });

  it("typing again restarts the timer", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("y");
    advance(500);
    type("y(");
    advance(500);
    expect(updateNodeConfig).not.toHaveBeenCalled();
    advance(200);
    expect(patches()).toEqual([{ customCode: "y(", customEnabled: true }]);
  });

  it("a draft equal to the saved code writes nothing", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("x()");
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("the live write does not ask for a clean sandbox while the chart is running", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [] });
    type("y()");
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(surface.props?.runToken).toBe(0);
  });

  it.each<[string, CodeChartState]>([
    ["paused", { phase: "paused" }],
    ["timeout", { phase: "error", error: { kind: "timeout", message: "" }, hasDrawing: false }],
    ["environment", { phase: "error", error: { kind: "environment", message: "" }, hasDrawing: false }],
  ])("a stopped chart (%s) draws again on the next live write", (_name, state) => {
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit(state);
    type("y()");
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(patches()).toEqual([{ customCode: "y()", customEnabled: true }]);
    expect(surface.props?.runToken).toBe(1);
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBeNull();
  });

  it("«Ejecutar» writes at once and asks for a clean sandbox, even when nothing changed", () => {
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(updateNodeConfig).not.toHaveBeenCalled();
    expect(surface.props?.runToken).toBe(1);
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBeNull();
    type("y()");
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(patches()).toEqual([{ customCode: "y()", customEnabled: true }]);
    expect(surface.props?.runToken).toBe(2);
    advance(CODE_STEP_LIVE_DELAY_MS * 2);
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])("runs with %o + Enter", (modifier) => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("y()");
    fireEvent.keyDown(editor(), { key: "Enter", ...modifier });
    expect(patches()).toEqual([{ customCode: "y()", customEnabled: true }]);
    expect(surface.props?.runToken).toBe(1);
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(surface.props?.runToken).toBe(1);
  });

  it("leaving the editor saves the draft at once, without a clean sandbox", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("y()");
    fireEvent.blur(editor());
    expect(patches()).toEqual([{ customCode: "y()", customEnabled: true }]);
    expect(surface.props?.runToken).toBe(0);
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
    fireEvent.blur(editor());
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
  });

  it("leaving the editor right after fixing a stopped chart draws it again", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "error", error: { kind: "timeout", message: "" }, hasDrawing: false });
    type("y()");
    fireEvent.blur(editor());
    expect(patches()).toEqual([{ customCode: "y()", customEnabled: true }]);
    expect(surface.props?.runToken).toBe(1);
  });

  it("unmounting with a pending timer saves the draft", () => {
    const { unmount } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("y()");
    unmount();
    expect(patches()).toEqual([{ customCode: "y()", customEnabled: true }]);
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
  });

  it("an outside change of the code replaces the draft; the store echoing our own write does not", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("a");
    advance(CODE_STEP_LIVE_DELAY_MS);
    type("ab");
    // The store applies our write while the person keeps typing.
    rerender(<CodeChartStep node={node({ customCode: "a" })} />);
    expect(editor().value).toBe("ab");
    // Undo, redo or the assistant.
    rerender(<CodeChartStep node={node({ customCode: "de fuera" })} />);
    expect(editor().value).toBe("de fuera");
    advance(CODE_STEP_LIVE_DELAY_MS);
    expect(patches()).toEqual([{ customCode: "a", customEnabled: true }]);
    // Undo back to a step without code: the starter comes back.
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(buildCodeStepStarterWithHeader(upstream.result.columns as ColumnInfo[], upstream.result.rows));
  });

  it("undo of the assistant back to our last write replaces the draft", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "A0" })} />);
    type("A");
    advance(CODE_STEP_LIVE_DELAY_MS);
    rerender(<CodeChartStep node={node({ customCode: "A" })} />);
    // The assistant writes B; undo goes back to A.
    rerender(<CodeChartStep node={node({ customCode: "B" })} />);
    expect(editor().value).toBe("B");
    rerender(<CodeChartStep node={node({ customCode: "A" })} />);
    expect(editor().value).toBe("A");
  });

  it("undo and redo over our own writes replace the draft", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("A");
    advance(CODE_STEP_LIVE_DELAY_MS);
    rerender(<CodeChartStep node={node({ customCode: "A" })} />);
    type("AB");
    advance(CODE_STEP_LIVE_DELAY_MS);
    rerender(<CodeChartStep node={node({ customCode: "AB" })} />);
    rerender(<CodeChartStep node={node({ customCode: "A" })} />);
    expect(editor().value).toBe("A");
    rerender(<CodeChartStep node={node({ customCode: "AB" })} />);
    expect(editor().value).toBe("AB");
    expect(patches()).toEqual([{ customCode: "A", customEnabled: true }, { customCode: "AB", customEnabled: true }]);
  });

  it("never writes on mount, on column changes or with the starter untouched", () => {
    const { rerender } = render(<CodeChartStep node={node({})} />);
    upstream.result.columns = [{ name: "otra", type: "DOUBLE" }];
    rerender(<CodeChartStep node={node({})} />);
    advance(5000);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("no write ever carries variant or anything else", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    type("a");
    advance(CODE_STEP_LIVE_DELAY_MS);
    type("b");
    fireEvent.blur(editor());
    type("c");
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(patches()).toHaveLength(3);
    for (const patch of patches()) expect(Object.keys(patch).sort()).toEqual(["customCode", "customEnabled"]);
  });
});

describe("CodeChartStep errors", () => {
  it("a syntax error with a drawing on screen shows the note beside the editor and no block over the chart", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [] });
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected token '<b>'", line: 2 }, hasDrawing: true });
    const note = screen.getByRole("alert");
    expect(leftSide(container).contains(note)).toBe(true);
    expect(note.previousElementSibling?.contains(editor())).toBe(true);
    expect(note.textContent).toContain(t("charts.errors.codeSyntax"));
    expect(note.textContent).toContain("Unexpected token '<b>'");
    expect(note.querySelector("b")).toBeNull();
    expect(note.textContent).toContain(t("charts.errors.codeLine", { line: 2 }));
    expect(chartArea(container).querySelector('[role="alert"]')).toBeNull();
    expect(screen.getByTestId("surface").className).not.toContain("invisible");
  });

  it("the syntax note goes away when the saved code becomes blank", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [] });
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected end of input" }, hasDrawing: true });
    expect(screen.getByRole("alert")).toBeTruthy();
    rerender(<CodeChartStep node={node({ customCode: "" })} />);
    expect(screen.getByText(t("charts.codeStep.empty"))).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Unexpected end of input")).toBeNull();
  });

  it("a syntax error with nothing on screen shows the block in the chart area", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x(" })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected end of input" }, hasDrawing: false });
    const alert = screen.getByRole("alert");
    expect(chartArea(container).contains(alert)).toBe(true);
    expect(leftSide(container).querySelector('[role="alert"]')).toBeNull();
  });

  it("a runtime error shows the block in the chart area", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "error", error: { kind: "runtime", message: "boom", line: 1 }, hasDrawing: false });
    const alert = screen.getByRole("alert");
    expect(chartArea(container).contains(alert)).toBe(true);
    expect(alert.textContent).toContain("boom");
  });
});

describe("CodeChartStep layout", () => {
  it("the left side is a w-64 column whose only content is the card", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "// Filas: region (texto)\nx()" })} />);
    const column = leftSide(container);
    expect(column.className).toContain("w-64");
    expect(column.className).toContain("border-r");
    const items = column.querySelector(".space-y-2") as HTMLElement;
    expect(items.children).toHaveLength(1);
    expect(items.firstElementChild?.className).toContain("rounded-lg border border-gray-200");
    expect(items.firstElementChild?.contains(editor())).toBe(true);
    expect(column.querySelector("details")).toBeNull();
    expect(column.querySelector("p")).toBeNull();
  });

  it("code without a header: the card and then the notes list with the missing-filas note (while SHOW_MISSING_FILAS_NOTE)", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const items = leftSide(container).querySelector(".space-y-2") as HTMLElement;
    if (SHOW_MISSING_FILAS_NOTE) {
      expect(items.children).toHaveLength(2);
      expect(items.firstElementChild?.contains(editor())).toBe(true);
      const list = items.children[1] as HTMLElement;
      expect(list).toBe(screen.getByRole("list", { name: t("charts.codeStep.header.notesLabel") }));
      const notes = list.querySelectorAll("li");
      expect(notes).toHaveLength(1);
      expect(notes[0].textContent).toBe(t("charts.codeStep.header.missingFilas"));
    } else {
      expect(items.children).toHaveLength(1);
      expect(items.firstElementChild?.contains(editor())).toBe(true);
      expect(screen.queryByRole("list", { name: t("charts.codeStep.header.notesLabel") })).toBeNull();
    }
  });

  it("«Ejecutar» is a link inside the card header, with no accent button and no shortcut hint", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    expect(run.className).toContain("text-link-run-ink");
    expect(run.className).not.toContain("bg-accent-strong");
    expect(run.parentElement?.textContent).toContain(t("charts.code.heading"));
    const buttons = leftSide(container).querySelectorAll("button");
    expect(buttons).toHaveLength(SHOW_CODE_STRUCTURE_HELP ? 2 : 1);
    if (SHOW_CODE_STRUCTURE_HELP) expect([...buttons].find((button) => button !== run)?.textContent).toBe(t("charts.codeStep.help.button"));
  });

  it("the card header is the one of the «Código» tab: the title and «Ejecutar», nothing else", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "// Filas: product (texto), inexistente (texto)\nx()" })} />);
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    const header = run.parentElement as HTMLElement;
    expect(header.querySelectorAll("button")).toHaveLength(1);
    expect(header.children).toHaveLength(2);
    expect(header.firstElementChild?.className).toBe("text-[11px] font-medium text-ink-muted");
    expect(header.firstElementChild?.textContent).toBe(t("charts.code.heading"));
    // Same markup as the card alone (ChartCodeCard.tsx is the file of development).
    const alone = render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    const aloneHeader = (alone.container.firstElementChild as HTMLElement).firstElementChild as HTMLElement;
    expect(header.outerHTML).toBe(aloneHeader.outerHTML);
    expect(leftSide(container).contains(header)).toBe(true);
  });

  it("no uppercase label and no collapse button", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(container.querySelector(".uppercase")).toBeNull();
    expect(container.querySelector("label")).toBeNull();
    expect(container.querySelector("[aria-expanded]")).toBeNull();
  });

  it("notes when the code receives only part of the rows, under the card", () => {
    upstream.result.totalRows = 1200;
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const note = screen.getByText(t("charts.codeStep.truncatedInput", { shown: formatInteger(2), total: formatInteger(1200) }));
    expect(leftSide(container).contains(note)).toBe(true);
    expect(note.previousElementSibling?.contains(editor())).toBe(true);
    expect(surface.props?.totalRows).toBe(1200);
  });

  it("with both notes, the truncated one and then the syntax one come after the card", () => {
    upstream.result.totalRows = 1200;
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected token" }, hasDrawing: true });
    const truncated = screen.getByText(t("charts.codeStep.truncatedInput", { shown: formatInteger(2), total: formatInteger(1200) }));
    const syntax = screen.getByRole("alert");
    expect(truncated.previousElementSibling?.contains(editor())).toBe(true);
    expect(syntax.previousElementSibling).toBe(truncated);
    expect(leftSide(container).contains(syntax)).toBe(true);
  });

  it("no note when the code receives every row", () => {
    upstream.result.totalRows = 2;
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(container.textContent).not.toContain("El código recibe solo");
  });
});

describe("CodeChartStep starter with the header of the code standard", () => {
  it("with rows: the two header lines above the unchanged starter", () => {
    expect(buildCodeStepStarterWithHeader(ACCEPTANCE_COLUMNS, ACCEPTANCE_ROWS)).toBe(
      "// Forma: Columnas\n// Filas: product (texto), price (número), region (texto); una fila por …\n" + STARTER_WITH_ROWS,
    );
  });

  it("without rows: the same two header lines above the generic starter", () => {
    expect(buildCodeStepStarterWithHeader(ACCEPTANCE_COLUMNS, [])).toBe(
      "// Forma: Columnas\n// Filas: product (texto), price (número), region (texto); una fila por …\n" + buildCodeStepStarter(ACCEPTANCE_COLUMNS, []),
    );
  });

  it("no columns and no rows: the body's fallback names", () => {
    expect(buildCodeStepStarterWithHeader([], [])).toBe(
      "// Forma: Columnas\n// Filas: categoria (texto), valor (número); una fila por …\n" + STARTER_WITHOUT_ROWS,
    );
  });

  it("when generation fails: \"\" (no header alone)", () => {
    generation.failure = new RangeError("Maximum call stack size exceeded");
    expect(buildCodeStepStarterWithHeader(ACCEPTANCE_COLUMNS, ACCEPTANCE_ROWS)).toBe("");
    expect(buildCodeStepStarterWithHeader([], [])).toBe("");
  });
});

describe("CodeChartStep notes of the code standard", () => {
  const notesList = () => screen.queryByRole("list", { name: t("charts.codeStep.header.notesLabel") });
  const UNKNOWN = "// Filas: product (texto), inexistente (texto)\nPlot.plot({})";
  const useAcceptance = () => {
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = ACCEPTANCE_ROWS;
  };

  it("the untouched starter shows no notes", () => {
    render(<CodeChartStep node={node({})} />);
    expect(notesList()).toBeNull();
    useAcceptance();
    render(<CodeChartStep node={node({})} />);
    expect(notesList()).toBeNull();
  });

  it("an unknown column of «// Filas:» shows exactly one quiet note, not a live region", () => {
    useAcceptance();
    render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    const list = screen.getByRole("list", { name: t("charts.codeStep.header.notesLabel") });
    const items = list.querySelectorAll("li");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toBe(t("charts.codeStep.header.unknownColumn", { column: "inexistente" }));
    expect(list.className).toContain("text-ink-muted");
    expect(list.getAttribute("role")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("code without a header shows the missing-filas note only while SHOW_MISSING_FILAS_NOTE is on", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    if (SHOW_MISSING_FILAS_NOTE) {
      const items = notesList()!.querySelectorAll("li");
      expect(items).toHaveLength(1);
      expect(items[0].textContent).toBe(t("charts.codeStep.header.missingFilas"));
    } else {
      expect(notesList()).toBeNull();
      expect(screen.queryByText(t("charts.codeStep.header.missingFilas"))).toBeNull();
    }
  });

  it("a step name declared in the code and code inside a comment show their notes, names first", () => {
    useAcceptance();
    const code = "// Filas: product (texto), inexistente (texto)\nconst ancho = 3\nPlot.plot({\n  width, height, // alto style: ESTILO,\n})";
    render(<CodeChartStep node={node({ customCode: code })} />);
    const items = notesList()!.querySelectorAll("li");
    expect([...items].map((item) => item.textContent)).toEqual([
      t("charts.codeStep.notes.reservedNameOne", { line: 2, name: "ancho" }),
      t("charts.codeStep.header.unknownColumn", { column: "inexistente" }),
      t("charts.codeStep.notes.swallowedCode", { line: 4 }),
    ]);
    expect(notesList()?.getAttribute("aria-label")).toBe("Notas sobre el código");
  });

  it("the starter with real rows gives no text note", () => {
    useAcceptance();
    render(<CodeChartStep node={node({ customCode: buildCodeStepStarterWithHeader(ACCEPTANCE_COLUMNS, ACCEPTANCE_ROWS) })} />);
    expect(notesList()).toBeNull();
  });

  it("seven unknown columns show three notes", () => {
    useAcceptance();
    render(<CodeChartStep node={node({ customCode: "// Filas: a1 (texto), a2 (texto), a3 (texto), a4 (texto), a5 (texto), a6 (texto), a7 (texto)\nx()" })} />);
    const items = notesList()!.querySelectorAll("li");
    expect(items).toHaveLength(3);
    expect([...items].map((item) => item.textContent)).toEqual(["a1", "a2", "a3"].map((column) => t("charts.codeStep.header.unknownColumn", { column })));
  });

  it("presentation mode shows no notes and no help button", () => {
    useAcceptance();
    render(<CodeChartStep presentationMode node={node({ customCode: UNKNOWN })} />);
    expect(notesList()).toBeNull();
    expect(screen.queryByText(t("charts.codeStep.header.unknownColumn", { column: "inexistente" }))).toBeNull();
    expect(screen.queryByRole("button", { name: t("charts.codeStep.help.button") })).toBeNull();
  });

  it("blank saved code (the empty pill) shows no notes", () => {
    render(<CodeChartStep node={node({ customCode: "  " })} />);
    expect(screen.getByText(t("charts.codeStep.empty"))).toBeTruthy();
    expect(notesList()).toBeNull();
  });

  it("the notes never write to the store nor change the code that is drawn", () => {
    useAcceptance();
    render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    expect(notesList()).not.toBeNull();
    expect(surface.props?.code).toBe(UNKNOWN);
    emit({ phase: "drawn", warnings: [] });
    advance(5000);
    expect(updateNodeConfig).not.toHaveBeenCalled();
    expect(surface.props?.code).toBe(UNKNOWN);
    expect(surface.props?.runToken).toBe(0);
  });

  // The slim row above the card: «N notas» on the left, the help on the right; the card stays as on development.
  const controlsRow = (container: HTMLElement) => {
    const scroller = leftSide(container).querySelector(".overflow-y-auto") as HTMLElement;
    return scroller.children.length > 1 ? (scroller.firstElementChild as HTMLElement) : null;
  };

  it("with notes, a «N notas» button in the row above the card brings the notes list into view", () => {
    useAcceptance();
    const { container } = render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    const jump = screen.getByRole("button", { name: tp("charts.codeStep.header.notesJump", 1) });
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    expect(run.parentElement?.contains(jump)).toBe(false);
    const row = controlsRow(container)!;
    expect(row).not.toBeNull();
    expect(row.contains(jump)).toBe(true);
    expect(row.firstElementChild).toBe(jump);
    expect(row.nextElementSibling?.firstElementChild?.contains(editor())).toBe(true);
    const list = notesList()!;
    const scroller = leftSide(container).querySelector(".overflow-y-auto") as HTMLElement;
    Object.defineProperty(list, "offsetTop", { configurable: true, value: 601 });
    let scrolledTo = -1;
    Object.defineProperty(scroller, "scrollTop", { configurable: true, get: () => 0, set: (value: number) => { scrolledTo = value; } });
    fireEvent.click(jump);
    expect(scrolledTo).toBe(593);
  });

  it("Plot's warnings sit in the code column, under the notes, never in the chart column (problem 5)", () => {
    useAcceptance();
    upstream.result.totalRows = 1200;
    const { container } = render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    const items = leftSide(container).querySelector(".space-y-2") as HTMLElement;
    const warningsBox = screen.getByText(t("charts.warnings.title")).closest("[role=status]") as HTMLElement;
    expect(leftSide(container).contains(warningsBox)).toBe(true);
    expect(chartArea(container).contains(warningsBox)).toBe(false);
    const order = [...items.children].map((child) =>
      child.contains(editor()) ? "card" : child.tagName === "P" ? "truncated" : child.getAttribute("role") === "alert" ? "syntax" : child.tagName === "UL" ? "notes" : child === warningsBox ? "warnings" : "?",
    );
    expect(order).toEqual(["card", "truncated", "notes", "warnings"]);
  });

  it("with only a warning of Plot, the button says «1 nota» and goes to the warnings box", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "// Filas: region (texto)\nx()" })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    const jump = screen.getByRole("button", { name: tp("charts.codeStep.header.notesJump", 1) });
    const warningsBox = screen.getByText(t("charts.warnings.title")).closest("[role=status]") as HTMLElement;
    const scroller = leftSide(container).querySelector(".overflow-y-auto") as HTMLElement;
    Object.defineProperty(warningsBox, "offsetTop", { configurable: true, value: 300 });
    let scrolledTo = -1;
    Object.defineProperty(scroller, "scrollTop", { configurable: true, get: () => 0, set: (value: number) => { scrolledTo = value; } });
    fireEvent.click(jump);
    expect(scrolledTo).toBe(292);
  });

  it("with notes and a warning, the button counts both and goes to the notes", () => {
    useAcceptance();
    const { container } = render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    const jump = screen.getByRole("button", { name: tp("charts.codeStep.header.notesJump", 2) });
    const scroller = leftSide(container).querySelector(".overflow-y-auto") as HTMLElement;
    Object.defineProperty(notesList()!, "offsetTop", { configurable: true, value: 500 });
    let scrolledTo = -1;
    Object.defineProperty(scroller, "scrollTop", { configurable: true, get: () => 0, set: (value: number) => { scrolledTo = value; } });
    fireEvent.click(jump);
    expect(scrolledTo).toBe(492);
  });

  it("the row above the card is one line of 11 px text with no border or background", () => {
    useAcceptance();
    const { container } = render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    const row = controlsRow(container)!;
    const classes = row.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["flex", "items-center", "text-[11px]", "whitespace-nowrap"]));
    expect(classes.some((name) => /^(border|bg-|shadow|rounded)/.test(name))).toBe(false);
    expect(classes).not.toContain("flex-wrap");
  });

  it("without notes, there is no «N notas» button", () => {
    render(<CodeChartStep node={node({})} />);
    expect(screen.queryByRole("button", { name: tp("charts.codeStep.header.notesJump", 1) })).toBeNull();
    expect(screen.queryByRole("button", { name: /\d+ notas?$/ })).toBeNull();
  });

  it("the help «Estructura del código» is in the row above the card, on the right, not in the card header", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "// Filas: region (texto)\nx()" })} />);
    const help = screen.queryByRole("button", { name: t("charts.codeStep.help.button") });
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    if (SHOW_CODE_STRUCTURE_HELP) {
      expect(help).not.toBeNull();
      expect(run.parentElement?.contains(help)).toBe(false);
      const row = controlsRow(container)!;
      expect(row).not.toBeNull();
      expect(row.contains(help)).toBe(true);
      expect(row.lastElementChild?.contains(help)).toBe(true);
      expect(row.querySelectorAll("button")).toHaveLength(1);
    } else {
      expect(help).toBeNull();
      expect(controlsRow(container)).toBeNull();
    }
  });

  it("upstream with columns but no rows and no saved code (connect or write) shows no notes", () => {
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = [];
    render(<CodeChartStep node={node({})} />);
    expect(screen.getByText(t("charts.codeStep.connectOrWrite"))).toBeTruthy();
    expect(notesList()).toBeNull();
  });

  it("upstream without columns and saved code with a header shows no notes", () => {
    upstream.result.columns = [];
    render(<CodeChartStep node={node({ customCode: UNKNOWN })} />);
    expect(notesList()).toBeNull();
  });

  it("the notes follow the saved code, not each key: none before the live delay, one after the save and its echo", () => {
    const matching = "// Filas: region (texto)\nx()";
    const edited = "// Filas: region (texto), inexistente (texto)\nx()";
    const { rerender } = render(<CodeChartStep node={node({ customCode: matching })} />);
    expect(notesList()).toBeNull();
    type(edited);
    expect(notesList()).toBeNull();
    advance(CODE_STEP_LIVE_DELAY_MS - 1);
    expect(notesList()).toBeNull();
    advance(1);
    expect(patches()).toEqual([{ customCode: edited, customEnabled: true }]);
    // The store echoes the write: now the saved code has the unknown column.
    rerender(<CodeChartStep node={node({ customCode: edited })} />);
    const items = notesList()!.querySelectorAll("li");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toBe(t("charts.codeStep.header.unknownColumn", { column: "inexistente" }));
  });

  it("with every note visible (whatever SHOW_MISSING_FILAS_NOTE is), the empty states and presentation still show none", () => {
    notesFilter.showAll = true;
    // The forced filter works: code without a header shows the invitation.
    const first = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(notesList()!.querySelectorAll("li")[0].textContent).toBe(t("charts.codeStep.header.missingFilas"));
    first.unmount();
    // Blank saved code: the empty pill, no notes (its code "" would give the invitation).
    const blank = render(<CodeChartStep node={node({ customCode: "  " })} />);
    expect(screen.getByText(t("charts.codeStep.empty"))).toBeTruthy();
    expect(notesList()).toBeNull();
    blank.unmount();
    // Columns, no rows, no saved code and a starter that cannot be generated (""): «connect or write», no notes.
    upstream.result.columns = ACCEPTANCE_COLUMNS;
    upstream.result.rows = [];
    generation.failure = new RangeError("Maximum call stack size exceeded");
    const connect = render(<CodeChartStep node={node({})} />);
    expect(screen.getByText(t("charts.codeStep.connectOrWrite"))).toBeTruthy();
    expect(notesList()).toBeNull();
    connect.unmount();
    // Presentation mode.
    render(<CodeChartStep presentationMode node={node({ customCode: "x()" })} />);
    expect(notesList()).toBeNull();
    expect(screen.queryByText(t("charts.codeStep.header.missingFilas"))).toBeNull();
  });

  it("order under the card: truncated rows, syntax error, then the notes", () => {
    upstream.result.totalRows = 1200;
    const { container } = render(<CodeChartStep node={node({ customCode: "// Filas: region (texto), inexistente (texto)\nx()" })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected token" }, hasDrawing: true });
    const truncated = screen.getByText(t("charts.codeStep.truncatedInput", { shown: formatInteger(2), total: formatInteger(1200) }));
    const syntax = screen.getByRole("alert");
    const list = notesList()!;
    expect(truncated.previousElementSibling?.contains(editor())).toBe(true);
    expect(syntax.previousElementSibling).toBe(truncated);
    expect(list.previousElementSibling).toBe(syntax);
    expect(list.nextElementSibling).toBeNull();
    expect(leftSide(container).contains(list)).toBe(true);
  });
});

describe("CodeChartStep presentation mode", () => {
  it("shows only the chart: no editor, no writes", () => {
    const { container } = render(<CodeChartStep presentationMode node={node({ customCode: "x()" })} />);
    expect(container.querySelector("textarea")).toBeNull();
    expect(screen.getByTestId("surface")).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("charts.code.run") })).toBeNull();
    advance(5000);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("shows the presentation error state without the engine's message", () => {
    const { container } = render(<CodeChartStep presentationMode node={node({ customCode: "x()" })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected token" }, hasDrawing: true });
    expect(screen.getByText(t("charts.states.presentationUnavailable"))).toBeTruthy();
    expect(container.textContent).not.toContain("Unexpected token");
  });

  it.each([
    ["no rows and no code", {}, true],
    ["blank code", { customCode: " " }, false],
  ])("«not configured» with %s", (_name, config, noRows) => {
    if (noRows) upstream.result.rows = [];
    render(<CodeChartStep presentationMode node={node(config)} />);
    expect(screen.getByText(t("charts.states.presentationNotConfigured"))).toBeTruthy();
    expect(screen.queryByTestId("surface")).toBeNull();
  });
});

describe("ChartNode wrapper", () => {
  it("switching kind between renders does not throw", () => {
    const catalog = { id: "c1", type: "chart", config: { chartType: "line", chartCatalogId: "line-chart" } } as unknown as DAGNode;
    const { rerender } = render(<ChartNodeBody node={node({ customCode: "x()" })} />);
    expect(screen.getByLabelText(t("charts.code.editorLabel"))).toBeTruthy();
    expect(() => rerender(<ChartNodeBody node={catalog} />)).not.toThrow();
    expect(screen.getByRole("tablist")).toBeTruthy();
    expect(() => rerender(<ChartNodeBody node={node({ customCode: "x()" })} />)).not.toThrow();
    expect(screen.getByLabelText(t("charts.code.editorLabel"))).toBeTruthy();
  });
});

describe("CodeChartStep drawing reports for the assistant", () => {
  afterEach(() => {
    forgetCodeChartReport("c1");
    surface.onCodeEffect = null;
  });

  it("a state the surface sends while it starts drawing new code is filed under the new code", () => {
    const { rerender } = render(<CodeChartStep node={node({ customCode: "A()" })} />);
    emit({ phase: "drawn", warnings: [] });
    expect(getCodeChartReport("c1")).toEqual({ phase: "drawn", warnings: [], code: "A()" });
    surface.onCodeEffect = (props) => props.onState({ phase: "error", error: { kind: "data", message: "" }, hasDrawing: true });
    rerender(<CodeChartStep node={node({ customCode: "B()" })} />);
    expect(surface.props?.code).toBe("B()");
    expect(getCodeChartReport("c1")).toEqual({ phase: "error", kind: "data", message: "", code: "B()" });
  });

  it("a state from the chart view reaches the registry with the code on screen", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "error", error: { kind: "runtime", message: "boom", line: 2 }, hasDrawing: false });
    expect(getCodeChartReport("c1")).toEqual({ phase: "error", kind: "runtime", message: "boom", line: 2, code: "x()" });
    emit({ phase: "drawn", warnings: [] });
    expect(getCodeChartReport("c1")).toEqual({ phase: "drawn", warnings: [], code: "x()" });
  });

  it("without saved code the report carries the starter on screen", () => {
    render(<CodeChartStep node={node({})} />);
    emit({ phase: "drawn", warnings: [] });
    expect(getCodeChartReport("c1")?.code).toBe(editor().value);
  });

  it("unmounting forgets the report", () => {
    const { unmount } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [] });
    unmount();
    expect(getCodeChartReport("c1")).toBeUndefined();
  });

  it.each<[string, CodeChartState]>([
    ["paused", { phase: "paused" }],
    ["timeout", { phase: "error", error: { kind: "timeout", message: "" }, hasDrawing: false }],
    ["environment", { phase: "error", error: { kind: "environment", message: "" }, hasDrawing: false }],
  ])("a rerun request restarts a stopped chart (%s) without writing", (_name, state) => {
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit(state);
    act(() => requestCodeChartRerun("c1"));
    expect(surface.props?.runToken).toBe(1);
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBeNull();
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it.each<[string, CodeChartState]>([
    ["drawn", { phase: "drawn", warnings: [] }],
    ["runtime error", { phase: "error", error: { kind: "runtime", message: "boom" }, hasDrawing: false }],
  ])("a rerun request does nothing when the chart is %s", (_name, state) => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit(state);
    act(() => requestCodeChartRerun("c1"));
    expect(surface.props?.runToken).toBe(0);
  });

  it("after unmount a rerun request reaches nothing", () => {
    const { unmount } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "paused" });
    unmount();
    // A live listener would restart the stopped chart, and restarting clears the step's run marker.
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    expect(() => requestCodeChartRerun("c1")).not.toThrow();
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBe("1");
    // Mounting again leaves one listener: one request restarts once.
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "paused" });
    act(() => requestCodeChartRerun("c1"));
    expect(surface.props?.runToken).toBe(1);
  });

  it("a rerun request for another step does nothing here", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "paused" });
    act(() => requestCodeChartRerun("other"));
    expect(surface.props?.runToken).toBe(0);
  });
});

describe("CodeChartStep waits for the rows of the previous step (problems 1 and 2)", () => {
  const ROWS_A = [{ region: "a", ventas: 1 }];
  const ROWS_B = [{ region: "b", ventas: 5 }, { region: "c", ventas: 7 }];
  const text = (key: "loading" | "missing" | "failed") => t(`charts.codeStep.input.${key}`);
  const box = () => screen.queryByRole("status");
  const viewWrapper = () => screen.getByTestId("surface").closest(".h-full.relative")?.parentElement as HTMLElement;
  const step = node({ customCode: "x()" });

  it("codeChartInputState: one case per state of the store", () => {
    const up = (status: string, result: unknown) => ({ id: "up", status, result } as unknown as DAGNode);
    const result = { columns: [], rows: [{ a: 1 }] };
    expect(codeChartInputState(false, undefined)).toBe("none");
    expect(codeChartInputState(true, undefined)).toBe("none");
    expect(codeChartInputState(true, up("idle", null))).toBe("missing");
    expect(codeChartInputState(true, up("running", null))).toBe("loading");
    expect(codeChartInputState(true, up("running", result))).toBe("ready");
    expect(codeChartInputState(true, up("success", result))).toBe("ready");
    expect(codeChartInputState(true, up("success", { columns: [], rows: [] }))).toBe("ready");
    expect(codeChartInputState(true, up("error", null))).toBe("error");
    expect(codeChartInputState(true, up("success", null))).toBe("missing");
  });

  it.each([
    ["idle", "missing"],
    ["running", "loading"],
    ["error", "failed"],
  ] as const)("not mounted yet and the previous step %s: the box says so, no frame (with or without saved code)", (status, key) => {
    setUpstream(status, null);
    const first = render(<CodeChartStep node={step} />);
    expect(box()?.textContent).toBe(text(key));
    expect(screen.queryByTestId("surface")).toBeNull();
    first.unmount();
    render(<CodeChartStep node={node({})} />);
    expect(box()?.textContent).toBe(text(key));
    expect(screen.queryByTestId("surface")).toBeNull();
    expect(box()?.getAttribute("aria-busy")).toBeNull();
  });

  it("mounted, then the previous step runs again: the same frame keeps the same rows; the box only after the delay", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender, container } = render(<CodeChartStep node={step} />);
    const frame = screen.getByTestId("surface");
    const rows = surface.props!.rows;
    setUpstream("idle", null);
    rerender(<CodeChartStep node={step} />);
    expect(screen.getByTestId("surface")).toBe(frame);
    expect(surface.props!.rows).toBe(rows);
    advance(INPUT_NOTICE_DELAY_MS - 1);
    expect(box()).toBeNull();
    setUpstream("running", null);
    rerender(<CodeChartStep node={step} />);
    advance(1);
    expect(box()?.textContent).toBe(text("loading"));
    expect(screen.getByTestId("surface")).toBe(frame);
    expect(viewWrapper().className).toContain("invisible");
    expect(container.querySelector(".hidden, [style*='display: none']")).toBeNull();
  });

  it("the previous step fails: the box in the act, over the frame that stays", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    const frame = screen.getByTestId("surface");
    setUpstream("error", null);
    rerender(<CodeChartStep node={step} />);
    expect(box()?.textContent).toBe(text("failed"));
    expect(screen.getByTestId("surface")).toBe(frame);
    expect(viewWrapper().className).toContain("invisible");
  });

  it("back to success with new rows: the box goes, the view shows and the frame gets the new rows", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    setUpstream("error", null);
    rerender(<CodeChartStep node={step} />);
    setUpstream("success", { rows: ROWS_B });
    rerender(<CodeChartStep node={step} />);
    expect(box()).toBeNull();
    expect(viewWrapper().className).not.toContain("invisible");
    expect(surface.props!.rows).toEqual(ROWS_B);
  });

  it("fails, then runs again before the delay: the box stays and says it waits; the old drawing does not come back", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    setUpstream("error", null);
    rerender(<CodeChartStep node={step} />);
    expect(box()?.textContent).toBe(text("failed"));
    advance(300);
    setUpstream("idle", null);
    rerender(<CodeChartStep node={step} />);
    expect(box()?.textContent).toBe(text("missing"));
    setUpstream("running", null);
    rerender(<CodeChartStep node={step} />);
    advance(400);
    expect(box()?.textContent).toBe(text("loading"));
    expect(viewWrapper().className).toContain("invisible");
    setUpstream("success", { rows: ROWS_B });
    rerender(<CodeChartStep node={step} />);
    expect(box()).toBeNull();
  });

  it("stops being ready twice: the delay starts again the second time", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    setUpstream("idle", null);
    rerender(<CodeChartStep node={step} />);
    advance(INPUT_NOTICE_DELAY_MS + 10);
    expect(box()).not.toBeNull();
    setUpstream("success", { rows: ROWS_B });
    rerender(<CodeChartStep node={step} />);
    expect(box()).toBeNull();
    setUpstream("idle", null);
    rerender(<CodeChartStep node={step} />);
    expect(box()).toBeNull();
    advance(INPUT_NOTICE_DELAY_MS - 1);
    expect(box()).toBeNull();
    advance(1);
    expect(box()?.textContent).toBe(text("missing"));
  });

  it("a chart stopped by its time limit does not ask for a new frame while the previous step runs again", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    emit({ phase: "error", error: { kind: "timeout", message: "" }, hasDrawing: false });
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    for (const [status, result] of [["idle", null], ["running", null], ["success", { rows: ROWS_B }]] as const) {
      setUpstream(status, result);
      rerender(<CodeChartStep node={step} />);
    }
    expect(surface.props!.runToken).toBe(0);
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBe("1");
  });

  it("while not ready the report is the «input» one, with the code on screen; then the frame's last state again", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    emit({ phase: "drawn", warnings: [] });
    setUpstream("running", null);
    rerender(<CodeChartStep node={step} />);
    expect(getCodeChartReport("c1")).toEqual({ phase: "input", input: "loading", code: "x()" });
    emit({ phase: "drawn", warnings: [] });
    expect(getCodeChartReport("c1")).toEqual({ phase: "input", input: "loading", code: "x()" });
    type("y()");
    advance(CODE_STEP_LIVE_DELAY_MS);
    rerender(<CodeChartStep node={node({ customCode: "y()" })} />);
    expect(getCodeChartReport("c1")).toEqual({ phase: "input", input: "loading", code: "y()" });
    setUpstream("success", { rows: ROWS_B });
    rerender(<CodeChartStep node={node({ customCode: "y()" })} />);
    expect(getCodeChartReport("c1")).toMatchObject({ phase: "drawn", code: "y()" });
    expect(getCodeChartReport("c1")?.input).toBeUndefined();
  });

  it("a previous step running over its previous result: the frame gets those rows", () => {
    setUpstream("running", { rows: ROWS_A });
    render(<CodeChartStep node={step} />);
    expect(surface.props!.rows).toEqual(ROWS_A);
    expect(box()).toBeNull();
  });

  it("without a previous step, a drawn report says datos is empty", () => {
    links.ids = [];
    render(<CodeChartStep node={step} />);
    emit({ phase: "drawn", warnings: [] });
    expect(getCodeChartReport("c1")).toEqual({ phase: "drawn", warnings: [], input: "none", code: "x()" });
  });

  it("presentation: «Sin datos» with the presentation text, which never asks to run a step", () => {
    setUpstream("idle", null);
    render(<CodeChartStep presentationMode node={step} />);
    expect(box()?.textContent).toContain(t("charts.states.presentationNoSource"));
    expect(box()?.textContent).toContain(t("charts.codeStep.input.presentation.missing"));
    expect(box()?.textContent).not.toContain("ejecútalo");
    expect(screen.queryByTestId("surface")).toBeNull();
  });

  it("presentation with a mounted view: the box over it when the previous step fails", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep presentationMode node={step} />);
    const frame = screen.getByTestId("surface");
    setUpstream("error", null);
    rerender(<CodeChartStep presentationMode node={step} />);
    expect(box()?.textContent).toContain(t("charts.codeStep.input.presentation.failed"));
    expect(screen.getByTestId("surface")).toBe(frame);
  });

  it("under the box: the warnings of the drawing on screen go, also without a syntax error before", () => {
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={step} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    expect(screen.getByText(t("charts.warnings.title"))).toBeTruthy();
    setUpstream("error", null);
    rerender(<CodeChartStep node={step} />);
    expect(box()?.textContent).toBe(text("failed"));
    expect(screen.queryByText(t("charts.warnings.title"))).toBeNull();
  });

  it("under the box: no syntax error and no warnings of the drawing; the notes about the code stay", () => {
    const code = "// Filas: region (texto)\nconst ancho = 3\nx()";
    setUpstream("success", { rows: ROWS_A });
    const { rerender } = render(<CodeChartStep node={node({ customCode: code })} />);
    emit({ phase: "drawn", warnings: ["Some warning from Plot"] });
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected token" }, hasDrawing: true });
    expect(screen.getByRole("alert")).toBeTruthy();
    setUpstream("error", null);
    rerender(<CodeChartStep node={node({ customCode: code })} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(t("charts.warnings.title"))).toBeNull();
    expect(screen.getByText(t("charts.codeStep.notes.reservedNameOne", { line: 2, name: "ancho" }))).toBeTruthy();
  });
});

describe("CodeChartStep: a syntax error without a line says near which line (problem 6)", () => {
  const MISSING_PAREN = "const a = 1\nconst b = Math.max(1, 2\nreturn Plot.plot({ marks: [] })";
  const settle = async () => {
    for (let i = 0; i < 30; i += 1) await act(async () => { await Promise.resolve(); });
  };
  const near = (line: number) => t("charts.errors.codeNearLine", { line });

  it("under the engine's message, in the code column", async () => {
    const { container } = render(<CodeChartStep node={node({ customCode: MISSING_PAREN })} />);
    emit({ phase: "drawn", warnings: [] });
    emit({ phase: "error", error: { kind: "syntax", message: "missing ) after argument list" }, hasDrawing: true });
    await settle();
    const text = screen.getByText(near(2));
    expect(screen.getByRole("alert").contains(text)).toBe(true);
    expect(leftSide(container).contains(text)).toBe(true);
  });

  it("not when the frame gave the line", async () => {
    render(<CodeChartStep node={node({ customCode: MISSING_PAREN })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "x", line: 2 }, hasDrawing: true });
    await settle();
    expect(screen.queryByText(near(2))).toBeNull();
    expect(screen.getByText(t("charts.errors.codeLine", { line: 2 }))).toBeTruthy();
  });

  it("not in presentation, where the grammar is not even loaded", async () => {
    syntaxLineCalls.enabled = [];
    render(<CodeChartStep presentationMode node={node({ customCode: MISSING_PAREN })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "x" }, hasDrawing: false });
    await settle();
    expect(screen.queryByText(near(2))).toBeNull();
    expect(syntaxLineCalls.enabled.length).toBeGreaterThan(0);
    expect(syntaxLineCalls.enabled).not.toContain(true);
  });
});

describe("CodeChartStep notes from the frame (rule 2)", () => {
  const notesList = () => screen.queryByRole("list", { name: t("charts.codeStep.header.notesLabel") });
  const reduced = t("charts.codeStep.notes.reduced", { percent: "70" });

  it("a drawing shrunk to 70 % shows the note under the card and counts in «N notas»", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "// Filas: region (texto)\nx()" })} />);
    emit({ phase: "drawn", warnings: [], reduction: 0.7 });
    const item = screen.getByText(reduced);
    expect(notesList()?.contains(item)).toBe(true);
    expect(leftSide(container).contains(item)).toBe(true);
    expect(screen.getByRole("button", { name: tp("charts.codeStep.header.notesJump", 1) })).toBeTruthy();
  });

  it("a drawing shrunk to 82 % shows no note", () => {
    render(<CodeChartStep node={node({ customCode: "// Filas: region (texto)\nx()" })} />);
    emit({ phase: "drawn", warnings: [], reduction: 0.82 });
    expect(notesList()).toBeNull();
  });

  it("stays while the next drawing is computed over it, and goes with an error", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [], reduction: 0.7 });
    emit({ phase: "loading", hasDrawing: true });
    expect(screen.getByText(reduced)).toBeTruthy();
    emit({ phase: "error", error: { kind: "runtime", message: "boom" }, hasDrawing: false });
    expect(screen.queryByText(reduced)).toBeNull();
  });

  it("not in presentation, and not under the box of the input", () => {
    const first = render(<CodeChartStep presentationMode node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [], reduction: 0.7 });
    expect(screen.queryByText(reduced)).toBeNull();
    first.unmount();
    setUpstream("success", { rows: [{ region: "a", ventas: 1 }] });
    const { rerender } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    emit({ phase: "drawn", warnings: [], reduction: 0.7 });
    expect(screen.getByText(reduced)).toBeTruthy();
    setUpstream("error", null);
    rerender(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(screen.queryByText(reduced)).toBeNull();
  });
});
