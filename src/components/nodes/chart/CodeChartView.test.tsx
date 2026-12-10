import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import type { CodeChartState } from "./sandbox/CodeChartSurface";

type SurfaceProps = { className?: string; title: string; runToken: number; code: string; onState: (state: CodeChartState) => void };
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

import CodeChartView, { describeCodeChartError, isDrawingVisible } from "./CodeChartView";

beforeEach(() => {
  surface.props = null;
});

function renderView(extra: Partial<React.ComponentProps<typeof CodeChartView>> = {}) {
  const onRerun = vi.fn();
  const onState = vi.fn();
  const view = render(
    <CodeChartView
      nodeId="c1"
      code="x()"
      rows={[]}
      columns={[]}
      totalRows={0}
      title="Gráfica"
      surfaceClassName="block w-full"
      variant="editor"
      runToken={0}
      onRerun={onRerun}
      onState={onState}
      {...extra}
    />
  );
  const emit = (state: CodeChartState) => act(() => surface.props!.onState(state));
  return { ...view, onRerun, onState, emit };
}

const visible = () => !screen.getByTestId("surface").className.split(" ").includes("invisible");
const syntax = (hasDrawing: boolean): CodeChartState => ({ phase: "error", error: { kind: "syntax", message: "Unexpected token", line: 3 }, hasDrawing });

describe("CodeChartView visibility", () => {
  it("shows «Dibujando la gráfica…» only while nothing is on screen", () => {
    const { emit } = renderView();
    expect(visible()).toBe(false);
    expect(screen.getByText(t("charts.chart.drawing")).closest('[aria-busy="true"]')).not.toBeNull();
    emit({ phase: "drawn", warnings: [] });
    expect(visible()).toBe(true);
    expect(screen.queryByText(t("charts.chart.drawing"))).toBeNull();
    // The next draw keeps the previous chart on screen: no flicker, no busy text.
    emit({ phase: "loading", hasDrawing: true });
    expect(visible()).toBe(true);
    expect(screen.queryByText(t("charts.chart.drawing"))).toBeNull();
    emit({ phase: "loading", hasDrawing: false });
    expect(visible()).toBe(false);
    expect(screen.getByText(t("charts.chart.drawing"))).toBeTruthy();
  });

  it("without keepDrawingOnSyntaxError a syntax error hides the chart and shows the block", () => {
    const { emit } = renderView();
    emit(syntax(true));
    expect(visible()).toBe(false);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(t("charts.errors.codeSyntax"));
    expect(alert.textContent).toContain("Unexpected token");
    expect(alert.textContent).toContain(t("charts.errors.codeLine", { line: 3 }));
  });

  it("with keepDrawingOnSyntaxError a syntax error keeps the drawing and shows no block", () => {
    const { emit, onState } = renderView({ keepDrawingOnSyntaxError: true });
    emit(syntax(true));
    expect(visible()).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onState).toHaveBeenLastCalledWith(syntax(true));
  });

  it("with keepDrawingOnSyntaxError and nothing on screen a syntax error shows the block", () => {
    const { emit } = renderView({ keepDrawingOnSyntaxError: true });
    emit(syntax(false));
    expect(visible()).toBe(false);
    expect(screen.getByRole("alert").textContent).toContain(t("charts.errors.codeSyntax"));
  });

  it("a runtime error always shows its block, even with keepDrawingOnSyntaxError", () => {
    const { emit } = renderView({ keepDrawingOnSyntaxError: true });
    emit({ phase: "error", error: { kind: "runtime", message: "noExiste is not defined", line: 2 }, hasDrawing: false });
    expect(visible()).toBe(false);
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("p")?.textContent).toBe(t("charts.errors.codeRuntime"));
    expect(alert.textContent).toContain("noExiste is not defined");
    expect(screen.queryByRole("button", { name: t("charts.code.retry") })).toBeNull();
  });

  it("isDrawingVisible follows the rules", () => {
    expect(isDrawingVisible({ phase: "drawn", warnings: [] })).toBe(true);
    expect(isDrawingVisible({ phase: "loading", hasDrawing: true })).toBe(true);
    expect(isDrawingVisible({ phase: "loading", hasDrawing: false })).toBe(false);
    expect(isDrawingVisible(syntax(true))).toBe(false);
    expect(isDrawingVisible(syntax(true), true)).toBe(true);
    expect(isDrawingVisible({ phase: "error", error: { kind: "runtime", message: "" }, hasDrawing: true }, true)).toBe(false);
    expect(isDrawingVisible({ phase: "paused" })).toBe(false);
    expect(isDrawingVisible({ phase: "restarting" })).toBe(false);
  });
});

describe("CodeChartView error blocks and buttons", () => {
  it.each(["timeout", "environment"] as const)("«Intentar de nuevo» after %s calls the parent", (kind) => {
    const { emit, onRerun } = renderView();
    emit({ phase: "error", error: { kind, message: "internal" }, hasDrawing: false });
    expect(screen.getByRole("alert").textContent).not.toContain("internal");
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
    expect(onRerun).toHaveBeenCalledTimes(1);
  });

  it("«Dibujar la gráfica» of a paused chart calls the parent", () => {
    const { emit, onRerun } = renderView();
    emit({ phase: "paused" });
    expect(screen.getByText(t("charts.code.paused"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.drawAgain") }));
    expect(onRerun).toHaveBeenCalledTimes(1);
  });

  it("restarting shows a busy text", () => {
    const { emit } = renderView();
    emit({ phase: "restarting" });
    expect(screen.getByText(t("charts.code.restarting")).closest('[aria-busy="true"]')).not.toBeNull();
  });

  it("presentation shows only the title of an error, never the engine's message", () => {
    const { emit, container } = renderView({ variant: "presentation" });
    emit({ phase: "error", error: { kind: "runtime", message: "noExiste is not defined", line: 2 }, hasDrawing: false });
    expect(screen.getByText(t("charts.states.presentationUnavailable"))).toBeTruthy();
    expect(screen.getByText(t("charts.errors.codeRuntime"))).toBeTruthy();
    expect(container.textContent).not.toContain("noExiste");
    expect(container.textContent).not.toContain(t("charts.errors.codeLine", { line: 2 }));
  });

  it("presentation offers «Intentar de nuevo» after a timeout", () => {
    const { emit, onRerun } = renderView({ variant: "presentation" });
    emit({ phase: "error", error: { kind: "timeout", message: "" }, hasDrawing: false });
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.retry") }));
    expect(onRerun).toHaveBeenCalledTimes(1);
  });

  it("describes each error kind in Spanish", () => {
    expect(describeCodeChartError({ kind: "no-element", message: "x" })).toEqual({ title: t("charts.errors.customBadReturn") });
    expect(describeCodeChartError({ kind: "retired-helper", message: "x", name: "waffleY" }).title).toBe(t("charts.errors.codeRetiredHelper", { name: "waffleY" }));
    expect(describeCodeChartError({ kind: "data", message: "x" })).toEqual({ title: t("charts.errors.codeData") });
    expect(describeCodeChartError({ kind: "syntax", message: "m", line: 4 })).toEqual({ title: t("charts.errors.codeSyntax"), message: "m", line: 4 });
  });

  it("passes the code, the name and the run token to the surface", () => {
    renderView({ code: "y()", title: "Nombre", runToken: 3 });
    expect(surface.props).toMatchObject({ code: "y()", title: "Nombre", runToken: 3 });
  });
});

describe("CodeChartView: a syntax error without a line says near which line (problem 6)", () => {
  const MISSING_PAREN = "const a = 1\nconst b = Math.max(1, 2\nreturn Plot.plot({ marks: [] })";
  const settle = async () => {
    for (let i = 0; i < 30; i += 1) await act(async () => { await Promise.resolve(); });
  };
  const near = (line: number) => t("charts.errors.codeNearLine", { line });

  it("in the editor, under the engine's message", async () => {
    const { emit } = renderView({ code: MISSING_PAREN });
    emit({ phase: "error", error: { kind: "syntax", message: "missing ) after argument list" }, hasDrawing: false });
    await settle();
    expect(await screen.findByText(near(2))).toBeTruthy();
  });

  it("not when the frame gave the line, nor in presentation", async () => {
    const first = renderView({ code: MISSING_PAREN });
    first.emit({ phase: "error", error: { kind: "syntax", message: "x", line: 2 }, hasDrawing: false });
    await settle();
    expect(screen.queryByText(near(2))).toBeNull();
    first.unmount();
    const second = renderView({ code: MISSING_PAREN, variant: "presentation" });
    second.emit({ phase: "error", error: { kind: "syntax", message: "x" }, hasDrawing: false });
    await settle();
    expect(screen.queryByText(near(2))).toBeNull();
  });
});
