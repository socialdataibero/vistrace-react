import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import type { DAGNode } from "@/engine/types";
import type { ColumnInfo } from "@/types/nodes";
import { chartTheme } from "./chartTheme";
import { CHART_RUN_MARKER_PREFIX, type CodeChartState } from "./sandbox/CodeChartSurface";

type SurfaceProps = { className?: string; title: string; runToken: number; code: string; rows: unknown[]; totalRows: number; onState: (state: CodeChartState) => void };
const surface = vi.hoisted(() => ({ props: null as SurfaceProps | null }));

vi.mock("./sandbox/CodeChartSurface", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sandbox/CodeChartSurface")>();
  return {
    ...actual,
    default: (props: SurfaceProps) => {
      surface.props = props;
      return <iframe data-testid="surface" title={props.title} className={props.className} />;
    },
  };
});

const { upstream, updateNodeConfig } = vi.hoisted(() => ({
  upstream: {
    id: "up",
    result: {
      columns: [{ name: "region", type: "VARCHAR" }, { name: "ventas", type: "DOUBLE" }] as { name: string; type: string }[],
      rows: [{ region: "a", ventas: 1 }, { region: "b", ventas: 2 }] as Record<string, unknown>[],
      totalRows: undefined as number | undefined,
    },
  },
  updateNodeConfig: vi.fn(),
}));

vi.mock("@/stores/dagStore", () => {
  const state = { updateNodeConfig, getUpstreamNodeIds: () => ["up"], nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

import CodeChartStep, { CODE_STEP_LIVE_DELAY_MS, buildCodeStepStarter } from "./CodeChartStep";
import ChartNodeBody from "./ChartNode";

const DEFAULT_RESULT = { ...upstream.result };
const node = (config: Record<string, unknown>) => ({ id: "c1", type: "chart", config: { variant: "code", customEnabled: true, ...config } } as unknown as DAGNode);
const patches = () => updateNodeConfig.mock.calls.map((call) => call[1] as Record<string, unknown>);
const editor = () => screen.getByLabelText(t("charts.codeStep.editorLabel")) as HTMLTextAreaElement;
const emit = (state: CodeChartState) => act(() => surface.props!.onState(state));
const type = (value: string) => fireEvent.change(editor(), { target: { value } });
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const chartArea = (container: HTMLElement) => container.querySelector(".flex-1.min-w-0.min-h-0") as HTMLElement;
const editorPanel = () => document.getElementById("vt-chart-code-step-c1-panel") as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  updateNodeConfig.mockClear();
  surface.props = null;
  window.localStorage.clear();
  Object.assign(upstream.result, DEFAULT_RESULT);
});

afterEach(() => {
  vi.useRealTimers();
});

const starterLines = (x: string, y: string, reducer: string) => [
  `// ${t("charts.codeStep.starterLine1")}`,
  `// ${t("charts.codeStep.starterLine2")}`,
  "Plot.plot({",
  "  width,",
  "  height,",
  "  marks: [",
  "    Plot.barY(",
  "      datos,",
  `      Plot.groupX({ y: "${reducer}" }, {`,
  `        x: ${x},`,
  `        y: ${y},`,
  `        fill: "${chartTheme.colors.base}"`,
  "      })",
  "    ),",
  `    Plot.ruleY([0], { stroke: "${chartTheme.colors.zeroLine}" })`,
  "  ]",
  "})",
].join("\n");

describe("CodeChartStep starter", () => {
  it("names the upstream columns, JSON-escaped, and draws it without writing", () => {
    upstream.result.columns = [{ name: 'a"b', type: "VARCHAR" }, { name: "x", type: "VARCHAR" }, { name: "avg_price", type: "DOUBLE" }];
    render(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(starterLines('"a\\"b"', '"avg_price"', "mean"));
    expect(surface.props?.code).toBe(editor().value);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("uses the second column when none is numeric, and placeholders without columns", () => {
    expect(buildCodeStepStarter([{ name: "a", type: "VARCHAR", nullable: true }, { name: "b", type: "VARCHAR", nullable: true }])).toBe(starterLines('"a"', '"b"', "sum"));
    expect(buildCodeStepStarter([])).toBe(starterLines('"categoria"', '"valor"', "sum"));
  });

  it("the starter follows the columns until the person edits it", () => {
    const { rerender } = render(<CodeChartStep node={node({})} />);
    upstream.result.columns = [{ name: "pais", type: "VARCHAR" }, { name: "total", type: "DOUBLE" }];
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe(starterLines('"pais"', '"total"', "sum"));
    type("mío");
    upstream.result.columns = [{ name: "otra", type: "VARCHAR" }];
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toBe("mío");
    expect(updateNodeConfig).not.toHaveBeenCalled();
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

  it("the shortcut hint sits beside «Ejecutar»", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    expect(run.className).toContain("bg-accent-strong");
    expect(run.nextElementSibling?.textContent).toMatch(/Enter|Intro|↵|⏎/);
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
    expect(editor().value).toBe(buildCodeStepStarter(upstream.result.columns as ColumnInfo[]));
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
    expect(editorPanel().contains(note)).toBe(true);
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

  it("with the editor collapsed, a syntax error shows in the chart area", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    fireEvent.click(screen.getByRole("button", { name: t("charts.codeStep.hideCode") }));
    emit({ phase: "drawn", warnings: [] });
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected end of input" }, hasDrawing: true });
    const alert = screen.getByRole("alert");
    expect(chartArea(container).contains(alert)).toBe(true);
    expect(alert.textContent).toContain("Unexpected end of input");
  });

  it("a syntax error with nothing on screen shows the block in the chart area", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x(" })} />);
    emit({ phase: "error", error: { kind: "syntax", message: "Unexpected end of input" }, hasDrawing: false });
    const alert = screen.getByRole("alert");
    expect(chartArea(container).contains(alert)).toBe(true);
    expect(editorPanel().querySelector('[role="alert"]')).toBeNull();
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
  it("collapsing hides the editor and keeps the chart", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const toggle = screen.getByRole("button", { name: t("charts.codeStep.hideCode") });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    expect(screen.queryByLabelText(t("charts.codeStep.editorLabel"))).toBeNull();
    expect(screen.getByTestId("surface")).toBeTruthy();
    const show = screen.getByRole("button", { name: t("charts.codeStep.showCode") });
    expect(show.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(show);
    expect(editor().value).toBe("x()");
  });

  it("the editor does not wrap, is described by the help and fills the panel", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const textarea = editor();
    expect(textarea.getAttribute("wrap")).toBe("off");
    expect(textarea.getAttribute("spellcheck")).toBe("false");
    expect(textarea.className).toContain("font-mono");
    expect(textarea.className).toContain("flex-1");
    expect(document.getElementById(textarea.getAttribute("aria-describedby") as string)?.textContent).toBe(t("charts.codeStep.help"));
  });

  it("notes when the code receives only part of the rows", () => {
    upstream.result.totalRows = 1200;
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(screen.getByText(t("charts.codeStep.truncatedInput", { shown: formatInteger(2), total: formatInteger(1200) }))).toBeTruthy();
    expect(surface.props?.totalRows).toBe(1200);
  });

  it("no note when the code receives every row", () => {
    upstream.result.totalRows = 2;
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(container.textContent).not.toContain("El código recibe solo");
  });

  it("lists the columns with their types", () => {
    render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const summary = screen.getByText(t("charts.codeStep.columns", { count: 2 }));
    expect(summary.tagName).toBe("SUMMARY");
    const items = Array.from(summary.closest("details")!.querySelectorAll("li")).map((li) => li.textContent);
    expect(items).toEqual(["region · VARCHAR", "ventas · DOUBLE"]);
  });

  it("lists two columns with the same name without a React key warning", () => {
    upstream.result.columns = [{ name: "valor", type: "VARCHAR" }, { name: "valor", type: "DOUBLE" }];
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<CodeChartStep node={node({ customCode: "x()" })} />);
      const summary = screen.getByText(t("charts.codeStep.columns", { count: 2 }));
      const items = Array.from(summary.closest("details")!.querySelectorAll("li")).map((li) => li.textContent);
      expect(items).toEqual(["valor · VARCHAR", "valor · DOUBLE"]);
      const keyWarnings = consoleError.mock.calls.filter((call) => call.some((arg) => typeof arg === "string" && /same key|unique "key"/.test(arg)));
      expect(keyWarnings).toEqual([]);
    } finally {
      consoleError.mockRestore();
    }
  });

  it("no column list without columns", () => {
    upstream.result.columns = [];
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    expect(container.querySelector("details")).toBeNull();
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
    expect(screen.getByLabelText(t("charts.codeStep.editorLabel"))).toBeTruthy();
    expect(() => rerender(<ChartNodeBody node={catalog} />)).not.toThrow();
    expect(screen.getByRole("tablist")).toBeTruthy();
    expect(() => rerender(<ChartNodeBody node={node({ customCode: "x()" })} />)).not.toThrow();
    expect(screen.getByLabelText(t("charts.codeStep.editorLabel"))).toBeTruthy();
  });
});
