import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ColumnInfo } from "@/types/nodes";
import CodeChartSurface, { CHART_RUN_MARKER_PREFIX, CODE_CHART_TIMEOUT_MS, type CodeChartState } from "./CodeChartSurface";
import { SANDBOX_CHANNEL, SANDBOX_URL, SANDBOX_VERSION } from "./sandboxProtocol";
import { SANDBOX_QUARANTINE_KEY, SANDBOX_QUARANTINE_MS, isSandboxQuarantined, resetSandboxQuarantine } from "./sandboxQuarantine";

const MARKER = `${CHART_RUN_MARKER_PREFIX}n1`;
const columns = [{ name: "c", type: "VARCHAR" }, { name: "v", type: "BIGINT" }] as ColumnInfo[];
const rows = [{ c: "a", v: "3" }, { c: "b", v: 4 }];

type SurfaceProps = Partial<React.ComponentProps<typeof CodeChartSurface>>;

function setup(overrides: SurfaceProps = {}, options: { strict?: boolean } = {}) {
  const onState = vi.fn<(state: CodeChartState) => void>();
  const props = {
    nodeId: "n1",
    code: "Plot.plot({ marks: [] })",
    rows,
    columns,
    totalRows: 40,
    title: "Gráfica de prueba",
    runToken: 0,
    onState,
    ...overrides,
  };
  const wrap = (element: React.ReactElement) => (options.strict ? <React.StrictMode>{element}</React.StrictMode> : element);
  const utils = render(wrap(<CodeChartSurface {...props} />));
  const rerender = (next: SurfaceProps) => utils.rerender(wrap(<CodeChartSurface {...props} {...next} />));
  return { ...utils, onState, rerender };
}

const iframeOf = (container: HTMLElement) => container.querySelector("iframe") as HTMLIFrameElement | null;

function spyPost(iframe: HTMLIFrameElement) {
  return vi.spyOn(iframe.contentWindow as Window, "postMessage").mockImplementation(() => undefined);
}

const sent = (spy: ReturnType<typeof spyPost>, tipo: string) =>
  spy.mock.calls.map((call) => call[0] as Record<string, unknown>).filter((message) => message.tipo === tipo);

function fromSandbox(iframe: HTMLIFrameElement, data: Record<string, unknown>, init: { source?: Window | null; origin?: string; raw?: boolean } = {}) {
  const payload = init.raw ? data : { canal: SANDBOX_CHANNEL, v: SANDBOX_VERSION, ...data };
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: payload,
        origin: init.origin ?? "null",
        source: init.source === undefined ? iframe.contentWindow : init.source,
      }),
    );
  });
}

/** Monta, hace el saludo y devuelve el id del primer dibujo. */
function handshake(iframe: HTMLIFrameElement, spy: ReturnType<typeof spyPost>) {
  fireEvent.load(iframe);
  fromSandbox(iframe, { tipo: "lista" });
  const draws = sent(spy, "dibujar");
  return draws[draws.length - 1]?.id as string;
}

const lastState = (onState: ReturnType<typeof setup>["onState"]) => onState.mock.calls[onState.mock.calls.length - 1]?.[0];

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  // The quarantine is module state shared by every surface and every test of this file.
  resetSandboxQuarantine();
});
afterEach(() => {
  cleanup();
  resetSandboxQuarantine();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CodeChartSurface", () => {
  it("renders only an iframe sandboxed with allow-scripts", () => {
    const { container } = setup({ className: "k" });
    const iframe = iframeOf(container)!;
    expect(container.children).toHaveLength(1);
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.getAttribute("src")).toBe(SANDBOX_URL);
    expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(iframe.getAttribute("title")).toBe("Gráfica de prueba");
    expect(iframe.hasAttribute("aria-describedby")).toBe(false);
    expect(iframe.className).toBe("k");
  });

  it("draws the focus ring of the frame inside its box, where a clipping parent does not hide it", () => {
    const iframe = iframeOf(setup({}).container)!;
    expect(iframe.getAttribute("style")).toContain("outline-offset: calc(var(--vt-focus-width) * -1)");
  });

  it("says hola on load and draws only after lista, with the prepared payload", () => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    fireEvent.load(iframe);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(spy.mock.calls[0][1]).toBe("*");
    expect(sent(spy, "dibujar")).toHaveLength(0);

    fromSandbox(iframe, { tipo: "lista" });
    const [draw] = sent(spy, "dibujar");
    expect(draw).toMatchObject({
      canal: SANDBOX_CHANNEL,
      v: SANDBOX_VERSION,
      codigo: "Plot.plot({ marks: [] })",
      datos: [{ c: "a", v: 3 }, { c: "b", v: 4 }],
      columnas: [{ name: "c", type: "VARCHAR" }, { name: "v", type: "BIGINT" }],
      totalFilas: 40,
    });
    expect(draw).not.toHaveProperty("leyenda");
    expect(typeof draw.id).toBe("string");
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
  });

  it("reports drawn with the warnings as plain strings, and ignores a marco", () => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const id = handshake(iframe, spyPost(iframe));
    fromSandbox(iframe, { tipo: "dibujada", id, marco: { titulo: "T" }, avisos: ["<b>w1</b>"] });
    expect(lastState(onState)).toEqual({ phase: "drawn", warnings: ["<b>w1</b>"] });
  });

  it("reports the shrink factor and the invalid measures when the frame sends them in range", () => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const id = handshake(iframe, spyPost(iframe));
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [], reduccion: 0.7, medidasInvalidas: 4 });
    expect(lastState(onState)).toEqual({ phase: "drawn", warnings: [], reduction: 0.7, invalidMeasures: 4 });
  });

  it("without them (or out of range) the drawn state is the one of before", () => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const id = handshake(iframe, spyPost(iframe));
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [], reduccion: 7, medidasInvalidas: "3" });
    expect(lastState(onState)).toEqual({ phase: "drawn", warnings: [] });
  });

  it("hasDrawing follows the element on screen: drawn, loading, syntax error, runtime error, new element", () => {
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const lastDrawId = () => sent(spy, "dibujar").at(-1)?.id as string;
    handshake(iframe, spy);
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    // A syntax error before anything was drawn: nothing on screen.
    fromSandbox(iframe, { tipo: "error", id: lastDrawId(), clase: "sintaxis", mensaje: "x" });
    expect(lastState(onState)).toMatchObject({ phase: "error", hasDrawing: false });

    rerender({ code: "uno()" });
    fromSandbox(iframe, { tipo: "dibujada", id: lastDrawId(), avisos: [] });
    expect(lastState(onState)).toEqual({ phase: "drawn", warnings: [] });

    // The next draw in the same document keeps the drawing on screen while it is computed.
    rerender({ code: "dos(" });
    expect(iframeOf(container)).toBe(iframe);
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: true });
    // A syntax error leaves the previous drawing alive.
    fromSandbox(iframe, { tipo: "error", id: lastDrawId(), clase: "sintaxis", mensaje: "Unexpected end of input" });
    expect(lastState(onState)).toEqual({
      phase: "error",
      error: { kind: "syntax", message: "Unexpected end of input" },
      hasDrawing: true,
    });

    rerender({ code: "tres()" });
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: true });
    // A runtime error empties the sandbox.
    fromSandbox(iframe, { tipo: "error", id: lastDrawId(), clase: "ejecucion", mensaje: "boom" });
    expect(lastState(onState)).toMatchObject({ phase: "error", hasDrawing: false });
    rerender({ code: "cuatro(" });
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    fromSandbox(iframe, { tipo: "error", id: lastDrawId(), clase: "sintaxis", mensaje: "x" });
    expect(lastState(onState)).toMatchObject({ phase: "error", hasDrawing: false });

    rerender({ code: "cinco()" });
    fromSandbox(iframe, { tipo: "dibujada", id: lastDrawId(), avisos: [] });
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
    // A new element (runToken) starts with nothing on screen.
    rerender({ code: "cinco()", runToken: 1 });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBe(iframe);
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    const freshSpy = spyPost(fresh);
    const freshId = handshake(fresh, freshSpy);
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    fromSandbox(fresh, { tipo: "error", id: freshId, clase: "sintaxis", mensaje: "x" });
    expect(lastState(onState)).toMatchObject({ phase: "error", hasDrawing: false });
  });

  it("during a syntax error, a resize redraw of the last code that compiled (its old id) updates hasDrawing", () => {
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const lastDrawId = () => sent(spy, "dibujar").at(-1)?.id as string;
    const good = handshake(iframe, spy);
    fromSandbox(iframe, { tipo: "dibujada", id: good, avisos: [] });
    rerender({ code: "malo(" });
    fromSandbox(iframe, { tipo: "error", id: lastDrawId(), clase: "sintaxis", mensaje: "Unexpected end of input" });
    const syntax = { kind: "syntax", message: "Unexpected end of input" };
    expect(lastState(onState)).toEqual({ phase: "error", error: syntax, hasDrawing: true });

    // The sandbox redraws the good code at the new size, with its id: it throws and the container is emptied.
    fromSandbox(iframe, { tipo: "error", id: good, clase: "ejecucion", mensaje: "estrecho" });
    expect(lastState(onState)).toEqual({ phase: "error", error: syntax, hasDrawing: false });
    // A later resize redraw that works puts the drawing back.
    fromSandbox(iframe, { tipo: "dibujada", id: good, avisos: [] });
    expect(lastState(onState)).toEqual({ phase: "error", error: syntax, hasDrawing: true });

    // Once the code compiles again, replies for the old id are stale.
    rerender({ code: "bueno()" });
    fromSandbox(iframe, { tipo: "dibujada", id: lastDrawId(), avisos: [] });
    const calls = onState.mock.calls.length;
    fromSandbox(iframe, { tipo: "error", id: good, clase: "ejecucion", mensaje: "viejo" });
    expect(onState.mock.calls).toHaveLength(calls);
  });

  it.each([
    ["no-element", "sin-elemento"],
    ["retired-helper", "ayudante-retirado"],
    ["environment", "entorno"],
  ])("an answered %s error leaves nothing on screen", (_kind, clase) => {
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const id = handshake(iframe, spy);
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] });
    rerender({ code: "otro()" });
    fromSandbox(iframe, { tipo: "error", id: sent(spy, "dibujar").at(-1)?.id, clase, mensaje: "m" });
    expect(lastState(onState)).toMatchObject({ phase: "error", hasDrawing: false });
    rerender({ code: "otro(" });
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
  });

  it("a draw timeout reports nothing on screen", () => {
    vi.useFakeTimers();
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const id = handshake(iframe, spy);
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] });
    rerender({ code: "lento()" });
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "timeout" }, hasDrawing: false });
  });

  it.each([
    ["sintaxis", "syntax"],
    ["ejecucion", "runtime"],
    ["sin-elemento", "no-element"],
    ["ayudante-retirado", "retired-helper"],
    ["entorno", "environment"],
  ])("maps the error class %s to %s", (clase, kind) => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const id = handshake(iframe, spyPost(iframe));
    fromSandbox(iframe, { tipo: "error", id, clase, mensaje: "boom", linea: 2, nombre: "waffleY" });
    expect(lastState(onState)).toEqual({ phase: "error", error: { kind, message: "boom", line: 2, name: "waffleY" }, hasDrawing: false });
  });

  it("ignores messages from another source, another origin, a wrong channel or version, or a stale id", () => {
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const firstId = handshake(iframe, spy);
    // Answered first, so the new code reuses the same document.
    fromSandbox(iframe, { tipo: "dibujada", id: firstId, avisos: [] });
    rerender({ code: "Plot.plot({ marks: [Plot.dot([1])] })" });
    expect(iframeOf(container)).toBe(iframe);
    const secondId = sent(spy, "dibujar")[1].id as string;
    expect(secondId).not.toBe(firstId);
    onState.mockClear();

    const answer = { tipo: "dibujada", id: secondId, avisos: [] };
    fromSandbox(iframe, answer, { source: window });
    fromSandbox(iframe, answer, { source: null });
    fromSandbox(iframe, answer, { origin: "http://localhost:3000" });
    fromSandbox(iframe, { canal: "otro", v: 1, ...answer }, { raw: true });
    fromSandbox(iframe, { canal: SANDBOX_CHANNEL, v: 2, ...answer }, { raw: true });
    fromSandbox(iframe, { ...answer, id: firstId });
    fromSandbox(iframe, { ...answer, id: undefined });
    expect(onState).not.toHaveBeenCalled();

    fromSandbox(iframe, answer);
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
  });

  it("a second load means the frame navigated away: no hola, no dibujar, unmounted until runToken changes", () => {
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    handshake(iframe, spy);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(sent(spy, "dibujar")).toHaveLength(1);
    fireEvent.load(iframe);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
    expect(iframeOf(container)).toBeNull();
    // The navigated document answering lista receives nothing, now or after later changes.
    fromSandbox(iframe, { tipo: "lista" });
    rerender({ code: "otro()" });
    rerender({ code: "otro()", rows: [{ c: "z", v: 9 }] });
    expect(sent(spy, "dibujar")).toHaveLength(1);
    expect(sent(spy, "hola")).toHaveLength(1);

    rerender({ code: "otro()", rows: [{ c: "z", v: 9 }], runToken: 1 });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(iframe);
    const freshSpy = spyPost(fresh);
    handshake(fresh, freshSpy);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(sent(freshSpy, "dibujar")).toHaveLength(1);
    expect(sent(freshSpy, "dibujar")[0].codigo).toBe("otro()");
  });

  it("redraws in the same document when the rows or the total change and nothing is pending", () => {
    const { container, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    handshake(iframe, spy);
    const answerLast = () => {
      const draws = sent(spy, "dibujar");
      fromSandbox(iframe, { tipo: "dibujada", id: draws[draws.length - 1].id, avisos: [] });
    };
    const other = [{ c: "z", v: 1 }];
    answerLast();
    rerender({ rows: other });
    answerLast();
    rerender({ rows: other, totalRows: 99 });
    expect(iframeOf(container)).toBe(iframe);
    expect(sent(spy, "dibujar")).toHaveLength(3);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(sent(spy, "dibujar")[2]).toMatchObject({ datos: [{ c: "z", v: 1 }], totalFilas: 99 });
    // A new onState identity does not redraw.
    answerLast();
    rerender({ rows: other, totalRows: 99, onState: vi.fn() });
    expect(sent(spy, "dibujar")).toHaveLength(3);
  });

  it("reports environment when no lista arrives in time, unmounts the iframe and tries again on runToken after the quarantine", () => {
    vi.useFakeTimers();
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const oldWindow = iframe.contentWindow;
    const spy = spyPost(iframe);
    fireEvent.load(iframe);
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS - 1));
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    act(() => vi.advanceTimersByTime(1));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
    expect(iframeOf(container)).toBeNull();
    expect(isSandboxQuarantined()).toBe(true);

    // A late lista from the old frame is ignored: no draw, no state change.
    onState.mockClear();
    fromSandbox(iframe, { tipo: "lista" }, { source: oldWindow });
    expect(sent(spy, "dibujar")).toHaveLength(0);
    expect(onState).not.toHaveBeenCalled();
    expect(iframeOf(container)).toBeNull();

    // «Intentar de nuevo» during the quarantine waits for its end.
    rerender({ runToken: 1 });
    expect(iframeOf(container)).toBeNull();
    expect(lastState(onState)).toEqual({ phase: "restarting" });
    act(() => vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS));
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(iframe);
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    const freshSpy = spyPost(fresh);
    const id = handshake(fresh, freshSpy);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(sent(freshSpy, "dibujar")).toHaveLength(1);
    fromSandbox(fresh, { tipo: "dibujada", id, avisos: [] });
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
    // The old frame's lista after the fresh one is ready still sends nothing new.
    fromSandbox(iframe, { tipo: "lista" }, { source: oldWindow });
    expect(sent(freshSpy, "dibujar")).toHaveLength(1);
    expect(sent(spy, "dibujar")).toHaveLength(0);
  });

  it("times out a draw, unmounts the iframe, starts the quarantine, and comes back on runToken once it ends", () => {
    vi.useFakeTimers();
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    handshake(iframe, spyPost(iframe));
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });
    expect(iframeOf(container)).toBeNull();
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    expect(isSandboxQuarantined()).toBe(true);

    // Stopped stays stopped after the quarantine it started: no automatic redraw of the same code.
    act(() => vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS * 2));
    expect(isSandboxQuarantined()).toBe(false);
    expect(iframeOf(container)).toBeNull();
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });

    rerender({ runToken: 1 });
    expect(iframeOf(container)).not.toBeNull();
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
  });

  it("sets the crash marker before a draw and removes it on the answer", () => {
    const { container } = setup();
    const iframe = iframeOf(container)!;
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    const id = handshake(iframe, spyPost(iframe));
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    fromSandbox(iframe, { tipo: "error", id, clase: "sintaxis", mensaje: "x" });
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });

  it("pauses without an iframe when the marker is found at mount, and resumes on runToken", () => {
    window.localStorage.setItem(MARKER, "1");
    const { container, onState, rerender } = setup();
    expect(iframeOf(container)).toBeNull();
    expect(lastState(onState)).toEqual({ phase: "paused" });
    expect(window.localStorage.getItem(MARKER)).toBe("1");

    rerender({ runToken: 1 });
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    const iframe = iframeOf(container)!;
    expect(iframe).not.toBeNull();
    const spy = spyPost(iframe);
    handshake(iframe, spy);
    expect(sent(spy, "dibujar")).toHaveLength(1);
  });

  it("removes the marker and its listeners on unmount", () => {
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { container, unmount } = setup();
    const iframe = iframeOf(container)!;
    handshake(iframe, spyPost(iframe));
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    unmount();
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    const removed = removeSpy.mock.calls.map((call) => call[0]);
    for (const type of ["message", "pointerdown", "pointerup", "pointercancel", "blur"]) expect(removed).toContain(type);
  });

  it("guards the pointer while a press that started in the app lasts", () => {
    const { container } = setup();
    const iframe = iframeOf(container)!;
    fireEvent.pointerDown(document.body);
    expect(iframe.style.pointerEvents).toBe("none");
    fireEvent.pointerUp(document.body);
    expect(iframe.style.pointerEvents).toBe("");
    fireEvent.pointerDown(document.body);
    fireEvent.pointerCancel(document.body);
    expect(iframe.style.pointerEvents).toBe("");
    fireEvent.pointerDown(document.body);
    fireEvent.blur(window);
    expect(iframe.style.pointerEvents).toBe("");
  });

  it("turns rueda into a wheel event that bubbles to an ancestor", () => {
    const wheel = vi.fn();
    const { container } = setup();
    container.addEventListener("wheel", wheel);
    const iframe = iframeOf(container)!;
    vi.spyOn(iframe, "getBoundingClientRect").mockReturnValue({ left: 100, top: 50, width: 200, height: 100, right: 300, bottom: 150, x: 100, y: 50, toJSON: () => ({}) });
    vi.spyOn(iframe, "clientWidth", "get").mockReturnValue(400);
    fromSandbox(iframe, { tipo: "rueda", deltaX: 0, deltaY: -30, deltaMode: 0, ctrlKey: true, metaKey: false, x: 20, y: 10 });
    expect(wheel).toHaveBeenCalledTimes(1);
    const event = wheel.mock.calls[0][0] as WheelEvent;
    expect(event.ctrlKey).toBe(true);
    expect(event.deltaY).toBe(-30);
    expect(event.cancelable).toBe(true);
    expect(event.clientX).toBe(110);
    expect(event.clientY).toBe(55);
  });

  it("turns clic into a click that bubbles to an ancestor and blurs the iframe", () => {
    const click = vi.fn();
    const { container } = setup();
    container.addEventListener("click", click);
    const iframe = iframeOf(container)!;
    const blur = vi.spyOn(iframe, "blur");
    fromSandbox(iframe, { tipo: "clic" });
    expect(click).toHaveBeenCalledTimes(1);
    expect(blur).not.toHaveBeenCalled();
    vi.spyOn(document, "activeElement", "get").mockReturnValue(iframe);
    fromSandbox(iframe, { tipo: "clic" });
    expect(click).toHaveBeenCalledTimes(2);
    expect(blur).toHaveBeenCalledTimes(1);
  });

  it("reports data when postMessage cannot clone the rows", () => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    vi.spyOn(iframe.contentWindow as Window, "postMessage").mockImplementation((message: unknown) => {
      if ((message as { tipo?: string }).tipo === "dibujar") throw new DOMException("could not be cloned", "DataCloneError");
    });
    fireEvent.load(iframe);
    fromSandbox(iframe, { tipo: "lista" });
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "data" } });
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });

  it("works under StrictMode: one draw per change and no stale marker", () => {
    const { container, onState, unmount } = setup({}, { strict: true });
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const id = handshake(iframe, spy);
    expect(sent(spy, "dibujar")).toHaveLength(1);
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] });
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    // A single listener: one clic gives one click.
    const click = vi.fn();
    container.addEventListener("click", click);
    fromSandbox(iframe, { tipo: "clic" });
    expect(click).toHaveBeenCalledTimes(1);
    unmount();
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });

  it("ignores storage errors", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const id = handshake(iframe, spyPost(iframe));
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] });
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
  });
});

describe.each([
  ["", false],
  [" (StrictMode)", true],
])("CodeChartSurface: a clean document for every run%s", (_label, strict) => {
  const draws = (spy: ReturnType<typeof spyPost>) => sent(spy, "dibujar");
  const answer = (iframe: HTMLIFrameElement, id: string, source?: Window | null) =>
    fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] }, source === undefined ? {} : { source });

  /** Mounts, handshakes and returns the frame, its window, its spy and the first draw's id. */
  function mounted(overrides: SurfaceProps = {}) {
    const utils = setup(overrides, { strict });
    const iframe = iframeOf(utils.container)!;
    const win = iframe.contentWindow as Window;
    const spy = spyPost(iframe);
    const id = handshake(iframe, spy);
    expect(draws(spy)).toHaveLength(1);
    return { ...utils, iframe, win, spy, id };
  }

  it("a runToken change replaces the iframe: new hola, one dibujar after lista, none to the old window", () => {
    const { container, rerender, iframe, win, spy, id, onState } = mounted();
    answer(iframe, id);
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });

    rerender({ runToken: 1 });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBe(iframe);
    expect(fresh.getAttribute("sandbox")).toBe("allow-scripts");
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    const freshSpy = spyPost(fresh);
    fireEvent.load(fresh);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(draws(freshSpy)).toHaveLength(0);
    fromSandbox(fresh, { tipo: "lista" });
    expect(draws(freshSpy)).toHaveLength(1);
    expect(draws(freshSpy)[0]).toMatchObject({ codigo: "Plot.plot({ marks: [] })" });
    expect(draws(spy)).toHaveLength(1);
    expect(sent(spy, "hola")).toHaveLength(1);
    // The old window answering lista or an old id changes nothing.
    onState.mockClear();
    fromSandbox(fresh, { tipo: "lista" }, { source: win });
    answer(fresh, id, win);
    expect(onState).not.toHaveBeenCalled();
    expect(draws(freshSpy)).toHaveLength(1);
    answer(fresh, draws(freshSpy)[0].id as string);
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
  });

  it("code and runToken changing in the same render (as «Ejecutar» does): nothing to the old window, one dibujar to the new one", () => {
    const { container, rerender, iframe, spy, id } = mounted();
    answer(iframe, id);
    rerender({ code: "nuevo()", runToken: 1 });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBe(iframe);
    expect(draws(spy)).toHaveLength(1);
    const freshSpy = spyPost(fresh);
    handshake(fresh, freshSpy);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(draws(freshSpy)).toHaveLength(1);
    expect(draws(freshSpy)[0].codigo).toBe("nuevo()");
    expect(draws(spy)).toHaveLength(1);
  });

  it("code and runToken changing in the same render while a draw is pending: the stuck window gets nothing", () => {
    vi.useFakeTimers();
    const { container, rerender, iframe, win, spy, id, onState } = mounted();
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    rerender({ code: "nuevo()", runToken: 1 });
    // The abandoned draw: no marker, no timer.
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBe(iframe);
    expect(draws(spy)).toHaveLength(1);
    const freshSpy = spyPost(fresh);
    const freshId = handshake(fresh, freshSpy);
    expect(draws(freshSpy)).toHaveLength(1);
    expect(draws(freshSpy)[0].codigo).toBe("nuevo()");
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    // A late answer from the replaced window is ignored.
    onState.mockClear();
    answer(fresh, id, win);
    expect(onState).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    answer(fresh, freshId);
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    // The old draw's timer was cleared: no timeout later.
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS * 2));
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
    expect(iframeOf(container)).toBe(fresh);
  });

  it("a code change while a draw is pending replaces the iframe and draws the new code once", () => {
    vi.useFakeTimers();
    const { container, rerender, iframe, win, spy, id, onState } = mounted();
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    rerender({ code: "corregido()" });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBe(iframe);
    expect(draws(spy)).toHaveLength(1);
    expect(window.localStorage.getItem(MARKER)).toBeNull();
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });

    // Nothing reaches the new document before its handshake.
    const freshSpy = spyPost(fresh);
    expect(freshSpy).not.toHaveBeenCalled();
    fireEvent.load(fresh);
    expect(draws(freshSpy)).toHaveLength(0);
    fromSandbox(fresh, { tipo: "lista" });
    expect(draws(freshSpy)).toHaveLength(1);
    expect(draws(freshSpy)[0].codigo).toBe("corregido()");
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    expect(draws(spy)).toHaveLength(1);

    // The replaced window's answer (old id) is ignored; the new draw's timer is the only one running.
    onState.mockClear();
    answer(fresh, id, win);
    fromSandbox(fresh, { tipo: "error", id, clase: "sintaxis", mensaje: "viejo" }, { source: win });
    expect(onState).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS - 1));
    expect(onState).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });
    expect(iframeOf(container)).toBeNull();
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });

  it("several changes while the new document is still loading give one dibujar with the latest inputs", () => {
    const { container, rerender, iframe, spy } = mounted();
    rerender({ code: "uno()" });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBe(iframe);
    const freshSpy = spyPost(fresh);
    rerender({ code: "dos()" });
    rerender({ code: "dos()", rows: [{ c: "z", v: 9 }] });
    // Not ready yet: still the same new element, nothing posted.
    expect(iframeOf(container)).toBe(fresh);
    expect(freshSpy).not.toHaveBeenCalled();
    handshake(fresh, freshSpy);
    expect(draws(freshSpy)).toHaveLength(1);
    expect(draws(freshSpy)[0]).toMatchObject({ codigo: "dos()", datos: [{ c: "z", v: 9 }] });
    expect(draws(spy)).toHaveLength(1);
  });

  it("rows changing with nothing pending keep the same element and send one more dibujar", () => {
    const { container, rerender, iframe, spy, id } = mounted();
    answer(iframe, id);
    rerender({ rows: [{ c: "z", v: 9 }] });
    expect(iframeOf(container)).toBe(iframe);
    expect(draws(spy)).toHaveLength(2);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(draws(spy)[1]).toMatchObject({ datos: [{ c: "z", v: 9 }] });
    expect(window.localStorage.getItem(MARKER)).toBe("1");
  });

  it("the new element gets its own handshake deadline", () => {
    vi.useFakeTimers();
    const { container, rerender, iframe, id, onState } = mounted();
    answer(iframe, id);
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS - 1000));
    rerender({ runToken: 1 });
    const fresh = iframeOf(container)!;
    spyPost(fresh);
    fireEvent.load(fresh);
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS - 1));
    expect(lastState(onState)).toEqual({ phase: "loading", hasDrawing: false });
    act(() => vi.advanceTimersByTime(1));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
    expect(iframeOf(container)).toBeNull();
  });

  it("a second load of the new element still means it navigated away", () => {
    const { container, rerender, iframe, id, onState } = mounted();
    answer(iframe, id);
    rerender({ runToken: 1 });
    const fresh = iframeOf(container)!;
    const freshSpy = spyPost(fresh);
    handshake(fresh, freshSpy);
    fireEvent.load(fresh);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
    expect(iframeOf(container)).toBeNull();
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });

  it("unmounting after a replacement leaves no marker", () => {
    const { rerender, unmount, container } = mounted();
    rerender({ code: "otro()" });
    const fresh = iframeOf(container)!;
    handshake(fresh, spyPost(fresh));
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    unmount();
    expect(window.localStorage.getItem(MARKER)).toBeNull();
  });
});

describe.each([
  ["", false],
  [" (StrictMode)", true],
])("CodeChartSurface: quarantine of the shared sandbox process%s", (_label, strict) => {
  const draws = (spy: ReturnType<typeof spyPost>) => sent(spy, "dibujar");
  const answer = (iframe: HTMLIFrameElement, id: string) => fromSandbox(iframe, { tipo: "dibujada", id, avisos: [] });
  const marker = (nodeId: string) => window.localStorage.getItem(`${CHART_RUN_MARKER_PREFIX}${nodeId}`);
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  /** Mounts a surface, handshakes it and returns its first draw's id. */
  function mounted(nodeId: string, overrides: SurfaceProps = {}) {
    const utils = setup({ nodeId, ...overrides }, { strict });
    const iframe = iframeOf(utils.container)!;
    const spy = spyPost(iframe);
    const id = handshake(iframe, spy);
    expect(draws(spy)).toHaveLength(1);
    return { ...utils, iframe, spy, id };
  }

  /** Counts the iframe elements React creates from now on. */
  function countCreatedIframes() {
    const create = document.createElement.bind(document);
    let count = 0;
    vi.spyOn(document, "createElement").mockImplementation((tag: string, options?: ElementCreationOptions) => {
      if (tag.toLowerCase() === "iframe") count += 1;
      return create(tag, options);
    });
    return () => count;
  }

  /** After the quarantine ends: the new element handshakes and gets exactly one dibujar. */
  function comesBack(container: HTMLElement, previous: HTMLIFrameElement) {
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(previous);
    expect(fresh.getAttribute("sandbox")).toBe("allow-scripts");
    const freshSpy = spyPost(fresh);
    fireEvent.load(fresh);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(draws(freshSpy)).toHaveLength(0);
    fromSandbox(fresh, { tipo: "lista" });
    expect(draws(freshSpy)).toHaveLength(1);
    return { fresh, freshSpy };
  }

  beforeEach(() => vi.useFakeTimers());

  it("a draw timeout stops that chart and restarts every other chart of the page once the quarantine ends", () => {
    const a = mounted("a");
    const b = mounted("b");
    answer(b.iframe, b.id);
    expect(lastState(b.onState)).toMatchObject({ phase: "drawn" });

    advance(CODE_CHART_TIMEOUT_MS);
    expect(lastState(a.onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });
    expect(lastState(b.onState)).toEqual({ phase: "restarting" });
    expect(iframeOf(a.container)).toBeNull();
    expect(iframeOf(b.container)).toBeNull();
    expect(isSandboxQuarantined()).toBe(true);
    expect(marker("a")).toBeNull();
    expect(marker("b")).toBeNull();

    // Nothing is posted and nothing is mounted during the quarantine.
    const posted = a.spy.mock.calls.length + b.spy.mock.calls.length;
    advance(SANDBOX_QUARANTINE_MS - 1);
    expect(iframeOf(a.container)).toBeNull();
    expect(iframeOf(b.container)).toBeNull();
    expect(a.spy.mock.calls.length + b.spy.mock.calls.length).toBe(posted);

    advance(1);
    expect(lastState(b.onState)).toEqual({ phase: "loading", hasDrawing: false });
    const { fresh, freshSpy } = comesBack(b.container, b.iframe);
    expect(draws(freshSpy)[0].codigo).toBe("Plot.plot({ marks: [] })");
    expect(marker("b")).toBe("1");
    answer(fresh, draws(freshSpy)[0].id as string);
    expect(lastState(b.onState)).toMatchObject({ phase: "drawn" });
    expect(marker("b")).toBeNull();

    // The chart that was cut stays stopped until runToken; nothing redraws its code by itself.
    advance(CODE_CHART_TIMEOUT_MS * 3);
    expect(iframeOf(a.container)).toBeNull();
    expect(lastState(a.onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });
    expect(isSandboxQuarantined()).toBe(false);
    expect(draws(a.spy)).toHaveLength(1);
    expect(draws(b.spy)).toHaveLength(1);

    a.rerender({ runToken: 1 });
    comesBack(a.container, a.iframe);
  });

  it("runToken on the stopped chart during the quarantine waits for its end, then one handshake and one draw", () => {
    const a = mounted("a");
    advance(CODE_CHART_TIMEOUT_MS);
    expect(lastState(a.onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });
    advance(3000);

    a.rerender({ runToken: 1, code: "corregido()" });
    expect(iframeOf(a.container)).toBeNull();
    expect(lastState(a.onState)).toEqual({ phase: "restarting" });
    expect(marker("a")).toBeNull();
    advance(SANDBOX_QUARANTINE_MS - 3000 - 1);
    expect(iframeOf(a.container)).toBeNull();
    advance(1);
    const { freshSpy } = comesBack(a.container, a.iframe);
    expect(draws(freshSpy)[0].codigo).toBe("corregido()");
    expect(draws(a.spy)).toHaveLength(1);
  });

  it("a handshake timeout reports environment on that chart and restarts the others", () => {
    const b = mounted("b");
    answer(b.iframe, b.id);
    const a = setup({ nodeId: "a" }, { strict });
    const aFrame = iframeOf(a.container)!;
    const aSpy = spyPost(aFrame);
    fireEvent.load(aFrame);
    advance(CODE_CHART_TIMEOUT_MS);
    expect(lastState(a.onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
    expect(lastState(b.onState)).toEqual({ phase: "restarting" });
    expect(iframeOf(a.container)).toBeNull();
    expect(iframeOf(b.container)).toBeNull();
    expect(draws(aSpy)).toHaveLength(0);

    advance(SANDBOX_QUARANTINE_MS);
    comesBack(b.container, b.iframe);
    expect(iframeOf(a.container)).toBeNull();
    expect(lastState(a.onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
  });

  it("a draw pending 1 500 ms or more abandoned by a code change starts the quarantine at once, without a new element", () => {
    const a = mounted("a");
    advance(1500);
    const created = countCreatedIframes();
    a.rerender({ code: "nuevo()" });
    expect(isSandboxQuarantined()).toBe(true);
    expect(iframeOf(a.container)).toBeNull();
    expect(lastState(a.onState)).toEqual({ phase: "restarting" });
    expect(marker("a")).toBeNull();
    expect(created()).toBe(0);

    advance(SANDBOX_QUARANTINE_MS - 1);
    expect(created()).toBe(0);
    advance(1);
    const { fresh, freshSpy } = comesBack(a.container, a.iframe);
    expect(created()).toBe(1);
    expect(draws(freshSpy)[0].codigo).toBe("nuevo()");
    expect(draws(a.spy)).toHaveLength(1);
    answer(fresh, draws(freshSpy)[0].id as string);
    expect(lastState(a.onState)).toMatchObject({ phase: "drawn" });
    expect(marker("a")).toBeNull();
    // This chart was not stopped and reports no error: no timer of the abandoned draw is left.
    advance(CODE_CHART_TIMEOUT_MS * 2);
    expect(lastState(a.onState)).toMatchObject({ phase: "drawn" });
  });

  it("a draw pending 1 500 ms or more abandoned by runToken starts the quarantine and draws once after it", () => {
    const a = mounted("a");
    advance(2000);
    a.rerender({ code: "nuevo()", runToken: 1 });
    expect(isSandboxQuarantined()).toBe(true);
    expect(iframeOf(a.container)).toBeNull();
    expect(lastState(a.onState)).toEqual({ phase: "restarting" });
    expect(marker("a")).toBeNull();
    advance(SANDBOX_QUARANTINE_MS);
    const { freshSpy } = comesBack(a.container, a.iframe);
    expect(draws(freshSpy)[0].codigo).toBe("nuevo()");
    expect(draws(a.spy)).toHaveLength(1);
  });

  it.each([
    ["a code change", { code: "nuevo()" }],
    ["runToken", { code: "nuevo()", runToken: 1 }],
  ])("a draw pending less than 1 500 ms abandoned by %s: replaced at once, and lista in time draws without quarantine", (_cause, change) => {
    const a = mounted("a");
    advance(1499);
    a.rerender(change);
    expect(isSandboxQuarantined()).toBe(false);
    const fresh = iframeOf(a.container)!;
    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(a.iframe);
    expect(marker("a")).toBeNull();
    const freshSpy = spyPost(fresh);
    fireEvent.load(fresh);
    advance(2499);
    fromSandbox(fresh, { tipo: "lista" });
    expect(draws(freshSpy)).toHaveLength(1);
    expect(draws(freshSpy)[0].codigo).toBe("nuevo()");
    advance(1);
    expect(isSandboxQuarantined()).toBe(false);
    expect(iframeOf(a.container)).toBe(fresh);
    answer(fresh, draws(freshSpy)[0].id as string);
    expect(lastState(a.onState)).toMatchObject({ phase: "drawn" });
    advance(CODE_CHART_TIMEOUT_MS * 2);
    expect(isSandboxQuarantined()).toBe(false);
    expect(draws(a.spy)).toHaveLength(1);
  });

  it.each([
    ["a code change", { code: "nuevo()" }],
    ["runToken", { code: "nuevo()", runToken: 1 }],
  ])("a draw pending less than 1 500 ms abandoned by %s: no lista within 2 500 ms starts the quarantine, then one draw", (_cause, change) => {
    const b = mounted("b");
    answer(b.iframe, b.id);
    const a = mounted("a");
    advance(1000);
    a.rerender(change);
    const replacement = iframeOf(a.container)!;
    expect(replacement).not.toBe(a.iframe);
    const replacementSpy = spyPost(replacement);
    fireEvent.load(replacement);
    advance(2499);
    expect(isSandboxQuarantined()).toBe(false);
    expect(iframeOf(a.container)).toBe(replacement);
    advance(1);
    expect(isSandboxQuarantined()).toBe(true);
    expect(iframeOf(a.container)).toBeNull();
    expect(iframeOf(b.container)).toBeNull();
    // This chart just restarts: no error, no stop.
    expect(lastState(a.onState)).toEqual({ phase: "restarting" });
    expect(lastState(b.onState)).toEqual({ phase: "restarting" });
    expect(marker("a")).toBeNull();
    expect(draws(replacementSpy)).toHaveLength(0);

    // A late lista from the replaced element reaches nobody.
    fromSandbox(replacement, { tipo: "lista" });
    expect(draws(replacementSpy)).toHaveLength(0);

    advance(SANDBOX_QUARANTINE_MS);
    const { freshSpy } = comesBack(a.container, replacement);
    expect(draws(freshSpy)[0].codigo).toBe("nuevo()");
    comesBack(b.container, b.iframe);
    expect(draws(a.spy)).toHaveLength(1);
    expect(draws(replacementSpy)).toHaveLength(0);
  });

  it("a surface mounted while a stored quarantine is active waits for its end and then draws", () => {
    window.sessionStorage.setItem(SANDBOX_QUARANTINE_KEY, String(Date.now() + 5000));
    const created = countCreatedIframes();
    const s = setup({ nodeId: "s" }, { strict });
    expect(iframeOf(s.container)).toBeNull();
    expect(lastState(s.onState)).toEqual({ phase: "restarting" });
    expect(created()).toBe(0);
    advance(4999);
    expect(iframeOf(s.container)).toBeNull();
    advance(1);
    const fresh = iframeOf(s.container)!;
    expect(fresh).not.toBeNull();
    const spy = spyPost(fresh);
    handshake(fresh, spy);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(draws(spy)).toHaveLength(1);
    expect(window.sessionStorage.getItem(SANDBOX_QUARANTINE_KEY)).toBeNull();
  });

  it("a paused surface stays paused through a quarantine", () => {
    window.localStorage.setItem(`${CHART_RUN_MARKER_PREFIX}p`, "1");
    const p = setup({ nodeId: "p" }, { strict });
    const a = mounted("a");
    advance(CODE_CHART_TIMEOUT_MS);
    expect(lastState(p.onState)).toEqual({ phase: "paused" });
    advance(SANDBOX_QUARANTINE_MS);
    expect(iframeOf(p.container)).toBeNull();
    expect(lastState(p.onState)).toEqual({ phase: "paused" });
    expect(iframeOf(a.container)).toBeNull();
    p.rerender({ runToken: 1 });
    expect(iframeOf(p.container)).not.toBeNull();
  });

  it("unmounting during a quarantine leaves no timer and no marker", () => {
    const a = mounted("a");
    const b = mounted("b");
    answer(b.iframe, b.id);
    advance(CODE_CHART_TIMEOUT_MS);
    expect(isSandboxQuarantined()).toBe(true);
    b.unmount();
    a.unmount();
    expect(marker("a")).toBeNull();
    expect(marker("b")).toBeNull();
    advance(SANDBOX_QUARANTINE_MS);
    advance(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(isSandboxQuarantined()).toBe(false);
    expect(draws(a.spy)).toHaveLength(1);
    expect(draws(b.spy)).toHaveLength(1);
  });

  /** Two surfaces in one tree, so that one change reaches both in the same commit (A's effects run first). */
  function mountedPair() {
    const onA = vi.fn<(state: CodeChartState) => void>();
    const onB = vi.fn<(state: CodeChartState) => void>();
    const base = { code: "Plot.plot({ marks: [] })", columns, totalRows: 40, title: "Gráfica de prueba" };
    const pair = (next: { rows: Record<string, unknown>[]; runToken: number }) => {
      const element = (
        <>
          <div data-surface="a"><CodeChartSurface nodeId="a" {...base} {...next} onState={onA} /></div>
          <div data-surface="b"><CodeChartSurface nodeId="b" {...base} {...next} onState={onB} /></div>
        </>
      );
      return strict ? <React.StrictMode>{element}</React.StrictMode> : element;
    };
    const utils = render(pair({ rows, runToken: 0 }));
    const frameIn = (name: string) => utils.container.querySelector(`[data-surface="${name}"] iframe`) as HTMLIFrameElement | null;
    const containerOf = (name: string) => utils.container.querySelector(`[data-surface="${name}"]`) as HTMLElement;
    const aFrame = frameIn("a")!;
    const bFrame = frameIn("b")!;
    const aSpy = spyPost(aFrame);
    const bSpy = spyPost(bFrame);
    handshake(aFrame, aSpy);
    const bId = handshake(bFrame, bSpy);
    answer(bFrame, bId);
    expect(lastState(onB)).toMatchObject({ phase: "drawn" });
    return { onA, onB, aFrame, bFrame, aSpy, bSpy, containerOf, rerender: (next: { rows: Record<string, unknown>[]; runToken: number }) => utils.rerender(pair(next)) };
  }

  it("a shared rows change that starts the quarantine through one chart posts nothing to the other's doomed iframe", () => {
    const p = mountedPair();
    advance(3000);
    const statesBefore = p.onB.mock.calls.length;
    p.rerender({ rows: [{ c: "z", v: 9 }], runToken: 0 });
    expect(isSandboxQuarantined()).toBe(true);
    expect(draws(p.bSpy)).toHaveLength(1);
    expect(marker("b")).toBeNull();
    expect(p.onB.mock.calls.slice(statesBefore).map((call) => call[0])).toEqual([{ phase: "restarting" }]);
    expect(iframeOf(p.containerOf("b"))).toBeNull();

    advance(SANDBOX_QUARANTINE_MS);
    const { freshSpy } = comesBack(p.containerOf("b"), p.bFrame);
    expect(draws(freshSpy)[0].datos).toEqual([{ c: "z", v: 9 }]);
    expect(draws(p.bSpy)).toHaveLength(1);
  });

  it("a shared runToken that starts the quarantine through one chart does not start the other's new element", () => {
    const p = mountedPair();
    advance(3000);
    const statesBefore = p.onB.mock.calls.length;
    p.rerender({ rows, runToken: 1 });
    expect(isSandboxQuarantined()).toBe(true);
    expect(p.onB.mock.calls.slice(statesBefore).map((call) => call[0])).toEqual([{ phase: "restarting" }]);
    expect(iframeOf(p.containerOf("b"))).toBeNull();
    // No handshake deadline of the element that never stayed mounted is left to fire.
    advance(CODE_CHART_TIMEOUT_MS);
    expect(lastState(p.onB)).toEqual({ phase: "restarting" });

    advance(SANDBOX_QUARANTINE_MS - CODE_CHART_TIMEOUT_MS);
    comesBack(p.containerOf("b"), p.bFrame);
    comesBack(p.containerOf("a"), p.aFrame);
    expect(draws(p.bSpy)).toHaveLength(1);
  });
});
