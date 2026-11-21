import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { t } from "@/i18n";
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

import ChartNodeBody from "./ChartNode";

const node = (config: Record<string, unknown>) => ({ id: "c1", type: "chart", config } as unknown as DAGNode);

beforeEach(() => {
  updateNodeConfig.mockClear();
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

  const starterFor = (x: string, y: string, reducer: string) => [
    `// ${t("charts.code.starterLine1")}`,
    `// ${t("charts.code.starterLine2")}`,
    `// ${t("charts.code.starterLine3")}`,
    "function (datos, width, height) {",
    "  return Plot.plot({",
    "    style: ESTILO,",
    "    width,",
    "    height,",
    "    marginTop: 10, marginRight: 12, marginBottom: 46, marginLeft: 58,",
    "    y: { grid: true },",
    "    marks: [",
    "      Plot.ruleY([0], { stroke: T.gris.regla }),",
    `      Plot.barY(datos, Plot.groupX({ y: ${reducer} }, { x: ${x}, y: ${y}, fill: T.rojo })),`,
    "    ],",
    "  })",
    "}",
  ].join("\n");

  it("the starter code is a catalog-form recipe with room for the axes, naming the step's columns, JSON-escaped", () => {
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: 'a"b', type: "VARCHAR" }, { name: "v", type: "DOUBLE" }];
    try {
      render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar" })} />);
      const editor = openCodeTab();
      expect(editor.value).toBe(starterFor('"a\\"b"', '"v"', '"sum"'));
    } finally {
      upstream.result.columns = original;
    }
  });

  it("the starter code uses the chosen columns and the mean for a rate", () => {
    const original = upstream.result.columns;
    upstream.result.columns = [{ name: "region", type: "VARCHAR" }, { name: "rate", type: "DOUBLE" }];
    try {
      render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "region", yColumn: "rate" })} />);
      expect(openCodeTab().value).toBe(starterFor('"region"', '"rate"', '"mean"'));
    } finally {
      upstream.result.columns = original;
    }
  });

  it("the code editor does not wrap long lines and keeps its label, help and status", () => {
    render(<ChartNodeBody node={node({ chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "fecha", yColumn: "v" })} />);
    const editor = openCodeTab();
    expect(editor.getAttribute("wrap")).toBe("off");
    expect(editor.className).toContain("whitespace-pre");
    expect(editor.className).toContain("overflow-x-auto");
    expect(editor.className).not.toMatch(/(^|\s)overflow-hidden(\s|$)/);
    const describedBy = (editor.getAttribute("aria-describedby") ?? "").split(" ");
    expect(document.getElementById(describedBy[0])?.textContent).toBe(t("charts.code.help"));
    expect(document.getElementById(describedBy[1])?.textContent).toBe(t("charts.code.statusInactive"));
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
    [{ clase: "sin-elemento", mensaje: "The code returned no element" }, t("charts.errors.customBadReturn"), false],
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
      fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco: {}, avisos: [] });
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
      fromSandbox(fresh, { tipo: "dibujada", id, marco: {}, avisos: [] });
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

// ── Stage 2: one frame for every chart ───────────────────────────────────────

type TestColumn = { name: string; type: string };

/** Runs `fn` with another result in the previous step, then puts the default one back. */
async function withUpstream(columns: TestColumn[], rows: Record<string, unknown>[], fn: () => void | Promise<void>, totalRows?: number) {
  const original = { ...upstream.result };
  upstream.result.columns = columns as typeof original.columns;
  upstream.result.rows = rows as typeof original.rows;
  upstream.result.totalRows = totalRows;
  try {
    await fn();
  } finally {
    Object.assign(upstream.result, original);
  }
}

const point = (lon: number, lat: number) => JSON.stringify({ type: "Point", coordinates: [lon, lat] });
const square = (lon: number, lat: number) => JSON.stringify({ type: "Polygon", coordinates: [[[lon, lat], [lon + 1, lat], [lon + 1, lat + 1], [lon, lat + 1], [lon, lat]]] });
const catColumns = [{ name: "fecha", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }, { name: "g", type: "VARCHAR" }];
const catRows = [
  { fecha: "a", v: 1, g: "x" }, { fecha: "a", v: 2, g: "y" },
  { fecha: "b", v: 3, g: "x" }, { fecha: "b", v: 4, g: "y" },
  { fecha: "c", v: 5, g: "x" },
];
const geoColumns = [{ name: "lugar", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }, { name: "g", type: "VARCHAR" }, { name: "geometry", type: "VARCHAR" }];
const pointRows = [
  { lugar: "A", v: 10, g: "x", geometry: point(-99, 19) },
  { lugar: "B", v: 40, g: "y", geometry: point(-100, 20) },
  { lugar: "C", v: 70, g: "x", geometry: point(-101, 21) },
];
const polygonRows = [
  { lugar: "A", v: 10, g: "x", geometry: square(-99, 19) },
  { lugar: "B", v: 40, g: "y", geometry: square(-101, 21) },
];

type LegendScenario = { name: string; columns: TestColumn[]; rows: Record<string, unknown>[]; config: Record<string, unknown> };
const LEGEND_SCENARIOS: LegendScenario[] = [
  { name: "stacked-bar", columns: catColumns, rows: catRows, config: { chartType: "bar", chartCatalogId: "stacked-bar", xColumn: "fecha", yColumn: "v", colorColumn: "g" } },
  { name: "scatter-color", columns: catColumns, rows: catRows, config: { chartType: "scatter", chartCatalogId: "color-scatterplot", xColumn: "v", yColumn: "v", colorColumn: "g" } },
  { name: "heatmap", columns: catColumns, rows: catRows, config: { chartType: "heatmap", chartCatalogId: "heatmap", xColumn: "fecha", yColumn: "g", colorColumn: "v" } },
  { name: "treemap", columns: catColumns, rows: catRows, config: { chartType: "treemap", chartCatalogId: "treemap", xColumn: "fecha", yColumn: "v", colorColumn: "fecha" } },
  { name: "line", columns: catColumns, rows: catRows, config: { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" } },
  { name: "spike-map", columns: geoColumns, rows: pointRows, config: { chartType: "spike", chartCatalogId: "spike-map", xColumn: "lugar", lengthColumn: "v" } },
  { name: "spike-map-color", columns: geoColumns, rows: pointRows, config: { chartType: "spike", chartCatalogId: "spike-map", xColumn: "lugar", lengthColumn: "v", colorColumn: "g" } },
  { name: "choropleth", columns: geoColumns, rows: polygonRows, config: { chartType: "choropleth", chartCatalogId: "world-choropleth", xColumn: "lugar", yColumn: "v" } },
  { name: "grid-cartogram", columns: [{ name: "gx", type: "DOUBLE" }, { name: "gy", type: "DOUBLE" }, { name: "v", type: "DOUBLE" }], rows: [{ gx: 1, gy: 1, v: 3 }, { gx: 2, gy: 1, v: 5 }, { gx: 1, gy: 2, v: 8 }], config: { chartType: "grid", chartCatalogId: "grid-cartogram", xColumn: "gx", yColumn: "gy", colorColumn: "v" } },
];
const scenario = (name: string) => LEGEND_SCENARIOS.find((s) => s.name === name) as LegendScenario;

/** Draws a catalog chart and returns the markup of its surface. */
async function drawnMarkup(config: Record<string, unknown>) {
  render(<ChartNodeBody node={node(config)} />);
  await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
  const markup = screen.getByRole("img").innerHTML;
  cleanup();
  return markup;
}

describe("ChartNode «Opciones»", () => {
  const lineConfig = { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" };
  const openOptions = () => fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));

  it("shows the four fields with visible labels, in order", () => {
    render(<ChartNodeBody node={node(lineConfig)} />);
    openOptions();
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toContain(t("charts.options.heading"));
    const labels = Array.from(panel.querySelectorAll("label")).map((label) => label.textContent);
    expect(labels).toEqual([t("charts.options.title"), t("charts.options.subtitle"), t("charts.options.legend"), t("charts.options.caption")]);
    expect((screen.getByLabelText(t("charts.options.title")) as HTMLInputElement).type).toBe("text");
    expect((screen.getByLabelText(t("charts.options.subtitle")) as HTMLInputElement).type).toBe("text");
    const legend = screen.getByLabelText(t("charts.options.legend")) as HTMLSelectElement;
    expect(legend.tagName).toBe("SELECT");
    expect(legend.value).toBe("auto");
    expect(Array.from(legend.options).map((option) => option.textContent)).toEqual([t("charts.options.legendAuto"), t("charts.options.legendHidden")]);
    const caption = screen.getByLabelText(t("charts.options.caption")) as HTMLTextAreaElement;
    expect(caption.tagName).toBe("TEXTAREA");
    expect(caption.rows).toBe(3);
    const helpId = caption.getAttribute("aria-describedby") as string;
    expect(document.getElementById(helpId)?.textContent).toBe(t("charts.options.captionHelp"));
    expect(screen.getByRole("button", { name: t("charts.options.backData") })).toBeTruthy();
    expect(screen.queryByText(t("charts.options.fromCodeHint"))).toBeNull();
  });

  it("each field sends only its own value and never the code or a column", () => {
    const { rerender } = render(<ChartNodeBody node={node(lineConfig)} />);
    openOptions();
    updateNodeConfig.mockClear();
    fireEvent.change(screen.getByLabelText(t("charts.options.subtitle")), { target: { value: "Sub" } });
    expect(updateNodeConfig).toHaveBeenLastCalledWith("c1", { subtitle: "Sub" });
    fireEvent.change(screen.getByLabelText(t("charts.options.legend")), { target: { value: "hidden" } });
    expect(updateNodeConfig).toHaveBeenLastCalledWith("c1", { legend: "hidden" });
    fireEvent.change(screen.getByLabelText(t("charts.options.caption")), { target: { value: "Fuente: INEGI" } });
    expect(updateNodeConfig).toHaveBeenLastCalledWith("c1", { caption: "Fuente: INEGI" });
    fireEvent.change(screen.getByLabelText(t("charts.options.title")), { target: { value: "Título" } });
    expect(updateNodeConfig).toHaveBeenLastCalledWith("c1", { title: "Título" });

    rerender(<ChartNodeBody node={node({ ...lineConfig, title: "Título", subtitle: "Sub", legend: "hidden", caption: "Fuente" })} />);
    expect((screen.getByLabelText(t("charts.options.subtitle")) as HTMLInputElement).value).toBe("Sub");
    expect((screen.getByLabelText(t("charts.options.legend")) as HTMLSelectElement).value).toBe("hidden");
    fireEvent.change(screen.getByLabelText(t("charts.options.subtitle")), { target: { value: "  " } });
    expect(patches().at(-1)).toEqual({ subtitle: undefined });
    expect(patches().at(-1)).toHaveProperty("subtitle", undefined);
    fireEvent.change(screen.getByLabelText(t("charts.options.legend")), { target: { value: "auto" } });
    expect(patches().at(-1)).toHaveProperty("legend", undefined);
    fireEvent.change(screen.getByLabelText(t("charts.options.caption")), { target: { value: "" } });
    expect(patches().at(-1)).toHaveProperty("caption", undefined);

    expect(patches().length).toBeGreaterThanOrEqual(7);
    for (const patch of patches()) {
      expect(patch).not.toHaveProperty("customCode");
      expect(patch).not.toHaveProperty("customEnabled");
      for (const key of Object.keys(patch)) expect(key.endsWith("Column")).toBe(false);
    }
  });

  it("in a code chart with an incompatible config the fields still send only their value", () => {
    render(<ChartNodeBody node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "no-existe", yColumn: "v", customEnabled: true, customCode: "x()" })} />);
    openOptions();
    updateNodeConfig.mockClear();
    fireEvent.change(screen.getByLabelText(t("charts.options.title")), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText(t("charts.options.caption")), { target: { value: "D" } });
    expect(patches()).toEqual([{ title: "T" }, { caption: "D" }]);
  });
});

describe("ChartNode frame", () => {
  const config = { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v", title: "Mi título", subtitle: "Mi subtítulo", caption: "Mi descripción" };

  it("the editor shows title, subtitle and description around the chart", async () => {
    render(<ChartNodeBody node={node(config)} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    const figure = screen.getByRole("figure");
    const text = figure.textContent ?? "";
    expect(text.indexOf("Mi título")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Mi subtítulo")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Mi título")).toBeLessThan(text.indexOf("Mi subtítulo"));
    const labelledBy = figure.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy as string)?.textContent).toBe("Mi título");
    expect(figure.contains(screen.getByRole("img"))).toBe(true);
    expect(screen.getByText("Mi descripción").tagName).toBe("FIGCAPTION");
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Mi título");
  });

  it("presentation mode leaves the config's title to the step header and draws subtitle and description", async () => {
    render(<ChartNodeBody presentationMode node={node(config)} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    expect(screen.queryByText("Mi título")).toBeNull();
    expect(screen.getByText("Mi subtítulo")).toBeTruthy();
    expect(screen.getByText("Mi descripción").tagName).toBe("FIGCAPTION");
  });

  it.each([false, true])("the chart surface is described by the description only when there is one (presentation: %s)", async (presentationMode) => {
    const view = render(<ChartNodeBody presentationMode={presentationMode} node={node(config)} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    const describedBy = screen.getByRole("img").getAttribute("aria-describedby") as string;
    expect(document.getElementById(describedBy)?.textContent).toBe("Mi descripción");
    view.unmount();
    render(<ChartNodeBody presentationMode={presentationMode} node={node({ ...config, caption: undefined })} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    expect(screen.getByRole("img").hasAttribute("aria-describedby")).toBe(false);
  });

  it.each([false, true])("notes when the chart draws only part of the rows (presentation: %s)", async (presentationMode) => {
    const note = t("charts.frame.rowLimit", { shown: 3, total: 1200 });
    await withUpstream(upstream.result.columns, upstream.result.rows, async () => {
      const view = render(<ChartNodeBody presentationMode={presentationMode} node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
      expect(screen.getByText(note)).toBeTruthy();
      expect(note).toContain("3");
      expect(note).toContain("1,200");
      view.unmount();
      const code = render(<ChartNodeBody presentationMode={presentationMode} node={node({ customEnabled: true, customCode: "x()" })} />);
      expect(screen.getByText(note)).toBeTruthy();
      code.unmount();
    }, 1200);
    for (const totalRows of [3, undefined]) {
      await withUpstream(upstream.result.columns, upstream.result.rows, async () => {
        const view = render(<ChartNodeBody presentationMode={presentationMode} node={node({ chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "v" })} />);
        expect(view.container.textContent).not.toContain(t("charts.frame.rowLimit", { shown: 3, total: 3 }).slice(0, 20));
        view.unmount();
      }, totalRows);
    }
  });
});

describe("ChartNode legend option", () => {
  // jsdom has no canvas: Plot's colour ramp and the label measuring need a 2D context and toDataURL.
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
      fillStyle: "",
      font: "",
      fillRect() {},
      measureText: (text: string) => ({ width: String(text).length * 6 }),
    })) as unknown as HTMLCanvasElement["getContext"]);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
  });

  it.each(LEGEND_SCENARIOS.map((s) => [s.name]))("«Automática» draws %s exactly as the same chart without the option", async (name) => {
    const { columns, rows, config } = scenario(name);
    await withUpstream(columns, rows, async () => {
      const without = await drawnMarkup(config);
      expect(await drawnMarkup({ ...config, legend: "auto" })).toBe(without);
      expect(await drawnMarkup({ ...config, legend: "otro valor" })).toBe(without);
    });
  });

  it("a chart with a colour column draws swatches by default and none when hidden", async () => {
    for (const name of ["stacked-bar", "scatter-color", "treemap", "spike-map-color"]) {
      const { columns, rows, config } = scenario(name);
      await withUpstream(columns, rows, async () => {
        expect(await drawnMarkup(config)).toContain("-swatch");
        const hidden = await drawnMarkup({ ...config, legend: "hidden" });
        expect(hidden).not.toContain("-swatch");
        expect(hidden).toContain("<svg");
      });
    }
  });

  it("the heatmap, the map of colours and the cartogram draw no colour ramp when hidden", async () => {
    for (const name of ["heatmap", "choropleth", "grid-cartogram"]) {
      const { columns, rows, config } = scenario(name);
      await withUpstream(columns, rows, async () => {
        expect(await drawnMarkup(config)).toContain("-ramp");
        const hidden = await drawnMarkup({ ...config, legend: "hidden" });
        expect(hidden).not.toContain("-ramp");
        expect(hidden).not.toContain("<figure");
        expect(hidden).toContain("<svg");
      });
    }
  });

  it("the spike map draws no size key when hidden", async () => {
    const { columns, rows, config } = scenario("spike-map");
    await withUpstream(columns, rows, async () => {
      const shown = await drawnMarkup(config);
      expect(shown.split('aria-label="text"').length - 1).toBeGreaterThan(0);
      const hidden = await drawnMarkup({ ...config, legend: "hidden" });
      expect(hidden.split('aria-label="text"').length - 1).toBe(0);
      expect(hidden).toContain('aria-label="vector"');
    });
  });

  it("the chart is drawn again when the option changes", async () => {
    const { columns, rows, config } = scenario("stacked-bar");
    await withUpstream(columns, rows, async () => {
      const { rerender } = render(<ChartNodeBody node={node(config)} />);
      await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("-swatch"));
      rerender(<ChartNodeBody node={node({ ...config, legend: "hidden" })} />);
      await waitFor(() => expect(screen.getByRole("img").innerHTML).not.toContain("-swatch"));
      expect(screen.getByRole("img").innerHTML).toContain("<svg");
    });
  });
});

describe("ChartNode code chart frame", () => {
  const drawn = (container: HTMLElement, marco: Record<string, unknown>) => {
    const iframe = sandboxFrame(container);
    fromSandbox(iframe, { tipo: "dibujada", id: handshake(iframe), marco, avisos: [] });
    return iframe;
  };

  it("sends the legend option to the sandbox", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()", legend: "hidden" })} />);
    const iframe = sandboxFrame(container);
    handshake(iframe);
    const draws = (posted.get(iframe.contentWindow as Window) ?? []).filter((message) => message.tipo === "dibujar");
    expect(draws[draws.length - 1]).toMatchObject({ leyenda: "oculta" });
  });

  it("the filled fields win over the code's texts, the subtitle included", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()", title: "Mío", subtitle: "Sub mío", caption: "Pie mío" })} />);
    drawn(container, { titulo: "Del código", subtitulo: "Sub del código", pie: "Pie del código" });
    expect(screen.getByText("Mío")).toBeTruthy();
    expect(screen.getByText("Sub mío")).toBeTruthy();
    expect(screen.getByText("Pie mío")).toBeTruthy();
    for (const text of ["Del código", "Sub del código", "Pie del código"]) expect(screen.queryByText(text)).toBeNull();
  });

  it("the code's texts fill the empty fields, name the chart and show as placeholders", () => {
    const { container } = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    const iframe = drawn(container, { titulo: "Del código", subtitulo: "Sub del código", pie: "Pie del código" });
    expect(screen.getByText("Del código")).toBeTruthy();
    expect(screen.getByText("Sub del código")).toBeTruthy();
    expect(screen.getByText("Pie del código").tagName).toBe("FIGCAPTION");
    expect(iframe.getAttribute("title")).toContain("Del código");
    fireEvent.click(screen.getByRole("tab", { name: t("charts.tabs.options") }));
    expect(screen.getByText(t("charts.options.fromCodeHint"))).toBeTruthy();
    expect(screen.getByLabelText(t("charts.options.title")).getAttribute("placeholder")).toBe("Del código");
    expect(screen.getByLabelText(t("charts.options.subtitle")).getAttribute("placeholder")).toBe("Sub del código");
    expect(screen.getByLabelText(t("charts.options.caption")).getAttribute("placeholder")).toBe("Pie del código");
  });

  it("the iframe is described by the description only when there is one", () => {
    const withCaption = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()", caption: "Pie mío" })} />);
    let iframe = drawn(withCaption.container, {});
    expect(document.getElementById(iframe.getAttribute("aria-describedby") as string)?.textContent).toBe("Pie mío");
    withCaption.unmount();
    const without = render(<ChartNodeBody node={node({ customEnabled: true, customCode: "x()" })} />);
    iframe = drawn(without.container, { titulo: "Del código" });
    expect(iframe.hasAttribute("aria-describedby")).toBe(false);
  });
});
