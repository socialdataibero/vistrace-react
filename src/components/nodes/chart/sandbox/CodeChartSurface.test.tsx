import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ColumnInfo } from "@/types/nodes";
import CodeChartSurface, { CHART_RUN_MARKER_PREFIX, CODE_CHART_TIMEOUT_MS, type CodeChartState } from "./CodeChartSurface";
import { SANDBOX_CHANNEL, SANDBOX_URL, SANDBOX_VERSION } from "./sandboxProtocol";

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
    legend: "auto" as const,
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

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CodeChartSurface", () => {
  it("renders only an iframe sandboxed with allow-scripts", () => {
    const { container } = setup({ describedBy: "desc", className: "k" });
    const iframe = iframeOf(container)!;
    expect(container.children).toHaveLength(1);
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.getAttribute("src")).toBe(SANDBOX_URL);
    expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(iframe.getAttribute("title")).toBe("Gráfica de prueba");
    expect(iframe.getAttribute("aria-describedby")).toBe("desc");
    expect(iframe.className).toBe("k");
  });

  it("says hola on load and draws only after lista, with the prepared payload", () => {
    const { container, onState } = setup({ legend: "hidden" });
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
      leyenda: "oculta",
    });
    expect(typeof draw.id).toBe("string");
    expect(lastState(onState)).toEqual({ phase: "loading" });
  });

  it("reports drawn with the frame texts and warnings as plain strings", () => {
    const { container, onState } = setup();
    const iframe = iframeOf(container)!;
    const id = handshake(iframe, spyPost(iframe));
    fromSandbox(iframe, { tipo: "dibujada", id, marco: { titulo: "<b>T</b>", subtitulo: "S", pie: "P" }, avisos: ["w1"] });
    expect(lastState(onState)).toEqual({ phase: "drawn", frame: { title: "<b>T</b>", subtitle: "S", caption: "P" }, warnings: ["w1"] });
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
    expect(lastState(onState)).toEqual({ phase: "error", error: { kind, message: "boom", line: 2, name: "waffleY" } });
  });

  it("ignores messages from another source, another origin, a wrong channel or version, or a stale id", () => {
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    const firstId = handshake(iframe, spy);
    // Answered first, so the new code reuses the same document.
    fromSandbox(iframe, { tipo: "dibujada", id: firstId, marco: {}, avisos: [] });
    rerender({ code: "Plot.plot({ marks: [Plot.dot([1])] })" });
    expect(iframeOf(container)).toBe(iframe);
    const secondId = sent(spy, "dibujar")[1].id as string;
    expect(secondId).not.toBe(firstId);
    onState.mockClear();

    const answer = { tipo: "dibujada", id: secondId, marco: {}, avisos: [] };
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

  it("redraws in the same document when the rows, total or legend change and nothing is pending", () => {
    const { container, rerender } = setup();
    const iframe = iframeOf(container)!;
    const spy = spyPost(iframe);
    handshake(iframe, spy);
    const answerLast = () => {
      const draws = sent(spy, "dibujar");
      fromSandbox(iframe, { tipo: "dibujada", id: draws[draws.length - 1].id, marco: {}, avisos: [] });
    };
    const other = [{ c: "z", v: 1 }];
    answerLast();
    rerender({ rows: other });
    answerLast();
    rerender({ rows: other, totalRows: 99 });
    answerLast();
    rerender({ rows: other, totalRows: 99, legend: "hidden" });
    expect(iframeOf(container)).toBe(iframe);
    expect(sent(spy, "dibujar")).toHaveLength(4);
    expect(sent(spy, "hola")).toHaveLength(1);
    expect(sent(spy, "dibujar")[3]).toMatchObject({ datos: [{ c: "z", v: 1 }], totalFilas: 99, leyenda: "oculta" });
    // A new onState identity does not redraw.
    answerLast();
    rerender({ rows: other, totalRows: 99, legend: "hidden", onState: vi.fn() });
    expect(sent(spy, "dibujar")).toHaveLength(4);
  });

  it("reports environment when no lista arrives in time, unmounts the iframe and tries again on runToken", () => {
    vi.useFakeTimers();
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    const oldWindow = iframe.contentWindow;
    const spy = spyPost(iframe);
    fireEvent.load(iframe);
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS - 1));
    expect(lastState(onState)).toEqual({ phase: "loading" });
    act(() => vi.advanceTimersByTime(1));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "environment" } });
    expect(iframeOf(container)).toBeNull();

    // A late lista from the old frame is ignored: no draw, no state change.
    onState.mockClear();
    fromSandbox(iframe, { tipo: "lista" }, { source: oldWindow });
    expect(sent(spy, "dibujar")).toHaveLength(0);
    expect(onState).not.toHaveBeenCalled();
    expect(iframeOf(container)).toBeNull();

    rerender({ runToken: 1 });
    const fresh = iframeOf(container)!;
    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(iframe);
    expect(lastState(onState)).toEqual({ phase: "loading" });
    const freshSpy = spyPost(fresh);
    const id = handshake(fresh, freshSpy);
    expect(sent(freshSpy, "hola")).toHaveLength(1);
    expect(sent(freshSpy, "dibujar")).toHaveLength(1);
    fromSandbox(fresh, { tipo: "dibujada", id, marco: {}, avisos: [] });
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
    // The old frame's lista after the fresh one is ready still sends nothing new.
    fromSandbox(iframe, { tipo: "lista" }, { source: oldWindow });
    expect(sent(freshSpy, "dibujar")).toHaveLength(1);
    expect(sent(spy, "dibujar")).toHaveLength(0);
  });

  it("times out a draw, unmounts the iframe, and brings it back when runToken changes", () => {
    vi.useFakeTimers();
    const { container, onState, rerender } = setup();
    const iframe = iframeOf(container)!;
    handshake(iframe, spyPost(iframe));
    expect(window.localStorage.getItem(MARKER)).toBe("1");
    act(() => vi.advanceTimersByTime(CODE_CHART_TIMEOUT_MS));
    expect(lastState(onState)).toMatchObject({ phase: "error", error: { kind: "timeout" } });
    expect(iframeOf(container)).toBeNull();
    expect(window.localStorage.getItem(MARKER)).toBeNull();

    rerender({ runToken: 1 });
    expect(iframeOf(container)).not.toBeNull();
    expect(lastState(onState)).toEqual({ phase: "loading" });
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
    fromSandbox(iframe, { tipo: "dibujada", id, marco: {}, avisos: [] });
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
    fromSandbox(iframe, { tipo: "dibujada", id, marco: {}, avisos: [] });
    expect(lastState(onState)).toMatchObject({ phase: "drawn" });
  });
});

describe.each([
  ["", false],
  [" (StrictMode)", true],
])("CodeChartSurface: a clean document for every run%s", (_label, strict) => {
  const draws = (spy: ReturnType<typeof spyPost>) => sent(spy, "dibujar");
  const answer = (iframe: HTMLIFrameElement, id: string, source?: Window | null) =>
    fromSandbox(iframe, { tipo: "dibujada", id, marco: {}, avisos: [] }, source === undefined ? {} : { source });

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
    expect(lastState(onState)).toEqual({ phase: "loading" });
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
    expect(lastState(onState)).toEqual({ phase: "loading" });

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
    expect(lastState(onState)).toEqual({ phase: "loading" });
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
