import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { t } from "@/i18n";
import type { DAGNode } from "@/engine/types";
import { CHART_RUN_MARKER_PREFIX } from "./sandbox/CodeChartSurface";

const { upstream, updateNodeConfig } = vi.hoisted(() => ({
  upstream: {
    id: "up",
    result: {
      columns: [{ name: "fecha", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }],
      rows: [{ fecha: "2020-01-01", v: 1 }, { fecha: "2020-01-02", v: 2 }, { fecha: "2020-01-03", v: 3 }],
    },
  },
  updateNodeConfig: vi.fn(),
}));

vi.mock("@/stores/dagStore", () => {
  const state = { updateNodeConfig, getUpstreamNodeIds: () => ["up"], nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

import ChartNodeBody from "./ChartNode";

const node = (config: Record<string, unknown>) => ({ id: "c1", type: "chart", config } as unknown as DAGNode);

beforeEach(() => {
  updateNodeConfig.mockClear();
  window.localStorage.clear();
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
    fromSandbox(iframe, { tipo: "dibujada", id, marco: {}, avisos: [] });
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

  it("runs with Ctrl+Enter and ⌘+Enter, and the button is disabled with a blank draft", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
    const editor = openCodeTab();
    updateNodeConfig.mockClear();
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(updateNodeConfig).toHaveBeenCalledTimes(2);
    for (const patch of patches()) expect(patch).toMatchObject({ customEnabled: true });

    fireEvent.change(editor, { target: { value: "   " } });
    const run = screen.getByRole("button", { name: t("charts.code.run") }) as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    updateNodeConfig.mockClear();
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    expect(updateNodeConfig).not.toHaveBeenCalled();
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
    expect(screen.getByText(t("charts.code.modeNotice"))).toBeTruthy();
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Línea" }));
    expect(patches()[0]).toMatchObject({ chartCatalogId: "line-chart", customEnabled: false });
    expect(patches()[0]).not.toHaveProperty("customCode");
  });

  it("«Usar la gráfica del catálogo» sends only customEnabled: false, from the code tab and from the notices", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customEnabled: true, customCode: "x()" })} />);
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.useCatalog") }));
    expect(updateNodeConfig).toHaveBeenLastCalledWith("c1", { customEnabled: false });
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.data") }));
    expect(screen.getByText(t("charts.code.modeNotice"))).toBeTruthy();
    openCodeTab();
    updateNodeConfig.mockClear();
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.useCatalog") }));
    expect(updateNodeConfig).toHaveBeenCalledWith("c1", { customEnabled: false });
    expect(screen.getByRole("button", { name: t("charts.code.backOptions") })).toBeTruthy();
  });

  it("shows the status of the draft", () => {
    const { rerender } = render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customEnabled: true, customCode: "x()" })} />);
    const editor = openCodeTab();
    expect(screen.getByText(t("charts.code.statusActive"))).toBeTruthy();
    fireEvent.change(editor, { target: { value: "y()" } });
    expect(screen.getByText(t("charts.code.statusDirty"))).toBeTruthy();
    rerender(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v", customEnabled: false, customCode: "x()" })} />);
    expect(screen.getByText(t("charts.code.statusInactive"))).toBeTruthy();
  });

  it("the starter code is a catalog-form recipe naming the step's columns, JSON-escaped", () => {
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: 'a"b', type: "VARCHAR" }, { name: "v", type: "DOUBLE" }];
    try {
      render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar" })} />);
      const editor = openCodeTab();
      const code = editor.value;
      expect(code.startsWith(`// ${t("charts.code.starterLine1")}\n// ${t("charts.code.starterLine2")}\n// ${t("charts.code.starterLine3")}\nfunction (datos, width, height) {`)).toBe(true);
      expect(code).toContain('x: "a\\"b"');
      expect(code).toContain('y: "v"');
      expect(code).toContain("style: ESTILO");
      expect(code).toContain("fill: T.rojo");
      expect(code).toContain("stroke: T.gris.regla");
    } finally {
      upstream.result.columns = original;
    }
  });

  it("the code never runs in the page, in the editor or in presentation mode", async () => {
    const code = "globalThis.__vtRan = true; return Plot.plot({ marks: [] })";
    const g = globalThis as { __vtRan?: unknown };
    delete g.__vtRan;
    const editor = render(<ChartNodeBody node={node({ customEnabled: true, customCode: code })} />);
    const frame = sandboxFrame(editor.container);
    const id = handshake(frame);
    const draw = (posted.get(frame.contentWindow as Window) ?? []).find((message) => message.id === id);
    expect(draw).toMatchObject({ codigo: code, leyenda: "auto", totalFilas: 3 });
    editor.unmount();
    const presentation = render(<ChartNodeBody presentationMode node={node({ customEnabled: true, customCode: code })} />);
    sandboxFrame(presentation.container);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(g.__vtRan).toBeUndefined();
    expect(presentation.container.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts");
  });

  it("shows the title, subtitle and caption from the code when the config has none", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: { titulo: "<b>Título</b>", subtitulo: "Sub", pie: "Fuente: X" }, avisos: [] });
    expect(screen.getByText("<b>Título</b>")).toBeTruthy();
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByText("Sub")).toBeTruthy();
    expect(screen.getByText("Fuente: X")).toBeTruthy();
    expect(iframe.getAttribute("aria-describedby")).toBe(screen.getByText("Fuente: X").id);
  });

  it("the config's title and caption win over the code's", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()", title: "Mío", caption: "Pie mío" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: { titulo: "Del código", pie: "Pie del código" }, avisos: [] });
    expect(screen.getByText("Mío")).toBeTruthy();
    expect(screen.getByText("Pie mío")).toBeTruthy();
    expect(screen.queryByText("Del código")).toBeNull();
    expect(screen.queryByText("Pie del código")).toBeNull();
  });

  it("in presentation mode the body shows a title only when it comes from the code", () => {
    const withConfig = render(<ChartNodeBody presentationMode node={node({ customEnabled: true, customCode: "x()", title: "Mío" })} />);
    let iframe = sandboxFrame(withConfig.container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: { titulo: "Del código" }, avisos: [] });
    expect(screen.queryByText("Mío")).toBeNull();
    expect(screen.queryByText("Del código")).toBeNull();
    withConfig.unmount();

    const fromCode = render(<ChartNodeBody presentationMode node={node({ customEnabled: true, customCode: "x()" })} />);
    iframe = sandboxFrame(fromCode.container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: { titulo: "Del código" }, avisos: [] });
    expect(screen.getByText("Del código")).toBeTruthy();
  });

  it("passes the code's warnings through the Spanish notice", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: {}, avisos: ["Some warning from Plot"] });
    expect(screen.getByRole("status").textContent).toContain(t("charts.warnings.title"));
  });

  it.each([
    [{ clase: "sintaxis", mensaje: "Unexpected token" }, t("charts.errors.codeSyntax")],
    [{ clase: "sin-elemento", mensaje: "The code returned no element" }, t("charts.errors.customBadReturn")],
    [{ clase: "ayudante-retirado", mensaje: "retired helper: waffleY", nombre: "waffleY" }, t("charts.errors.codeRetiredHelper", { name: "waffleY" })],
    [{ clase: "entorno", mensaje: "Plot or d3 is not available" }, t("charts.errors.codeEnvironment")],
  ])("shows the Spanish text of a sandbox error (%o)", (error, text) => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), ...error });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(text);
    expect(alert.querySelector("pre")?.textContent).toBe(error.mensaje);
  });

  it("shows a runtime error with its line", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "ejecucion", mensaje: "x is not defined", linea: 4 });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(t("charts.errors.codeLine", { line: 4 }));
    expect(alert.querySelector("pre")?.textContent).toContain("x is not defined");
  });

  it("shows the data error when the rows cannot be sent", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    vi.spyOn(iframe.contentWindow as Window, "postMessage").mockImplementation((message: unknown) => {
      if ((message as { tipo?: string }).tipo === "dibujar") throw new DOMException("could not be cloned", "DataCloneError");
    });
    fireEvent.load(iframe);
    fromSandbox(iframe, { tipo: "lista" });
    expect(screen.getByRole("alert").textContent).toContain(t("charts.errors.codeData"));
  });

  it("a draw that times out shows its text and «Intentar de nuevo» brings the sandbox back", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "while (true) {}" })} />);
      handshake(sandboxFrame(container));
      act(() => vi.advanceTimersByTime(8000));
      expect(screen.getByRole("alert").textContent).toContain(t("charts.errors.codeTimeout"));
      expect(container.querySelector("iframe")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
      expect(container.querySelector("iframe")).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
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
      const fresh = sandboxFrame(container);
      expect(fresh).not.toBe(first);
      const id = handshake(fresh);
      const draws = (posted.get(fresh.contentWindow as Window) ?? []).filter((message) => message.tipo === "dibujar");
      expect(draws).toHaveLength(1);
      expect(draws[0]).toMatchObject({ codigo: "x()" });
      fromSandbox(fresh, { tipo: "dibujada", id, marco: {}, avisos: [] });
      expect(screen.queryByText(t("charts.errors.codeEnvironment"))).toBeNull();
      expect(screen.queryByRole("button", { name: t("charts.code.retry") })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("an environment error reported by the sandbox also offers «Intentar de nuevo», which draws again", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "error", id: handshake(iframe), clase: "entorno", mensaje: "Plot or d3 is not available" });
    const draws = () => (posted.get(iframe.contentWindow as Window) ?? []).filter((message) => message.tipo === "dibujar");
    expect(draws()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
    expect(draws()).toHaveLength(2);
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
