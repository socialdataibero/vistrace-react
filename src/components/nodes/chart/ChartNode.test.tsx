import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { t } from "@/i18n";
import type { DAGNode } from "@/engine/types";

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

beforeEach(() => updateNodeConfig.mockClear());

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

  it("custom code with an incomplete builder config renders instead of staying busy", async () => {
    render(<ChartNodeBody node={node({ customEnabled: true, customCode: "return Plot.plot({marks:[Plot.dot(data,{x:'v',y:'v'})]})" })} />);
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<svg"));
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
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
