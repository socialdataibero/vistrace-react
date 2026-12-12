import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { t } from "@/i18n";
import { generateChartCode, type ChartCodeResult } from "./program/generate";
import { prepareRows } from "./sandbox/sandboxProtocol";
import type { ChartSettings } from "./chartSettings";
import { getChartSetupMessage } from "./chartUtils";
import { getChartCatalogEntry } from "@/lib/chartCatalog";
import { getIncompatibleChartConfigPatch } from "@/lib/chartFields";
import { computePlotSize } from "@/lib/chartBarUtils";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import type { DAGNode } from "@/engine/types";
import { CHART_RUN_MARKER_PREFIX } from "./sandbox/CodeChartSurface";
import { SANDBOX_QUARANTINE_MS, resetSandboxQuarantine } from "./sandbox/sandboxQuarantine";

const { upstream, updateNodeConfig } = vi.hoisted(() => ({
  upstream: {
    id: "up",
    result: {
      columns: [{ name: "fecha", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }],
      rows: [{ fecha: "2020-01-01", v: 1 }, { fecha: "2020-01-02", v: 2 }, { fecha: "2020-01-03", v: 3 }],
      totalRows: undefined as number | undefined,
    },
  },
  updateNodeConfig: vi.fn(),
}));

vi.mock("@/stores/dagStore", () => {
  const state = { updateNodeConfig, getUpstreamNodeIds: () => ["up"], nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

// Pass-through wrappers: they behave as the real modules and let a test count the calls or make the resolver fail.
const spies = vi.hoisted(() => ({
  generateCalls: 0,
  lenientPreparations: 0,
  resolveFailure: null as Error | null,
  /** The editor's value at every commit that shows it. */
  committedEditorValues: [] as string[],
}));

vi.mock("./ChartCodeCard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ChartCodeCard")>();
  const Card = actual.default;
  function RecordedCard(props: React.ComponentProps<typeof Card>) {
    React.useLayoutEffect(() => {
      spies.committedEditorValues.push(props.value);
    });
    return <Card {...props} />;
  }
  return { ...actual, default: RecordedCard };
});

vi.mock("./program/generate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./program/generate")>();
  return {
    ...actual,
    generateChartCode: (...args: Parameters<typeof actual.generateChartCode>) => {
      spies.generateCalls += 1;
      return actual.generateChartCode(...args);
    },
  };
});

vi.mock("./program/clean/resolve", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./program/clean/resolve")>();
  return {
    ...actual,
    resolveChartProgram: (...args: Parameters<typeof actual.resolveChartProgram>) => {
      if (spies.resolveFailure) throw spies.resolveFailure;
      return actual.resolveChartProgram(...args);
    },
  };
});

vi.mock("./sandbox/sandboxProtocol", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sandbox/sandboxProtocol")>();
  return {
    ...actual,
    prepareRows: (...args: Parameters<typeof actual.prepareRows>) => {
      if (args[2]?.temporalText !== "canonical") spies.lenientPreparations += 1;
      return actual.prepareRows(...args);
    },
  };
});

import ChartNodeBody from "./ChartNode";

const node = (config: Record<string, unknown>) => ({ id: "c1", type: "chart", config } as unknown as DAGNode);

beforeEach(() => {
  updateNodeConfig.mockClear();
  spies.generateCalls = 0;
  spies.lenientPreparations = 0;
  spies.resolveFailure = null;
  spies.committedEditorValues = [];
  window.localStorage.clear();
  window.sessionStorage.clear();
  // Timeouts start the page-wide sandbox quarantine: module state shared by every test of this file.
  resetSandboxQuarantine();
});

const posted = new WeakMap<Window, Record<string, unknown>[]>();

function sandboxFrame(container: HTMLElement) {
  const iframe = container.querySelector("iframe") as HTMLIFrameElement;
  expect(iframe).not.toBeNull();
  expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
  const target = iframe.contentWindow as Window;
  if (!posted.has(target)) {
    const messages: Record<string, unknown>[] = [];
    posted.set(target, messages);
    vi.spyOn(target, "postMessage").mockImplementation((message: unknown) => {
      messages.push(message as Record<string, unknown>);
    });
  }
  return iframe;
}

function fromSandbox(iframe: HTMLIFrameElement, data: Record<string, unknown>) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data: { canal: "vistrace-grafica", v: 1, ...data }, origin: "null", source: iframe.contentWindow }));
  });
}

function handshake(iframe: HTMLIFrameElement) {
  fireEvent.load(iframe);
  fromSandbox(iframe, { tipo: "lista" });
  const draws = (posted.get(iframe.contentWindow as Window) ?? []).filter((message) => message.tipo === "dibujar");
  expect(draws.length).toBeGreaterThan(0);
  return draws[draws.length - 1].id as string;
}

function openCodeTab() {
  fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.customs") }));
  return screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement;
}

const patches = () => updateNodeConfig.mock.calls.map((call) => call[1] as Record<string, unknown>);

/** What the «Código» tab must show for a catalog config: the clean code over the rows the step draws. */
function codeResultFor(
  config: Record<string, unknown>,
  columns: ColumnInfo[] = upstream.result.columns as ColumnInfo[],
  rows: Record<string, unknown>[] = upstream.result.rows as Record<string, unknown>[],
  settings: ChartSettings = {},
): ChartCodeResult {
  return generateChartCode({
    config: config as ChartConfig,
    columns,
    settings,
    rows: { canonical: prepareRows(rows, columns, { temporalText: "canonical" }), lenient: prepareRows(rows, columns) },
  });
}

function codeFor(...args: Parameters<typeof codeResultFor>): string {
  const result = codeResultFor(...args);
  expect(result.kind).toBe("code");
  return result.kind === "code" ? result.code : "";
}

const editorValue = () => (screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement).value;

describe("ChartNode", () => {
  it("draws ISO dates on a line chart without any warning notice", async () => {
    render(<ChartNodeBody node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
    await waitFor(() => expect(screen.getByRole("img")).toBeTruthy());
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("img").innerHTML).not.toContain("⚠");
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("fecha");
  });

  it("explains in Spanish when a bar chart gets dates stored as text", async () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
    const notice = await screen.findByRole("status");
    expect(notice.textContent).toContain(t("charts.warnings.title"));
    expect(notice.textContent).toContain("fecha");
    expect(screen.getByRole("img").innerHTML).not.toContain("⚠");
  });

  it("does not advise casting when the column is already a DATE", async () => {
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: "fecha", type: "DATE" }, { name: "v", type: "DOUBLE" }];
    try {
      render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
      const notice = await screen.findByRole("status");
      expect(notice.textContent).not.toContain("CAST");
      expect(notice.textContent).toContain("Línea");
    } finally {
      upstream.result.columns = original;
    }
  });

  it("custom code with an incomplete builder config is drawn in the sandbox instead of staying busy", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "return Plot.plot({marks:[Plot.dot(data,{x:'v',y:'v'})]})" })} />);
    const iframe = sandboxFrame(container);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    const id = handshake(iframe);
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] });
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("aria-controls only points to the panel that exists", () => {
    render(<ChartNodeBody node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
    for (const tab of screen.getAllByRole("tab")) {
      const controls = tab.getAttribute("aria-controls");
      if (controls) expect(document.getElementById(controls)).not.toBeNull();
    }
    expect(screen.getByRole("tab", { selected: true }).getAttribute("aria-controls")).toBeTruthy();
  });

  it("treemap draws exactly the palette the label colors assume", async () => {
    const { chartTheme } = await import("./chartTheme");
    const original = upstream.result.rows;
    upstream.result.rows = [{ fecha: "a", v: 1 }, { fecha: "b", v: 2 }, { fecha: "c", v: 3 }] as typeof original;
    try {
      render(<ChartNodeBody node={node({ chartType: "treemap", chartCatalogId: "treemap", xColumn: "fecha", yColumn: "v", colorColumn: "fecha" })} />);
      await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<rect"));
      const fills = Array.from(screen.getByRole("img").querySelectorAll("rect")).map((r) => r.getAttribute("fill")?.toLowerCase());
      for (const color of chartTheme.categoricalDefault.slice(0, 3)) expect(fills).toContain(color);
    } finally {
      upstream.result.rows = original;
    }
  });

  it("asks for the missing column", () => {
    render(<ChartNodeBody node={node({ chartType: "line", chartCatalogId: "line-chart" })} />);
    expect(screen.getByText(/Elige una columna/)).toBeTruthy();
  });

  it("says in an alert that columns with no values draw no marks", async () => {
    const saved = upstream.result.rows;
    upstream.result.rows = [{ fecha: "a", v: null }, { fecha: "b", v: null }] as never;
    try {
      render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(t("charts.states.noMarks"));
    } finally {
      upstream.result.rows = saved;
    }
  });

  it.each([
    ["horizontal-bar", "barX", { xColumn: "v", yColumn: "fecha" }],
    ["grouped-bar", "bar", { xColumn: "fecha", yColumn: "v", colorColumn: "serie", facetColumn: "fecha" }],
    ["stacked-bar", "stackedBar", { xColumn: "fecha", yColumn: "v", colorColumn: "serie" }],
  ])("says in an alert that a %s chart of a column with no values draws no marks", async (catalogId, chartType, columnsConfig) => {
    const saved = upstream.result.rows;
    const savedColumns = upstream.result.columns;
    upstream.result.rows = [{ fecha: "a", serie: "s", v: null }, { fecha: "b", serie: "t", v: null }] as never;
    upstream.result.columns = [{ name: "fecha", type: "VARCHAR" }, { name: "serie", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }];
    try {
      render(<ChartNodeBody node={node({ chartType, chartCatalogId: catalogId, ...columnsConfig } as never)} />);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(t("charts.states.noMarks"));
    } finally {
      upstream.result.rows = saved;
      upstream.result.columns = savedColumns;
    }
  });

  it("exposes chart type buttons with aria-pressed and tabs with the tabs pattern", () => {
    render(<ChartNodeBody node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
    const line = screen.getByRole("button", { name: "Línea" });
    expect(line.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Columnas" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("tablist")).toBeTruthy();
    const typeTab = screen.getByRole("tab", { name: t("charts.tabs.type") });
    expect(typeTab.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(typeTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: t("charts.tabs.data") }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel")).toBeTruthy();
    expect(screen.getByLabelText(getFieldLabelForTest())).toBeTruthy();
  });

  describe("presentation mode", () => {
    it("tells a viewer the chart is unconfigured without pointing at editor tabs", () => {
      const { container } = render(<ChartNodeBody presentationMode node={node({})} />);
      expect(screen.getByText("Gráfica sin configurar")).toBeTruthy();
      expect(screen.getByText("Todavía no se eligió qué mostrar en esta gráfica.")).toBeTruthy();
      expect(container.textContent ?? "").not.toContain("pestaña");
    });

    it("tells a viewer there is no data without asking them to connect anything", () => {
      const original = upstream.result.rows;
      upstream.result.rows = [] as unknown as typeof original;
      try {
        const { container } = render(<ChartNodeBody presentationMode node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
        expect(screen.getByText("Sin datos")).toBeTruthy();
        expect(screen.getByText("Esta gráfica todavía no tiene datos para mostrar.")).toBeTruthy();
        expect(container.textContent ?? "").not.toContain("Conecta");
      } finally {
        upstream.result.rows = original;
      }
    });
  });
});

function getFieldLabelForTest() {
  return t("charts.fields.time");
}

describe("ChartNode code tab", () => {
  const barCode = "function (datos, width) {\n  return Plot.plot({ width, marks: [Plot.barY(datos, { x: \"fecha\", y: \"v\" })] })\n}";

  it.each([
    ["vertical-bar", "bar"],
    ["line-chart", "line"],
  ])("«Ejecutar» with Plot.barY keeps code mode on (catalog variant %s)", (catalogId, type) => {
    render(<ChartNodeBody node={node({ chartType: type, chartCatalogId: catalogId, xColumn: "fecha", yColumn: "v" })} />);
    const editor = openCodeTab();
    fireEvent.change(editor, { target: { value: barCode } });
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
    expect(updateNodeConfig).toHaveBeenCalledWith("c1", { customCode: barCode, customEnabled: true, customBaseChartId: catalogId });
  });

  it("runs with Ctrl+Enter and ⌘+Enter once the text is edited, and does nothing with a blank draft", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
    const editor = openCodeTab();
    updateNodeConfig.mockClear();
    // The untouched generated text: the shortcut does nothing, like «Ejecutar», so the step never saves a copy of it.
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    expect(updateNodeConfig).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: `${editor.value} ` } });
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(updateNodeConfig).toHaveBeenCalledTimes(2);
    for (const patch of patches()) expect(patch).toMatchObject({ customEnabled: true });

    fireEvent.change(editor, { target: { value: "   " } });
    updateNodeConfig.mockClear();
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("autofill writes only columns the selectors of the type list, and leaves a filled field alone", () => {
    const entry = getChartCatalogEntry("horizontal-bar", "barX");
    const columns = upstream.result.columns as ColumnInfo[];
    updateNodeConfig.mockClear();
    render(<ChartNodeBody node={node({ chartType: "barX", chartCatalogId: "horizontal-bar" })} />);
    const written = Object.assign({}, ...patches()) as Record<string, unknown>;
    expect(getIncompatibleChartConfigPatch({ chartType: "barX", chartCatalogId: "horizontal-bar", ...written } as ChartConfig, entry, columns)).toEqual({});
    expect(written).not.toHaveProperty("xColumn");

    cleanup();
    updateNodeConfig.mockClear();
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
    for (const patch of patches()) expect(patch).not.toHaveProperty("xColumn");

    cleanup();
    updateNodeConfig.mockClear();
    render(<ChartNodeBody node={node({ chartType: "barX", chartCatalogId: "horizontal-bar", xColumn: "fecha" })} />);
    for (const patch of patches()) expect(patch).not.toHaveProperty("xColumn");
  });

  it("changing a column in «Datos» never writes the code", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customCode: "x()" })} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.data") }));
    updateNodeConfig.mockClear();
    const select = screen.getAllByRole("combobox")[0];
    fireEvent.change(select, { target: { value: "v" } });
    expect(updateNodeConfig).toHaveBeenCalled();
    for (const patch of patches()) {
      expect(patch).not.toHaveProperty("customCode");
      expect(patch).not.toHaveProperty("customBaseChartId");
    }
  });

  it("choosing a type while in code mode turns it off and keeps the code", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customEnabled: true, customCode: "x()" })} />);
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Línea" }));
    expect(patches()[0]).toMatchObject({ chartCatalogId: "line-chart", customEnabled: false });
    expect(patches()[0]).not.toHaveProperty("customCode");
  });

  it("the starter code is the generated code naming the step's columns, JSON-escaped", () => {
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: 'a"b', type: "VARCHAR" }, { name: "v", type: "DOUBLE" }];
    try {
      const config = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: 'a"b', yColumn: "v" };
      render(<ChartNodeBody node={node(config)} />);
      const editor = openCodeTab();
      expect(editor.value).toBe(codeFor(config));
      expect(editor.value).toContain('x: "a\\"b"');
    } finally {
      upstream.result.columns = original;
    }
  });

  it("the starter code uses the chosen columns and the mean for a rate", () => {
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: "region", type: "VARCHAR" }, { name: "rate", type: "DOUBLE" }];
    try {
      const config = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "region", yColumn: "rate" };
      render(<ChartNodeBody node={node(config)} />);
      const editor = openCodeTab();
      expect(editor.value).toBe(codeFor(config));
      expect(editor.value).toContain('x: "region"');
      expect(editor.value).toContain('y: "rate"');
      expect(editor.value).toContain('{ y: "mean" }');
    } finally {
      upstream.result.columns = original;
    }
  });

  it("with code mode off the generated code is shown; «Recuperar el código guardado» brings the saved code back without writing", () => {
    const config = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customCode: "mi código" };
    const generated = codeFor(config);
    const { rerender } = render(<ChartNodeBody node={node(config)} />);
    expect(openCodeTab().value).toBe(generated);
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.restoreSaved") }));
    expect((screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement).value).toBe("mi código");
    expect(screen.queryByRole("button", { name: t("charts.code.restoreSaved") })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText(t("charts.code.editorLabel")));
    expect(updateNodeConfig).not.toHaveBeenCalled();
    // Choosing columns never replaces the draft, nor writes the code.
    rerender(<ChartNodeBody node={node({ ...config, xColumn: "v" })} />);
    expect((screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement).value).toBe("mi código");
    for (const patch of patches()) expect(patch).not.toHaveProperty("customCode");
  });

  it("with code mode on the saved code is shown as it is, and choosing columns never replaces it", () => {
    const config = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customCode: "mi código", customEnabled: true };
    const { rerender } = render(<ChartNodeBody node={node(config)} />);
    expect(openCodeTab().value).toBe("mi código");
    expect(screen.queryByRole("button", { name: t("charts.code.restoreSaved") })).toBeNull();
    rerender(<ChartNodeBody node={node({ ...config, xColumn: "v" })} />);
    expect(openCodeTab().value).toBe("mi código");
  });

  it("the «Código» tab is the old card: heading, link-style «Ejecutar» and the textarea with its old classes", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
    const editor = openCodeTab();
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toContain(t("charts.code.heading"));
    expect(editor.getAttribute("aria-label")).toBe("Código de la gráfica (Observable Plot o d3)");
    expect(editor.className).toBe("subtle-scrollbar min-h-[260px] w-full resize-none overflow-x-auto overflow-y-hidden whitespace-pre bg-white px-3 py-3 font-mono text-[11px] leading-5 text-ink-secondary");
    expect(editor.hasAttribute("aria-describedby")).toBe(false);
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    expect(run.className).toContain("text-link-run-ink");
    expect(run.querySelector("svg")).not.toBeNull();
    expect(panel.querySelectorAll("button")).toHaveLength(1);
    expect(panel.querySelectorAll("label")).toHaveLength(0);
  });

  it("the code never runs in the page, in the editor or in presentation mode", async () => {
    const code = "globalThis.__vtRan = true; return Plot.plot({ marks: [] })";
    const g = globalThis as { __vtRan?: unknown };
    delete g.__vtRan;
    const editor = render(<ChartNodeBody node={node({ customEnabled: true, customCode: code })} />);
    const frame = sandboxFrame(editor.container);
    const id = handshake(frame);
    const draw = (posted.get(frame.contentWindow as Window) ?? []).find((message) => message.id === id);
    expect(draw).toMatchObject({ codigo: code, totalFilas: 3 });
    expect(draw).not.toHaveProperty("leyenda");
    editor.unmount();
    const presentation = render(<ChartNodeBody presentationMode node={node({ customEnabled: true, customCode: code })} />);
    sandboxFrame(presentation.container);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(g.__vtRan).toBeUndefined();
    expect(presentation.container.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts");
  });

  it("passes the code's warnings through the Spanish notice", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: {}, avisos: ["Some warning from Plot"] });
    expect(screen.getByRole("status").textContent).toContain(t("charts.warnings.title"));
  });

  it("words an unknown warning of the code step without the Datos tab", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: {}, avisos: ["Some warning from Plot"] });
    const status = screen.getByRole("status");
    expect(status.textContent).toContain(t("charts.warnings.otherCode"));
    expect(status.textContent).not.toContain(t("charts.warnings.other"));
  });

  /** The element whose own text is exactly `text`, checked to be visible without opening anything. */
  const visibleText = (root: HTMLElement, text: string) => {
    const match = Array.from(root.querySelectorAll("*")).find((element) => element.textContent === text && element.children.length === 0) as HTMLElement | undefined;
    expect(match, `"${text}" is shown`).toBeTruthy();
    expect(match!.closest("details")).toBeNull();
    return match!;
  };

  it("a runtime error shows its title, the engine's message as visible text and the line", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "ejecucion", mensaje: "noExiste is not defined", linea: 4 });
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("p")?.textContent).toBe(t("charts.errors.codeRuntime"));
    const message = visibleText(alert, "noExiste is not defined");
    expect(message.className).toContain("font-mono");
    expect(message.className).toContain("break-words");
    expect(alert.textContent).toContain(t("charts.errors.codeLine", { line: 4 }));
    expect(alert.textContent!.indexOf("noExiste")).toBeLessThan(alert.textContent!.indexOf(t("charts.errors.codeLine", { line: 4 })));
    expect(alert.querySelector("details")).toBeNull();
    expect(alert.textContent).not.toContain(t("charts.errors.details"));
    expect(alert.textContent).not.toContain("soporte");
    expect(screen.queryByRole("button", { name: t("charts.code.retry") })).toBeNull();
  });

  it("a runtime error without a line shows no line text", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "ejecucion", mensaje: "boom" });
    const alert = screen.getByRole("alert");
    visibleText(alert, "boom");
    expect(alert.textContent).not.toContain(t("charts.errors.codeLine", { line: 1 }).split("1")[0]);
  });

  it("a syntax error shows its title and the engine's message as visible text, markup as text", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "sintaxis", mensaje: "Unexpected token '<b>'" });
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("p")?.textContent).toBe(t("charts.errors.codeSyntax"));
    expect(visibleText(alert, "Unexpected token '<b>'").className).toContain("font-mono");
    expect(alert.querySelector("b")).toBeNull();
    expect(alert.querySelector("details")).toBeNull();
  });

  it.each([
    [{ clase: "sin-elemento", mensaje: "The code returned no element and drew nothing" }, t("charts.errors.customBadReturn"), false],
    [{ clase: "ayudante-retirado", mensaje: "retired helper: waffleY", nombre: "waffleY" }, t("charts.errors.codeRetiredHelper", { name: "waffleY" }), false],
    [{ clase: "entorno", mensaje: "Plot or d3 is not available" }, t("charts.errors.codeEnvironment"), true],
  ])("other sandbox errors show only their Spanish title (%o)", (error, text, retry) => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), ...error });
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("p")?.textContent).toBe(text);
    expect(alert.querySelectorAll("p")).toHaveLength(1);
    expect(alert.textContent).not.toContain(error.mensaje);
    expect(alert.querySelector("details")).toBeNull();
    expect(alert.querySelector("pre")).toBeNull();
    expect(Boolean(screen.queryByRole("button", { name: t("charts.code.retry") }))).toBe(retry);
  });

  it.each([
    ["ejecucion", "noExiste is not defined"],
    ["sintaxis", "Unexpected token"],
  ])("presentation mode shows no engine message for a %s error", (clase, mensaje) => {
    const { container } = render(<ChartNodeBody presentationMode node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase, mensaje, linea: 2 });
    expect(screen.getByText(t("charts.states.presentationUnavailable"))).toBeTruthy();
    expect(screen.getByText(t(clase === "sintaxis" ? "charts.errors.codeSyntax" : "charts.errors.codeRuntime"))).toBeTruthy();
    expect(container.textContent).not.toContain(mensaje);
    expect(container.textContent).not.toContain(t("charts.errors.codeLine", { line: 2 }));
    expect(container.querySelector("details")).toBeNull();
  });

  it("shows the data error when the rows cannot be sent", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    vi.spyOn(iframe.contentWindow as Window, "postMessage").mockImplementation((message: unknown) => {
      if ((message as { tipo?: string }).tipo === "dibujar") throw new DOMException("could not be cloned", "DataCloneError");
    });
    fireEvent.load(iframe);
    fromSandbox(iframe, { tipo: "lista" });
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("p")?.textContent).toBe(t("charts.errors.codeData"));
    expect(alert.textContent).not.toContain("cloned");
    expect(alert.querySelector("details")).toBeNull();
  });

  it("a draw that times out shows its text and «Intentar de nuevo» brings the sandbox back once the quarantine ends", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "while (true) {}" })} />);
      handshake(sandboxFrame(container));
      act(() => vi.advanceTimersByTime(8000));
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain(t("charts.errors.codeTimeout"));
      expect(alert.querySelector("details")).toBeNull();
      expect(alert.textContent).not.toContain("No answer");
      expect(container.querySelector("iframe")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
      expect(container.querySelector("iframe")).toBeNull();
      expect(screen.getByText(t("charts.code.restarting")).closest('[aria-busy="true"]')).not.toBeNull();
      act(() => vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS));
      expect(container.querySelector("iframe")).not.toBeNull();
      expect(screen.queryByText(t("charts.code.restarting"))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([false, true])("a chart restarting during the quarantine shows a busy state with its text and no iframe (presentation: %s)", (presentationMode) => {
    vi.useFakeTimers();
    try {
      const stuck = render(<ChartNodeBody node={{ ...node({ customEnabled: true, customCode: "while (true) {}" }), id: "c0" } as DAGNode} />);
      handshake(sandboxFrame(stuck.container));
      const { container } = render(<ChartNodeBody presentationMode={presentationMode} node={node({ customEnabled: true, customCode: "x()" })} />);
      const iframe = sandboxFrame(container);
      fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), avisos: [] });
      expect(container.querySelector('[aria-busy="true"]')).toBeNull();
      act(() => vi.advanceTimersByTime(8000));
      const busy = screen.getByText(t("charts.code.restarting"));
      expect(container.contains(busy)).toBe(true);
      expect(busy.closest('[aria-busy="true"]')).not.toBeNull();
      expect(container.querySelector("iframe")).toBeNull();
      expect(t("charts.code.restarting")).toBe("Reiniciando el entorno de gráficas. Tarda unos segundos…");
      act(() => vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS));
      expect(screen.queryByText(t("charts.code.restarting"))).toBeNull();
      const fresh = sandboxFrame(container);
      expect(fresh).not.toBe(iframe);
      expect(handshake(fresh)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("the environment error no longer asks to reload the page", () => {
    expect(t("charts.errors.codeEnvironment")).toBe("No se pudo cargar el entorno de gráficas.");
  });

  it.each([false, true])("a sandbox that never answers shows the environment text and «Intentar de nuevo» tries again (presentation: %s)", (presentationMode) => {
    vi.useFakeTimers();
    try {
      const { container } = render(<ChartNodeBody presentationMode={presentationMode} node={node({ customEnabled: true, customCode: "x()" })} />);
      const first = sandboxFrame(container);
      fireEvent.load(first);
      act(() => vi.advanceTimersByTime(8000));
      expect(screen.getByText(t("charts.errors.codeEnvironment"))).toBeTruthy();
      expect(container.querySelector("iframe")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
      // The retry waits for the end of the quarantine that the handshake timeout started.
      expect(container.querySelector("iframe")).toBeNull();
      expect(screen.getByText(t("charts.code.restarting"))).toBeTruthy();
      act(() => vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS));
      const fresh = sandboxFrame(container);
      expect(fresh).not.toBe(first);
      const id = handshake(fresh);
      const draws = (posted.get(fresh.contentWindow as Window) ?? []).filter((message) => message.tipo === "dibujar");
      expect(draws).toHaveLength(1);
      expect(draws[0]).toMatchObject({ codigo: "x()" });
      fromSandbox(fresh, { tipo: "dibujada", id, avisos: [] });
      expect(screen.queryByText(t("charts.errors.codeEnvironment"))).toBeNull();
      expect(screen.queryByRole("button", { name: t("charts.code.retry") })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("an environment error reported by the sandbox also offers «Intentar de nuevo», which draws again in a new document", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    const oldWindow = iframe.contentWindow as Window;
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "entorno", mensaje: "Plot or d3 is not available" });
    const draws = (target: Window) => (posted.get(target) ?? []).filter((message) => message.tipo === "dibujar");
    expect(draws(oldWindow)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
    const fresh = sandboxFrame(container);
    expect(fresh).not.toBe(iframe);
    handshake(fresh);
    expect(draws(fresh.contentWindow as Window)).toHaveLength(1);
    expect(draws(fresh.contentWindow as Window)[0]).toMatchObject({ codigo: "x()" });
    expect(draws(oldWindow)).toHaveLength(1);
  });

  it("«Ejecutar» while the previous code has not answered sends nothing to the stuck document and draws the new code once", () => {
    const config = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customEnabled: true, customCode: "while (true) {}" };
    const { container, rerender } = render(<ChartNodeBody node={node(config)} />);
    const stuck = sandboxFrame(container);
    const stuckWindow = stuck.contentWindow as Window;
    handshake(stuck);
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBe("1");
    const editor = openCodeTab();
    fireEvent.change(editor, { target: { value: "y()" } });
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    // The store applies the patch.
    rerender(<ChartNodeBody node={node({ ...config, customCode: "y()" })} />);
    const fresh = sandboxFrame(container);
    expect(fresh).not.toBe(stuck);
    const draws = (target: Window) => (posted.get(target) ?? []).filter((message) => message.tipo === "dibujar");
    expect(draws(stuckWindow)).toHaveLength(1);
    handshake(fresh);
    expect(draws(fresh.contentWindow as Window)).toHaveLength(1);
    expect(draws(fresh.contentWindow as Window)[0].codigo).toBe("y()");
    expect(draws(stuckWindow)).toHaveLength(1);
  });

  it.each([false, true])("a chart that did not finish last time is paused (presentation: %s)", (presentationMode) => {
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    const { container } = render(<ChartNodeBody presentationMode={presentationMode} node={node({ customEnabled: true, customCode: "x()" })} />);
    expect(screen.getByText(t("charts.code.paused"))).toBeTruthy();
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.drawAgain") }));
    expect(container.querySelector("iframe")).not.toBeNull();
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBeNull();
  });

  it("«Ejecutar» runs even when a marker was left while code mode was off", () => {
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}c1`, "1");
    const config = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customEnabled: false, customCode: "x()" };
    const { container, rerender } = render(<ChartNodeBody node={node(config)} />);
    const editor = openCodeTab();
    fireEvent.change(editor, { target: { value: "y()" } });
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}c1`)).toBeNull();
    // The store applies the patch: code mode on with the new code.
    rerender(<ChartNodeBody node={node({ ...config, customEnabled: true, customCode: "y()" })} />);
    expect(screen.queryByText(t("charts.code.paused"))).toBeNull();
    const iframe = sandboxFrame(container);
    handshake(iframe);
    const draws = (posted.get(iframe.contentWindow as Window) ?? []).filter((message) => message.tipo === "dibujar");
    expect(draws[draws.length - 1].codigo).toBe("y()");
  });

  it("an error in presentation mode uses the presentation state", () => {
    const { container } = render(<ChartNodeBody presentationMode node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "sintaxis", mensaje: "bad" });
    expect(screen.getByText(t("charts.states.presentationUnavailable"))).toBeTruthy();
    expect(screen.getByText(t("charts.errors.codeSyntax"))).toBeTruthy();
  });
});

// ── «Crear gráfica» as it was at f5aa173 ─────────────────────────────────────

describe("ChartNode «Opciones» and texts as before", () => {
  const lineConfig = { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" };

  it.each([
    ["a code-mode config", { ...lineConfig, customEnabled: true, customCode: "x()" }],
    ["a waffle-chart config", { chartType: "waffle", chartCatalogId: "waffle-chart", xColumn: "fecha", yColumn: "v" }],
  ])("«Opciones» has exactly «Título» and «Pie de la gráfica» under «Textos de la gráfica» for %s", (_name, config) => {
    render(<ChartNodeBody node={node(config)} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toContain("Textos de la gráfica");
    expect(Array.from(panel.querySelectorAll("label")).map((label) => label.textContent)).toEqual(["Título", "Pie de la gráfica"]);
    const fields = panel.querySelectorAll("input, select, textarea");
    expect(fields).toHaveLength(2);
    expect((screen.getByLabelText("Título") as HTMLInputElement).placeholder).toBe("Escribe un título");
    expect((screen.getByLabelText("Pie de la gráfica") as HTMLInputElement).placeholder).toBe("Escribe un pie de gráfica");
    for (const field of Array.from(fields)) expect((field as HTMLInputElement).type).toBe("text");
    expect(screen.getByRole("button", { name: "← Datos" })).toBeTruthy();
  });

  it("«Opciones» of a line chart adds «Cuadrícula» after «Pie de la gráfica»", () => {
    render(<ChartNodeBody node={node(lineConfig)} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    const panel = screen.getByRole("tabpanel");
    expect(Array.from(panel.querySelectorAll("label")).map((label) => label.textContent)).toEqual(["Título", "Pie de la gráfica", "Cuadrícula"]);
    expect(screen.getByRole("button", { name: "← Datos" })).toBeTruthy();
  });

  it("the text fields never write the code", () => {
    render(<ChartNodeBody node={node({ ...lineConfig, customCode: "x()" })} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    updateNodeConfig.mockClear();
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Pie de la gráfica"), { target: { value: "P" } });
    expect(patches()).toEqual([{ title: "T" }, { caption: "P" }]);
  });

  const REMOVED_TEXTS = [
    "Subtítulo", "Leyenda", "Descripción", "Textos y leyenda", "Usar la gráfica del catálogo", "← Opciones",
    "Los campos vacíos usan", "Hay cambios sin ejecutar", "La gráfica se dibuja con este código", "La gráfica usa el tipo del catálogo",
    "Esta gráfica se dibuja con el código", "La gráfica usa solo las primeras", "lector de pantalla", "Puedes pegar una receta",
  ];

  it.each([false, true])("no element shows a removed text, in any tab (code mode: %s)", (customEnabled) => {
    const { container } = render(<ChartNodeBody node={node({ ...lineConfig, customEnabled, customCode: "x()", title: "T", caption: "P" })} />);
    const tabs = [t("charts.tabs.type"), t("charts.tabs.data"), t("charts.tabs.options"), t("charts.tabs.customs")];
    for (const tab of tabs) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      for (const text of REMOVED_TEXTS) expect(container.textContent).not.toContain(text);
    }
    expect(container.querySelector("figure")).toBeNull();
    expect(container.querySelector("figcaption")).toBeNull();
  });

  it("the editor shows the title above the chart and the caption below, with their old classes", async () => {
    render(<ChartNodeBody node={node({ ...lineConfig, title: "Mi título", caption: "Mi pie" })} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    const title = screen.getByText("Mi título");
    const caption = screen.getByText("Mi pie");
    expect(title.className).toBe("px-1 text-[11px] font-semibold text-ink-secondary");
    expect(caption.className).toBe("px-1 text-[11px] leading-relaxed text-ink-muted");
    const img = screen.getByRole("img");
    expect(title.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(img.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(img.hasAttribute("aria-describedby")).toBe(false);
  });

  it("presentation mode shows the chart without its title and the caption below, as before", async () => {
    const { container } = render(<ChartNodeBody presentationMode node={node({ ...lineConfig, title: "Mi título", caption: "Mi pie" })} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    expect(screen.queryByText("Mi título")).toBeNull();
    const caption = screen.getByText("Mi pie");
    expect(caption.className).toBe("px-1 text-xs leading-relaxed text-ink-muted");
    expect((container.firstElementChild as HTMLElement).className).toBe("flex h-full min-h-0 flex-col gap-3");
    expect(screen.getByRole("img").className).toBe("chart-container h-full min-h-[220px] rounded-xl border border-slate-100 bg-white p-4 shadow-sm");
  });

  it("a code chart keeps the title above and the caption below", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()", title: "Mi título", caption: "Mi pie" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), avisos: [] });
    expect(screen.getByText("Mi título")).toBeTruthy();
    expect(screen.getByText("Mi pie")).toBeTruthy();
    expect(iframe.getAttribute("title")).toBe(t("charts.chart.descriptionCustomTitled", { title: "Mi título" }));
  });

  it("the texts of the code tab and of the bad return are the agreed ones", () => {
    expect(t("charts.code.editorLabel")).toBe("Código de la gráfica (Observable Plot o d3)");
    expect(t("charts.errors.customBadReturn")).toBe("El código no devolvió ni dibujó una gráfica. Devuelve el elemento (Plot.plot({ … }) o svg.node()) o dibújala dentro de «contenedor».");
  });
});

describe("ChartNode kinds", () => {
  it("renders the code step for a variant: \"code\" node and the catalog step otherwise", () => {
    const { rerender } = render(<ChartNodeBody node={node({ variant: "code", customEnabled: true, customCode: "x()" })} />);
    expect(screen.getByLabelText(t("charts.code.editorLabel"))).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
    rerender(<ChartNodeBody node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
    expect(screen.getByRole("tablist")).toBeTruthy();
    expect(screen.queryByLabelText(t("charts.code.editorLabel"))).toBeNull();
    rerender(<ChartNodeBody node={node({ variant: "code", customEnabled: true, customCode: "x()" })} />);
    expect(screen.getByLabelText(t("charts.code.editorLabel"))).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("a config whose variant is something else is a catalog chart", () => {
    render(<ChartNodeBody node={node({ variant: "otro", chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
    expect(screen.getByRole("tablist")).toBeTruthy();
  });
});

// ── Settings and the generated «Código» tab ──────────────────────────────────

describe("ChartNode settings", () => {
  const base = { xColumn: "fecha", yColumn: "v" };
  const optionLabels = (config: Record<string, unknown>) => {
    render(<ChartNodeBody node={node(config)} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    const labels = Array.from(screen.getByRole("tabpanel").querySelectorAll("label")).map((label) => label.textContent);
    return labels.slice(2);
  };
  const L = (key: string) => t(`charts.settings.${key}` as "charts.settings.grid");

  it.each([
    ["vertical-bar without colour", { chartType: "bar", chartCatalogId: "vertical-bar", ...base }, ["xLabels", "order", "aggregateBar", "grid", "showValues"]],
    ["vertical-bar with colour: no show values", { chartType: "bar", chartCatalogId: "vertical-bar", ...base, colorColumn: "fecha" }, ["xLabels", "order", "aggregateBar", "grid"]],
    ["horizontal-bar", { chartType: "barX", chartCatalogId: "horizontal-bar", ...base }, ["order", "aggregateBar", "grid", "showValues"]],
    ["stacked-bar", { chartType: "stackedBar", chartCatalogId: "stacked-bar", ...base, colorColumn: "fecha" }, ["xLabels", "order", "aggregateBar", "grid"]],
    ["histogram", { chartType: "histogram", chartCatalogId: "histogram", xColumn: "v" }, ["grid"]],
    ["dot-comparison", { chartType: "dot", chartCatalogId: "dot-comparison", ...base }, ["xLabels", "order", "aggregateDot", "grid", "showValues"]],
    ["heatmap without colour: no aggregation", { chartType: "heatmap", chartCatalogId: "heatmap", xColumn: "fecha", yColumn: "fecha" }, ["xLabels", "grid"]],
    ["heatmap with colour: aggregation", { chartType: "heatmap", chartCatalogId: "heatmap", xColumn: "fecha", yColumn: "fecha", colorColumn: "v" }, ["xLabels", "aggregateCell", "grid"]],
  ])("the controls of %s match the table", (_name, config, keys) => {
    const labels = optionLabels(config);
    expect([...labels].sort()).toEqual([...(keys as string[]).map(L)].sort());
  });

  it.each([
    ["code mode", { chartType: "bar", chartCatalogId: "vertical-bar", ...base, customEnabled: true, customCode: "x()" }],
    ["waffle", { chartType: "waffle", chartCatalogId: "waffle-chart", ...base }],
    ["a chart that is not ready", { chartType: "bar", chartCatalogId: "vertical-bar" }],
  ])("settings are hidden in %s", (_name, config) => {
    expect(optionLabels(config)).toEqual([]);
  });

  it("one patch per gesture, exactly { chartSettings }, and back to automatic gives undefined", () => {
    const config = { chartType: "bar", chartCatalogId: "vertical-bar", ...base };
    const { rerender } = render(<ChartNodeBody node={node(config)} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    updateNodeConfig.mockClear();
    fireEvent.change(screen.getByLabelText(L("order")), { target: { value: "desc" } });
    expect(patches()).toEqual([{ chartSettings: { order: "desc" } }]);
    rerender(<ChartNodeBody node={node({ ...config, chartSettings: { order: "desc" } })} />);
    updateNodeConfig.mockClear();
    fireEvent.change(screen.getByLabelText(L("order")), { target: { value: "" } });
    expect(patches()).toEqual([{ chartSettings: undefined }]);
  });

  it("the show-values checkbox writes one patch", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", ...base })} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByLabelText(L("showValues")));
    expect(patches()).toEqual([{ chartSettings: { showValues: true } }]);
  });

  it("nothing is written on mount or when «Opciones» opens, even with stored settings", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", ...base, chartSettings: { order: "desc", grid: "off" } })} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    expect(updateNodeConfig).not.toHaveBeenCalled();
    expect((screen.getByLabelText(L("order")) as HTMLSelectElement).value).toBe("desc");
  });
});

describe("ChartNode generated code tab", () => {
  const bar = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" };
  const run = () => fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
  /** Rows whose labels and values change the margins, the rotation and the number format of the text. */
  const BIG_ROWS = [
    { fecha: "una etiqueta bastante larga número uno", v: 4_000_000 },
    { fecha: "una etiqueta bastante larga número dos", v: 5_000_000 },
    { fecha: "una etiqueta bastante larga número tres", v: 3_500_000 },
  ];

  /** Runs `body` with other rows upstream, then puts the default rows back. */
  const withRows = async (rows: Record<string, unknown>[], body: () => void | Promise<void>) => {
    const original = upstream.result.rows;
    upstream.result.rows = rows as typeof original;
    try {
      await body();
    } finally {
      upstream.result.rows = original;
    }
  };

  it("the tab text is the clean code for the rows the step draws", async () => {
    await withRows(BIG_ROWS, () => {
      render(<ChartNodeBody node={node(bar)} />);
      const value = openCodeTab().value;
      expect(value).toBe(codeFor(bar, undefined, BIG_ROWS));
      expect(value.startsWith("Plot.plot({")).toBe(true);
      expect(value).toContain('x: "fecha"');
      expect(value).not.toContain("function");
      expect(value).not.toContain("comoEnCrearGrafica");
      // The rows count: without them the text is the generic one, a different text for these rows.
      expect(value).not.toBe(codeFor(bar, undefined, []));
    });
  });

  it("shows the setup message, without an editor, when the chart is not ready", () => {
    const config = { chartType: "bar", chartCatalogId: "vertical-bar" };
    render(<ChartNodeBody node={node(config)} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.customs") }));
    expect(screen.getByRole("tabpanel").textContent).toContain(getChartSetupMessage(config as ChartConfig, getChartCatalogEntry("vertical-bar", "bar")));
    expect(screen.queryByLabelText(t("charts.code.editorLabel"))).toBeNull();
  });

  it("a setup error on the rows shows its message in the tab, the same text the page shows, without an editor", async () => {
    const config = { chartType: "grid", chartCatalogId: "grid-cartogram", xColumn: "fecha", yColumn: "fecha", colorColumn: "v" };
    const result = codeResultFor(config);
    expect(result.kind).toBe("setup");
    if (result.kind !== "setup") return;
    render(<ChartNodeBody node={node(config)} />);
    expect((await screen.findByRole("alert")).textContent).toContain(result.message);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.customs") }));
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toBe(result.message);
    expect(panel.querySelector("p")?.className).toBe("text-[11px] text-ink-muted");
    expect(screen.queryByLabelText(t("charts.code.editorLabel"))).toBeNull();
  });

  it("a waffle chart shows the two notice texts and no editor", () => {
    render(<ChartNodeBody node={node({ chartType: "waffle", chartCatalogId: "waffle-chart", xColumn: "fecha", yColumn: "v" })} />);
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.customs") }));
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toContain(t("charts.code.notConvertible"));
    expect(panel.textContent).toContain(t("charts.code.notConvertibleHint"));
    expect(screen.queryByLabelText(t("charts.code.editorLabel"))).toBeNull();
  });

  it("an untouched draft follows a settings change and an edited draft is kept", () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    expect(openCodeTab().value).toBe(codeFor(bar));
    rerender(<ChartNodeBody node={node({ ...bar, chartSettings: { order: "desc" } })} />);
    expect(editorValue()).toBe(codeFor(bar, undefined, undefined, { order: "desc" }));

    fireEvent.change(screen.getByLabelText(t("charts.code.editorLabel")), { target: { value: "mi edición" } });
    rerender(<ChartNodeBody node={node({ ...bar, chartSettings: { order: "asc" } })} />);
    expect(editorValue()).toBe("mi edición");
  });

  it("an untouched draft follows a data refresh and an edited draft is kept", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    const before = openCodeTab().value;
    expect(before).toBe(codeFor(bar));
    await withRows(BIG_ROWS, () => {
      rerender(<ChartNodeBody node={node(bar)} />);
      expect(editorValue()).toBe(codeFor(bar, undefined, BIG_ROWS));
      expect(editorValue()).not.toBe(before);
      fireEvent.change(screen.getByLabelText(t("charts.code.editorLabel")), { target: { value: "mi edición" } });
    });
    rerender(<ChartNodeBody node={node(bar)} />);
    expect(editorValue()).toBe("mi edición");
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("the text is generated even without rows (the generic text) and follows the rows when they arrive", async () => {
    let rerenderNode: ((ui: React.ReactElement) => void) | undefined;
    await withRows([], () => {
      const { rerender } = render(<ChartNodeBody node={node(bar)} />);
      rerenderNode = rerender;
      expect(openCodeTab().value).toBe(codeFor(bar, undefined, []));
    });
    rerenderNode!(<ChartNodeBody node={node(bar)} />);
    expect(editorValue()).toBe(codeFor(bar));
  });

  it("resizing the chart never changes the text", async () => {
    let size = { width: 0, height: 0 };
    const callbacks: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { callbacks.push(callback); }
      observe() {}
      disconnect() {}
    });
    const widthSpy = vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => size.width);
    const heightSpy = vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => size.height);
    try {
      render(<ChartNodeBody node={node(bar)} />);
      const svgWidth = () => screen.getByRole("img").querySelector("svg")?.getAttribute("width");
      await waitFor(() => expect(svgWidth()).toBe(String(computePlotSize(0, 0).width)));
      const before = openCodeTab().value;
      expect(before).toBe(codeFor(bar));
      for (const next of [{ width: 1200, height: 700 }, { width: 500, height: 260 }]) {
        size = next;
        act(() => { for (const callback of callbacks) callback(); });
        // The page draws at the new size: the resize really happened.
        await waitFor(() => expect(svgWidth()).toBe(String(computePlotSize(next.width, next.height).width)));
        expect(editorValue()).toBe(before);
      }
    } finally {
      widthSpy.mockRestore();
      heightSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("«Ejecutar» on the untouched generated text does nothing: no write, and the chart keeps following the data", async () => {
    const { container, rerender } = render(<ChartNodeBody node={node(bar)} />);
    const editor = openCodeTab();
    updateNodeConfig.mockClear();
    run();
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    expect(updateNodeConfig).not.toHaveBeenCalled();
    // The button is still there and looks the same.
    expect(screen.getByRole("button", { name: t("charts.code.run") }).className).toContain("text-link-run-ink");
    expect(container.querySelector("iframe")).toBeNull();
    await withRows(BIG_ROWS, async () => {
      rerender(<ChartNodeBody node={node(bar)} />);
      expect(editorValue()).toBe(codeFor(bar, undefined, BIG_ROWS));
      await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("una etiqueta bastante larga"));
    });
  });

  it("«Ejecutar» after adding one character saves the text and turns code mode on", () => {
    render(<ChartNodeBody node={node(bar)} />);
    const editor = openCodeTab();
    const edited = `${editor.value}\n`;
    fireEvent.change(editor, { target: { value: edited } });
    updateNodeConfig.mockClear();
    run();
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
    expect(updateNodeConfig).toHaveBeenCalledWith("c1", { customCode: edited, customEnabled: true, customBaseChartId: "vertical-bar" });
  });

  it.each([
    ["the saved text equals the generated one", () => codeFor(bar)],
    ["any saved text", () => "x()"],
  ])("in code mode «Ejecutar» and the shortcut always save (%s)", (_name, saved) => {
    const code = saved();
    render(<ChartNodeBody node={node({ ...bar, customEnabled: true, customCode: code })} />);
    const editor = openCodeTab();
    expect(editor.value).toBe(code);
    updateNodeConfig.mockClear();
    run();
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    expect(patches()).toEqual([1, 2, 3].map(() => ({ customCode: code, customEnabled: true, customBaseChartId: "vertical-bar" })));
  });

  it("«Ejecutar» saves exactly the editor text, and from then on the tab shows the saved text, even after a data refresh", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    const edited = `${openCodeTab().value} `;
    fireEvent.change(screen.getByLabelText(t("charts.code.editorLabel")), { target: { value: edited } });
    run();
    expect(patches()).toEqual([{ customCode: edited, customEnabled: true, customBaseChartId: "vertical-bar" }]);
    // The store applies the patch.
    const saved = { ...bar, customCode: edited, customEnabled: true, customBaseChartId: "vertical-bar" };
    rerender(<ChartNodeBody node={node(saved)} />);
    expect(editorValue()).toBe(edited);
    await withRows(BIG_ROWS, () => {
      rerender(<ChartNodeBody node={node(saved)} />);
      expect(editorValue()).toBe(edited);
    });
  });

  it("choosing a type in code mode shows the new type's generated code", () => {
    const { rerender } = render(<ChartNodeBody node={node({ ...bar, customEnabled: true, customCode: "x()" })} />);
    expect(openCodeTab().value).toBe("x()");
    const line = { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" };
    rerender(<ChartNodeBody node={node({ ...line, customEnabled: false, customCode: "x()" })} />);
    expect(editorValue()).toBe(codeFor(line));
  });
});

describe("ChartNode «Código» text only while the tab is open", () => {
  const bar = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" };
  const run = () => fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
  const openTab = (name: "type" | "data" | "options" | "customs") => fireEvent.click(screen.getByRole("tab", { name: t(`charts.tabs.${name}`) }));
  const REFRESHED = [{ fecha: "otra etiqueta", v: 7_000_000 }, { fecha: "una más", v: 9 }];
  const chartDrawn = () => waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));

  /** Runs `body` with other rows upstream (a data refresh), then puts the default rows back. */
  const withRows = async (rows: Record<string, unknown>[], body: () => void | Promise<void>) => {
    const original = upstream.result.rows;
    upstream.result.rows = rows as typeof original;
    try {
      await body();
    } finally {
      upstream.result.rows = original;
    }
  };

  it("with the tab closed the text is not generated and no second copy of the rows is made; the chart and the other tabs are as always", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    await chartDrawn();
    await withRows(REFRESHED, async () => {
      rerender(<ChartNodeBody node={node(bar)} />);
      await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("otra etiqueta"));
    });
    rerender(<ChartNodeBody node={node({ ...bar, chartSettings: { order: "desc" } })} />);
    openTab("data");
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);
    openTab("options");
    expect(screen.getByLabelText(t("charts.settings.order"))).toBeTruthy();
    openTab("type");
    expect(spies.generateCalls).toBe(0);
    expect(spies.lenientPreparations).toBe(0);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("presentation mode never generates the text, even with the tab left open", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    openTab("customs");
    spies.generateCalls = 0;
    spies.lenientPreparations = 0;
    rerender(<ChartNodeBody presentationMode node={node(bar)} />);
    await chartDrawn();
    await withRows(REFRESHED, () => {
      rerender(<ChartNodeBody presentationMode node={node(bar)} />);
    });
    expect(spies.generateCalls).toBe(0);
    expect(spies.lenientPreparations).toBe(0);
    // Back in the editor the tab shows the text at once.
    spies.committedEditorValues = [];
    rerender(<ChartNodeBody node={node(bar)} />);
    expect(editorValue()).toBe(codeFor(bar));
    expect(spies.committedEditorValues.every((value) => value === codeFor(bar))).toBe(true);
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("code mode with saved code: the frame draws it with the tab closed, without generating the text", () => {
    const { container } = render(<ChartNodeBody node={node({ ...bar, customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    const id = handshake(iframe);
    expect((posted.get(iframe.contentWindow as Window) ?? []).find((message) => message.id === id)).toMatchObject({ codigo: "x()" });
    expect(spies.generateCalls).toBe(0);
    expect(openCodeTab().value).toBe("x()");
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("code mode with no saved code: nothing drawn in a frame with the tab closed; opening it shows the text and «Ejecutar» saves it", () => {
    const config = { ...bar, customEnabled: true };
    const { container } = render(<ChartNodeBody node={node(config)} />);
    expect(container.querySelector("iframe")).toBeNull();
    expect(spies.generateCalls).toBe(0);
    const editor = openCodeTab();
    expect(editor.value).toBe(codeFor(bar));
    expect(spies.committedEditorValues).toEqual(spies.committedEditorValues.map(() => codeFor(bar)));
    expect(updateNodeConfig).not.toHaveBeenCalled();
    run();
    expect(patches()).toEqual([{ customCode: codeFor(bar), customEnabled: true, customBaseChartId: "vertical-bar" }]);
  });

  it("when the tab opens the editor shows the text in the same commit, never an empty editor first", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    openCodeTab();
    expect(spies.committedEditorValues.length).toBeGreaterThan(0);
    expect(spies.committedEditorValues).toEqual(spies.committedEditorValues.map(() => codeFor(bar)));
    // Closed during a data refresh, then opened again: the fresh text from the first commit.
    openTab("type");
    await withRows(REFRESHED, () => {
      rerender(<ChartNodeBody node={node(bar)} />);
      spies.committedEditorValues = [];
      openCodeTab();
      const fresh = codeFor(bar, undefined, REFRESHED);
      expect(spies.committedEditorValues.length).toBeGreaterThan(0);
      expect(spies.committedEditorValues).toEqual(spies.committedEditorValues.map(() => fresh));
    });
  });

  it("an edited draft survives closing and reopening the tab, and a data refresh meanwhile", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    fireEvent.change(openCodeTab(), { target: { value: "mi edición" } });
    openTab("type");
    await withRows(REFRESHED, () => {
      rerender(<ChartNodeBody node={node(bar)} />);
      expect(openCodeTab().value).toBe("mi edición");
    });
    openTab("data");
    expect(openCodeTab().value).toBe("mi edición");
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("the saved code brought back with «Recuperar» survives closing and reopening the tab", () => {
    const config = { ...bar, customCode: "mi código" };
    render(<ChartNodeBody node={node(config)} />);
    expect(openCodeTab().value).toBe(codeFor(bar));
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.restoreSaved") }));
    openTab("type");
    expect(openCodeTab().value).toBe("mi código");
    expect(screen.queryByRole("button", { name: t("charts.code.restoreSaved") })).toBeNull();
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  it("an untouched draft shows the fresh text when the tab is opened again, and «Ejecutar» on it still does nothing", async () => {
    const { rerender } = render(<ChartNodeBody node={node(bar)} />);
    expect(openCodeTab().value).toBe(codeFor(bar));
    openTab("type");
    await withRows(REFRESHED, () => {
      rerender(<ChartNodeBody node={node(bar)} />);
      const editor = openCodeTab();
      expect(editor.value).toBe(codeFor(bar, undefined, REFRESHED));
      run();
      fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    });
    expect(updateNodeConfig).not.toHaveBeenCalled();
  });

  describe("when the text cannot be generated", () => {
    const overflow = () => new RangeError("Maximum call stack size exceeded");

    it("the tab shows one message from the catalog, without an editor, and the chart is still drawn", async () => {
      spies.resolveFailure = overflow();
      render(<ChartNodeBody node={node(bar)} />);
      await chartDrawn();
      fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.customs") }));
      const panel = screen.getByRole("tabpanel");
      expect(panel.textContent).toBe(t("charts.code.generationFailed"));
      expect(panel.querySelectorAll("p")).toHaveLength(1);
      expect(screen.queryByLabelText(t("charts.code.editorLabel"))).toBeNull();
      expect(screen.getByRole("img").innerHTML).toContain("<svg");
      expect(updateNodeConfig).not.toHaveBeenCalled();
    });

    it("the message is the agreed text", () => {
      expect(t("charts.code.generationFailed")).toBe("No se pudo generar el código de esta gráfica con estos datos.");
    });

    it("in code mode the tab still shows the saved code, and the frame draws it", () => {
      spies.resolveFailure = overflow();
      const { container } = render(<ChartNodeBody node={node({ ...bar, customEnabled: true, customCode: "x()" })} />);
      const iframe = sandboxFrame(container);
      handshake(iframe);
      expect(openCodeTab().value).toBe("x()");
    });

    it("presentation mode draws the chart", async () => {
      spies.resolveFailure = overflow();
      render(<ChartNodeBody presentationMode node={node(bar)} />);
      await chartDrawn();
    });
  });

  it("the frame gets the page's rows for saved code in the old long form and the code-chart rows for any other text", () => {
    const legacy = fs.readFileSync(path.resolve(__dirname, "program/equivalence/__fixtures__/legacy/vertical-bar.js"), "utf8");
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: "fecha", type: "DATE" }, { name: "v", type: "DOUBLE" }];
    try {
      const columns = upstream.result.columns as ColumnInfo[];
      const rows = upstream.result.rows as Record<string, unknown>[];
      // ISO text in a DATE column: the two preparations differ, so the test sees which one reached the frame.
      expect(prepareRows(rows, columns, { temporalText: "canonical" })).not.toEqual(prepareRows(rows, columns));
      for (const [code, expected] of [
        [legacy, prepareRows(rows, columns, { temporalText: "canonical" })],
        ["Plot.plot({ marks: [] })", prepareRows(rows, columns)],
        [codeFor(bar, columns, rows), prepareRows(rows, columns)],
      ] as const) {
        const { container, unmount } = render(<ChartNodeBody node={node({ ...bar, customEnabled: true, customCode: code })} />);
        const iframe = sandboxFrame(container);
        const id = handshake(iframe);
        const draw = (posted.get(iframe.contentWindow as Window) ?? []).find((message) => message.id === id);
        expect(draw?.codigo).toBe(code);
        expect(draw?.datos).toEqual(expected);
        unmount();
      }
    } finally {
      upstream.result.columns = original;
    }
  });

  it("grid cartogram on numeric columns with no rows: the editor with the generic text and «Recuperar el código guardado»", async () => {
    const originalColumns = upstream.result.columns;
    upstream.result.columns = [{ name: "gx", type: "INTEGER" }, { name: "gy", type: "INTEGER" }, { name: "v", type: "DOUBLE" }];
    try {
      await withRows([], () => {
        const config = { chartType: "grid", chartCatalogId: "grid-cartogram", xColumn: "gx", yColumn: "gy", colorColumn: "v", customCode: "mi código" };
        const generic = codeFor(config, upstream.result.columns as ColumnInfo[], []);
        render(<ChartNodeBody node={node(config)} />);
        expect(openCodeTab().value).toBe(generic);
        fireEvent.click(screen.getByRole("button", { name: t("charts.code.restoreSaved") }));
        expect(editorValue()).toBe("mi código");
        expect(updateNodeConfig).not.toHaveBeenCalled();
      });
    } finally {
      upstream.result.columns = originalColumns;
    }
  });
});
