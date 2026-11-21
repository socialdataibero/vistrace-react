"use client";

// Muestra una gráfica con código dentro del sandbox (public/chart-sandbox/) y habla con él por postMessage.
// La app nunca inserta marcado que venga del sandbox: solo recibe códigos y textos que pasan como cadenas.
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnInfo } from "@/types/nodes";
import {
  SANDBOX_URL,
  buildDrawMessage,
  buildHelloMessage,
  parseSandboxMessage,
  prepareRows,
  type SandboxErrorClass,
} from "./sandboxProtocol";

export type CodeChartError = {
  kind: "syntax" | "runtime" | "no-element" | "retired-helper" | "environment" | "timeout" | "data";
  message: string;
  line?: number;
  name?: string;
};

export type CodeChartState =
  | { phase: "loading" }
  | { phase: "drawn"; frame: { title?: string; subtitle?: string; caption?: string }; warnings: string[] }
  | { phase: "error"; error: CodeChartError }
  | { phase: "paused" };

interface Props {
  nodeId: string;
  code: string;
  rows: Record<string, unknown>[];
  columns: ColumnInfo[];
  totalRows: number;
  legend: "auto" | "hidden";
  /** Nombre accesible del iframe. */
  title: string;
  /** id del elemento que describe la gráfica. */
  describedBy?: string;
  className?: string;
  /** Cuando cambia: sale de "paused", de "timeout" o de "environment" y vuelve a dibujar en un documento nuevo. */
  runToken: number;
  onState: (state: CodeChartState) => void;
}

/** Tiempo máximo para el saludo y para cada dibujo. */
export const CODE_CHART_TIMEOUT_MS = 8000;
/** Prefijo de la marca de dibujo en curso (clave de dispositivo, ver la guía). */
export const CHART_RUN_MARKER_PREFIX = "vt-ui:chart-run:";

const ERROR_KINDS: Record<SandboxErrorClass, CodeChartError["kind"]> = {
  sintaxis: "syntax",
  ejecucion: "runtime",
  "sin-elemento": "no-element",
  "ayudante-retirado": "retired-helper",
  entorno: "environment",
};

function readMarker(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function writeMarker(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Sin almacenamiento no hay marca: la gráfica se dibuja igual.
  }
}

function removeMarker(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nada que hacer.
  }
}

/**
 * Quita la marca de dibujo en curso de un paso. «Ejecutar» es un permiso explícito para dibujar: la marca que
 * quedó de antes (por ejemplo, mientras el modo código estaba apagado) no debe dejar la gráfica en pausa.
 */
export function clearChartRunMarker(nodeId: string) {
  removeMarker(`${CHART_RUN_MARKER_PREFIX}${nodeId}`);
}

let drawCounter = 0;
const nextDrawId = () => `d${Date.now().toString(36)}-${(drawCounter += 1)}`;

export default function CodeChartSurface({
  nodeId,
  code,
  rows,
  columns,
  totalRows,
  legend,
  title,
  describedBy,
  className,
  runToken,
  onState,
}: Props) {
  const markerKey = `${CHART_RUN_MARKER_PREFIX}${nodeId}`;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const onStateRef = useRef(onState);
  useEffect(() => {
    onStateRef.current = onState;
  });

  const [paused, setPaused] = useState(() => readMarker(markerKey));
  const [stopped, setStopped] = useState(false);

  // Cada elemento iframe es un documento nuevo: `frame.key` es su clave de React. Un runToken distinto pide un
  // documento limpio («Ejecutar», «Intentar de nuevo», «Dibujar la gráfica»). Se deriva aquí, durante el render,
  // para que el mismo commit en el que cambian el código y el runToken ya quite el iframe viejo y el efecto de
  // dibujo no le mande nada.
  const [frame, setFrame] = useState(() => ({ key: 0, runToken }));
  let frameKey = frame.key;
  if (frame.runToken !== runToken) {
    frameKey = frame.key + 1;
    setFrame({ key: frameKey, runToken });
  }
  /** Clave del elemento que respondió «lista». Un elemento nuevo nunca hereda la disposición del anterior. */
  const [readyKey, setReadyKey] = useState<number | null>(null);
  const ready = readyKey === frameKey;
  const readyRef = useRef(false);
  /** id del dibujo que espera respuesta (con marca y temporizador). */
  const pendingIdRef = useRef<string | null>(null);
  /** id del último dibujo enviado: el sandbox lo reutiliza al redibujar por cambio de tamaño. */
  const lastIdRef = useRef<string | null>(null);
  const drawTimerRef = useRef<number | null>(null);
  const helloTimerRef = useRef<number | null>(null);

  const preparedRows = useMemo(() => prepareRows(rows, columns), [rows, columns]);
  const showFrame = !paused && !stopped;

  const clearDrawTimer = () => {
    if (drawTimerRef.current !== null) window.clearTimeout(drawTimerRef.current);
    drawTimerRef.current = null;
  };
  const clearHelloTimer = () => {
    if (helloTimerRef.current !== null) window.clearTimeout(helloTimerRef.current);
    helloTimerRef.current = null;
  };
  const settlePending = () => {
    clearDrawTimer();
    if (pendingIdRef.current !== null) removeMarker(markerKey);
    pendingIdRef.current = null;
  };
  const setReadiness = (key: number | null) => {
    readyRef.current = key !== null;
    setReadyKey(key);
  };

  // runToken: salir de "paused" o del corte por tiempo y volver a dibujar (el elemento nuevo lo da `frame`).
  const lastRunTokenRef = useRef(runToken);
  useEffect(() => {
    if (lastRunTokenRef.current === runToken) return;
    lastRunTokenRef.current = runToken;
    removeMarker(markerKey);
    setPaused(false);
    setStopped(false);
  }, [runToken, markerKey]);

  useEffect(() => {
    if (paused) onStateRef.current({ phase: "paused" });
  }, [paused]);

  // Mientras un elemento iframe está montado: saludo con plazo, escucha de mensajes y guarda del puntero. Al
  // cambiar de elemento, la limpieza abandona el dibujo que esperaba respuesta (temporizador y marca).
  useEffect(() => {
    if (!showFrame) return undefined;
    const elementKey = frameKey;
    onStateRef.current({ phase: "loading" });
    helloTimerRef.current = window.setTimeout(() => {
      helloTimerRef.current = null;
      if (readyRef.current) return;
      // Sin saludo no hay sandbox utilizable: se desmonta el iframe (una «lista» tardía ya no llega a nadie)
      // y se intenta con uno nuevo cuando cambie runToken.
      setStopped(true);
      onStateRef.current({ phase: "error", error: { kind: "environment", message: "The chart sandbox did not answer" } });
    }, CODE_CHART_TIMEOUT_MS);

    const onMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || event.source !== iframe.contentWindow || event.origin !== "null") return;
      const message = parseSandboxMessage(event.data);
      if (!message) return;
      switch (message.tipo) {
        case "lista":
          clearHelloTimer();
          setReadiness(elementKey);
          return;
        case "dibujada":
        case "error": {
          if (message.id === null || message.id !== lastIdRef.current) return;
          settlePending();
          if (message.tipo === "dibujada") {
            const frame: { title?: string; subtitle?: string; caption?: string } = {};
            if (message.marco.titulo) frame.title = message.marco.titulo;
            if (message.marco.subtitulo) frame.subtitle = message.marco.subtitulo;
            if (message.marco.pie) frame.caption = message.marco.pie;
            onStateRef.current({ phase: "drawn", frame, warnings: message.avisos });
          } else {
            const error: CodeChartError = { kind: ERROR_KINDS[message.clase], message: message.mensaje };
            if (message.linea !== undefined) error.line = message.linea;
            if (message.nombre !== undefined) error.name = message.nombre;
            onStateRef.current({ phase: "error", error });
          }
          return;
        }
        case "rueda": {
          const rect = iframe.getBoundingClientRect();
          const scale = iframe.clientWidth > 0 ? rect.width / iframe.clientWidth : 1;
          iframe.dispatchEvent(
            new WheelEvent("wheel", {
              bubbles: true,
              cancelable: true,
              deltaX: message.deltaX ?? 0,
              deltaY: message.deltaY ?? 0,
              deltaMode: message.deltaMode ?? 0,
              ctrlKey: message.ctrlKey,
              metaKey: message.metaKey,
              clientX: rect.left + (message.x ?? 0) * scale,
              clientY: rect.top + (message.y ?? 0) * scale,
            }),
          );
          return;
        }
        case "clic":
          iframe.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          if (document.activeElement === iframe) iframe.blur();
          return;
      }
    };

    const setGuard = (on: boolean) => {
      const iframe = iframeRef.current;
      if (iframe) iframe.style.pointerEvents = on ? "none" : "";
    };
    const onPointerDown = () => setGuard(true);
    const onPointerEnd = () => setGuard(false);

    window.addEventListener("message", onMessage);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerEnd, true);
    window.addEventListener("pointercancel", onPointerEnd, true);
    window.addEventListener("blur", onPointerEnd);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerEnd, true);
      window.removeEventListener("pointercancel", onPointerEnd, true);
      window.removeEventListener("blur", onPointerEnd);
      clearHelloTimer();
      settlePending();
      lastIdRef.current = null;
      setReadiness(null);
    };
    // Los ayudantes de arriba solo tocan refs y setters estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFrame, markerKey, frameKey]);

  // Dibujar cuando el sandbox está listo y cambia algo de lo que recibe.
  useEffect(() => {
    if (!ready || !showFrame) return;
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    if (pendingIdRef.current !== null) {
      // El dibujo anterior no respondió: su documento puede estar atascado. No se le manda nada; se abandona
      // (sin temporizador ni marca) y se pide un elemento nuevo, que dibujará lo último tras su saludo.
      settlePending();
      lastIdRef.current = null;
      setFrame((current) => ({ key: current.key + 1, runToken: current.runToken }));
      return;
    }
    const id = nextDrawId();
    lastIdRef.current = id;
    clearDrawTimer();
    pendingIdRef.current = id;
    writeMarker(markerKey);
    onStateRef.current({ phase: "loading" });
    try {
      target.postMessage(buildDrawMessage({ id, code, rows: preparedRows, columns, totalRows, legend }), "*");
    } catch (err) {
      settlePending();
      lastIdRef.current = null;
      onStateRef.current({ phase: "error", error: { kind: "data", message: String((err as Error)?.message ?? err) } });
      return;
    }
    drawTimerRef.current = window.setTimeout(() => {
      drawTimerRef.current = null;
      if (pendingIdRef.current !== id) return;
      settlePending();
      lastIdRef.current = null;
      setStopped(true);
      onStateRef.current({ phase: "error", error: { kind: "timeout", message: `No answer after ${CODE_CHART_TIMEOUT_MS} ms` } });
    }, CODE_CHART_TIMEOUT_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, showFrame, code, preparedRows, columns, totalRows, legend, markerKey]);

  // Cargas de cada elemento iframe. El src no cambia, así que solo la primera es el sandbox: una carga
  // posterior es un documento al que el código navegó (mismo origen opaco). Ese documento nunca recibe el
  // saludo ni datos; el iframe se desmonta hasta que cambie runToken, y al volver es un elemento nuevo.
  const loadsRef = useRef<{ element: HTMLIFrameElement | null; count: number }>({ element: null, count: 0 });

  const onLoad = (event: React.SyntheticEvent<HTMLIFrameElement>) => {
    const element = event.currentTarget;
    // Solo el elemento montado ahora; uno reemplazado ya no cuenta.
    if (element !== iframeRef.current) return;
    setReadiness(null);
    const loads = loadsRef.current;
    if (loads.element !== element) {
      loads.element = element;
      loads.count = 0;
    }
    loads.count += 1;
    if (loads.count > 1) {
      clearHelloTimer();
      settlePending();
      lastIdRef.current = null;
      setStopped(true);
      onStateRef.current({
        phase: "error",
        error: { kind: "environment", message: "The chart sandbox navigated to another document" },
      });
      return;
    }
    try {
      element.contentWindow?.postMessage(buildHelloMessage(), "*");
    } catch {
      // Si no se puede saludar, el plazo del saludo informa el error.
    }
  };

  if (!showFrame) return null;
  return (
    <iframe
      key={frameKey}
      ref={iframeRef}
      src={SANDBOX_URL}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      title={title}
      aria-describedby={describedBy}
      className={className}
      onLoad={onLoad}
    />
  );
}
