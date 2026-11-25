import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import type { DAGNode } from "@/engine/types";
import type { ColumnInfo } from "@/types/nodes";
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
  window.localStorage.clear();
  Object.assign(upstream.result, DEFAULT_RESULT);
});

afterEach(() => {
  vi.useRealTimers();
});

const header = () => [`// ${t("charts.codeStep.starterLine1")}`, `// ${t("charts.codeStep.starterLine2")}`].join("\n");

describe("CodeChartStep starter", () => {
  it("is the generated vertical bar code over the upstream columns, JSON-escaped, and draws without writing", () => {
    upstream.result.columns = [{ name: 'a"b', type: "VARCHAR" }, { name: "x", type: "VARCHAR" }, { name: "avg_price", type: "DOUBLE" }];
    render(<CodeChartStep node={node({})} />);
    const value = editor().value;
    expect(value.startsWith(header())).toBe(true);
    expect(value).toContain('const categoria = "a\\"b";');
    expect(value).toContain('const valor = "avg_price";');
    expect(value).toContain('{ y: "mean" }');
    expect(value).toContain("Plot.barY(");
    expect(surface.props?.code).toBe(value);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("uses the second column when none is numeric, and placeholders without columns", () => {
    const text = buildCodeStepStarter([{ name: "a", type: "VARCHAR", nullable: true }, { name: "b", type: "VARCHAR", nullable: true }]);
    expect(text).toContain('const categoria = "a";');
    expect(text).toContain('const valor = "b";');
    expect(text).toContain('{ y: "sum" }');
    const empty = buildCodeStepStarter([]);
    expect(empty).toContain('const categoria = "categoria";');
    expect(empty).toContain('const valor = "valor";');
  });

  it("the starter follows the columns until the person edits it", () => {
    const { rerender } = render(<CodeChartStep node={node({})} />);
    upstream.result.columns = [{ name: "pais", type: "VARCHAR" }, { name: "total", type: "DOUBLE" }];
    rerender(<CodeChartStep node={node({})} />);
    expect(editor().value).toContain('const categoria = "pais";');
    expect(editor().value).toContain('const valor = "total";');
    expect(editor().value).toBe(buildCodeStepStarter(upstream.result.columns as ColumnInfo[]));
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
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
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

  it("«Ejecutar» is a link inside the card header, with no accent button and no shortcut hint", () => {
    const { container } = render(<CodeChartStep node={node({ customCode: "x()" })} />);
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    expect(run.className).toContain("text-sky-700");
    expect(run.className).not.toContain("bg-accent-strong");
    expect(run.parentElement?.textContent).toContain(t("charts.code.heading"));
    expect(leftSide(container).querySelectorAll("button")).toHaveLength(1);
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
