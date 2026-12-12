"use client";

// Muestra una gráfica con código dentro del sandbox (public/chart-sandbox/) y habla con él por postMessage.
// La app nunca inserta marcado que venga del sandbox: solo recibe códigos y textos que pasan como cadenas.
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ColumnInfo } from "@/types/nodes";
import {
  SANDBOX_URL,
  buildDrawMessage,
  buildHelloMessage,
  parseSandboxMessage,
  prepareRows,
  type PrepareRowsOptions,
  type SandboxErrorClass,
} from "./sandboxProtocol";
import { isSandboxQuarantined, quarantineSandbox, subscribeSandboxQuarantine } from "./sandboxQuarantine";

export type CodeChartError = {
  kind: "syntax" | "runtime" | "no-element" | "retired-helper" | "environment" | "timeout" | "data";
  message: string;
  line?: number;
  name?: string;
};

/**
 * `hasDrawing`: el elemento iframe montado ahora tiene una gráfica en pantalla (respondió «dibujada» y después no
 * respondió un error que vacía el sandbox). Un error de sintaxis no toca el documento: el dibujo anterior sigue ahí.
 */
export type CodeChartState =
  | { phase: "loading"; hasDrawing: boolean }
  /** `reduction` (0.4 to 1) and `invalidMeasures` (0 to 1000): what the frame measured, only when it sent them in range. */
  | { phase: "drawn"; warnings: string[]; reduction?: number; invalidMeasures?: number }
  | { phase: "error"; error: CodeChartError; hasDrawing: boolean }
  | { phase: "paused" }
  /** El sandbox está en cuarentena (ver sandboxQuarantine.ts): sin iframe; vuelve a dibujar al terminar. */
  | { phase: "restarting" };

interface Props {
  nodeId: string;
  code: string;
  rows: Record<string, unknown>[];
  columns: ColumnInfo[];
  /** Ver PrepareRowsOptions. Sin valor: la conversión de fechas de siempre. */
  temporalText?: PrepareRowsOptions["temporalText"];
  totalRows: number;
  /** Nombre accesible del iframe. */
  title: string;
  className?: string;
  /** Cuando cambia: sale de "paused", de "timeout" o de "environment" y vuelve a dibujar en un documento nuevo. */
  runToken: number;
  onState: (state: CodeChartState) => void;
}

/** Tiempo máximo para el saludo y para cada dibujo. */
export const CODE_CHART_TIMEOUT_MS = 8000;
/** Un dibujo abandonado que llevaba esto o más sin respuesta deja el documento por atascado: cuarentena. */
export const STUCK_DRAW_MS = 1500;
/** Plazo para la «lista» del elemento que reemplaza a uno abandonado con un dibujo más reciente. */
export const REPLACEMENT_HANDSHAKE_MS = 2500;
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
  temporalText,
  totalRows,
  title,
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
  /** Cuarentena de toda la página: nadie monta un iframe aislado mientras dura. */
  const quarantined = useSyncExternalStore(subscribeSandboxQuarantine, isSandboxQuarantined, () => false);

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
  /** id del dibujo que espera respuesta (con marca y temporizador) y cuándo se mandó. */
  const pendingIdRef = useRef<string | null>(null);
  const pendingSinceRef = useRef(0);
  /**
   * El elemento anterior se quitó con un dibujo sin respuesta que se mandó en este instante. Lo escriben la
   * limpieza del efecto del elemento (runToken nuevo: en el mismo commit) o el efecto de dibujo (antes de pedir un
   * elemento nuevo), y lo lee y borra siempre la siguiente pasada del efecto del elemento.
   */
  const abandonedSinceRef = useRef<number | null>(null);
  /** id del último dibujo enviado: el sandbox lo reutiliza al redibujar por cambio de tamaño. */
  const lastIdRef = useRef<string | null>(null);
  const drawTimerRef = useRef<number | null>(null);
  const helloTimerRef = useRef<number | null>(null);
  /** Plazo de la «lista» de un elemento que reemplaza a uno abandonado (REPLACEMENT_HANDSHAKE_MS). */
  const replacementTimerRef = useRef<number | null>(null);
  /** El elemento montado ahora tiene una gráfica en pantalla. Vuelve a false al quitar o reemplazar el elemento. */
  const hasDrawingRef = useRef(false);
  /**
   * Mientras el último dibujo es un error de sintaxis: ese error y el id del último dibujo que compiló. El sandbox
   * sigue redibujando ese código al cambiar de tamaño y responde con su id (ver S4 en runtime.js).
   */
  const syntaxErrorRef = useRef<CodeChartError | null>(null);
  const compiledIdRef = useRef<string | null>(null);

  const preparedRows = useMemo(() => prepareRows(rows, columns, { temporalText }), [rows, columns, temporalText]);
  const showFrame = !paused && !stopped && !quarantined;
  const restarting = !paused && !stopped && quarantined;

  const clearDrawTimer = () => {
    if (drawTimerRef.current !== null) window.clearTimeout(drawTimerRef.current);
    drawTimerRef.current = null;
  };
  const clearHandshakeTimers = () => {
    if (helloTimerRef.current !== null) window.clearTimeout(helloTimerRef.current);
    helloTimerRef.current = null;
    if (replacementTimerRef.current !== null) window.clearTimeout(replacementTimerRef.current);
    replacementTimerRef.current = null;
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

  useEffect(() => {
    if (restarting) onStateRef.current({ phase: "restarting" });
  }, [restarting]);

  // Mientras un elemento iframe está montado: saludo con plazo, escucha de mensajes y guarda del puntero. Al
  // cambiar de elemento, la limpieza abandona el dibujo que esperaba respuesta (temporizador y marca).
  useEffect(() => {
    // Un dibujo abandonado al quitar el elemento anterior (runToken o datos nuevos con un dibujo sin respuesta).
    // Si el elemento no vuelve (cuarentena, pausa, corte), no cuenta: la cuarentena ya es la respuesta.
    const abandonedSince = abandonedSinceRef.current;
    abandonedSinceRef.current = null;
    // `showFrame` es del render: otra superficie pudo empezar la cuarentena antes en esta misma pasada de efectos.
    // Al terminar, `showFrame` cambia y este efecto vuelve a correr.
    if (!showFrame || isSandboxQuarantined()) return undefined;
    if (abandonedSince !== null && Date.now() - abandonedSince >= STUCK_DRAW_MS) {
      // El documento anterior quedó atascado y el proceso compartido con él: ningún elemento nuevo contestaría.
      // La cuarentena quita este elemento antes de que cargue; al terminar se monta otro y dibuja.
      quarantineSandbox();
      return undefined;
    }
    const elementKey = frameKey;
    onStateRef.current({ phase: "loading", hasDrawing: hasDrawingRef.current });
    helloTimerRef.current = window.setTimeout(() => {
      helloTimerRef.current = null;
      if (readyRef.current) return;
      // Sin saludo no hay sandbox utilizable: se desmonta el iframe (una «lista» tardía ya no llega a nadie),
      // la cuarentena deja que el navegador termine el proceso atascado y se intenta con uno nuevo cuando
      // cambie runToken.
      setStopped(true);
      onStateRef.current({
        phase: "error",
        error: { kind: "environment", message: "The chart sandbox did not answer" },
        hasDrawing: false,
      });
      quarantineSandbox();
    }, CODE_CHART_TIMEOUT_MS);
    if (abandonedSince !== null) {
      // El dibujo abandonado era reciente: puede que el documento solo estuviera ocupado. Si el elemento nuevo
      // tampoco saluda pronto, el proceso está atascado: cuarentena (esta gráfica no se detiene, reinicia).
      replacementTimerRef.current = window.setTimeout(() => {
        replacementTimerRef.current = null;
        if (!readyRef.current) quarantineSandbox();
      }, REPLACEMENT_HANDSHAKE_MS);
    }

    const onMessage = (event: MessageEvent) => {
      const iframe = iframeRef.current;
      if (!iframe || event.source !== iframe.contentWindow || event.origin !== "null") return;
      const message = parseSandboxMessage(event.data);
      if (!message) return;
      switch (message.tipo) {
        case "lista":
          clearHandshakeTimers();
          setReadiness(elementKey);
          return;
        case "dibujada":
        case "error": {
          if (message.id === null) return;
          if (message.id !== lastIdRef.current) {
            // Redibujo por cambio de tamaño del último código que compiló mientras sigue el error de sintaxis: el
            // error no cambia, pero el dibujo pudo quedar vacío (o volver).
            const syntaxError = syntaxErrorRef.current;
            if (syntaxError === null || pendingIdRef.current !== null || message.id !== compiledIdRef.current) return;
            hasDrawingRef.current = message.tipo === "dibujada";
            onStateRef.current({ phase: "error", error: syntaxError, hasDrawing: hasDrawingRef.current });
            return;
          }
          settlePending();
          if (message.tipo === "dibujada") {
            hasDrawingRef.current = true;
            syntaxErrorRef.current = null;
            compiledIdRef.current = message.id;
            onStateRef.current({
              phase: "drawn",
              warnings: message.avisos,
              ...(message.reduccion !== undefined ? { reduction: message.reduccion } : {}),
              ...(message.medidasInvalidas !== undefined ? { invalidMeasures: message.medidasInvalidas } : {}),
            });
          } else {
            const error: CodeChartError = { kind: ERROR_KINDS[message.clase], message: message.mensaje };
            if (message.linea !== undefined) error.line = message.linea;
            if (message.nombre !== undefined) error.name = message.nombre;
            // Con un error de sintaxis el sandbox no tocó el documento; con cualquier otro lo dejó vacío.
            if (error.kind === "syntax") {
              syntaxErrorRef.current = error;
            } else {
              hasDrawingRef.current = false;
              syntaxErrorRef.current = null;
              compiledIdRef.current = message.id;
            }
            onStateRef.current({ phase: "error", error, hasDrawing: error.kind === "syntax" && hasDrawingRef.current });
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
      clearHandshakeTimers();
      if (pendingIdRef.current !== null) abandonedSinceRef.current = pendingSinceRef.current;
      settlePending();
      lastIdRef.current = null;
      hasDrawingRef.current = false;
      syntaxErrorRef.current = null;
      compiledIdRef.current = null;
      setReadiness(null);
    };
    // Los ayudantes de arriba solo tocan refs y setters estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFrame, markerKey, frameKey]);

  // Dibujar cuando el sandbox está listo y cambia algo de lo que recibe.
  useEffect(() => {
    // Igual que arriba: nada al iframe de un proceso que otra superficie acaba de dar por atascado.
    if (!ready || !showFrame || isSandboxQuarantined()) return;
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    if (pendingIdRef.current !== null) {
      // El dibujo anterior no respondió: su documento puede estar atascado. No se le manda nada; se abandona
      // (sin temporizador ni marca). Si llevaba STUCK_DRAW_MS o más, el proceso se da por atascado y empieza la
      // cuarentena (sin elemento nuevo hasta que termine). Si no, se pide un elemento nuevo, que dibujará lo
      // último tras su saludo y tiene REPLACEMENT_HANDSHAKE_MS para darlo.
      const since = pendingSinceRef.current;
      settlePending();
      lastIdRef.current = null;
      if (Date.now() - since >= STUCK_DRAW_MS) {
        quarantineSandbox();
        return;
      }
      abandonedSinceRef.current = since;
      setFrame((current) => ({ key: current.key + 1, runToken: current.runToken }));
      return;
    }
    const id = nextDrawId();
    lastIdRef.current = id;
    syntaxErrorRef.current = null;
    clearDrawTimer();
    pendingIdRef.current = id;
    pendingSinceRef.current = Date.now();
    writeMarker(markerKey);
    onStateRef.current({ phase: "loading", hasDrawing: hasDrawingRef.current });
    try {
      target.postMessage(buildDrawMessage({ id, code, rows: preparedRows, columns, totalRows }), "*");
    } catch (err) {
      settlePending();
      lastIdRef.current = null;
      onStateRef.current({
        phase: "error",
        error: { kind: "data", message: String((err as Error)?.message ?? err) },
        hasDrawing: false,
      });
      return;
    }
    drawTimerRef.current = window.setTimeout(() => {
      drawTimerRef.current = null;
      if (pendingIdRef.current !== id) return;
      settlePending();
      lastIdRef.current = null;
      // Esta gráfica queda detenida (solo vuelve con runToken), así que la cuarentena que empieza no la hace
      // dibujar otra vez el mismo código: las demás de la página reinician.
      setStopped(true);
      hasDrawingRef.current = false;
      onStateRef.current({
        phase: "error",
        error: { kind: "timeout", message: `No answer after ${CODE_CHART_TIMEOUT_MS} ms` },
        hasDrawing: false,
      });
      quarantineSandbox();
    }, CODE_CHART_TIMEOUT_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, showFrame, code, preparedRows, columns, totalRows, markerKey]);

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
      clearHandshakeTimers();
      settlePending();
      lastIdRef.current = null;
      setStopped(true);
      hasDrawingRef.current = false;
      onStateRef.current({
        phase: "error",
        error: { kind: "environment", message: "The chart sandbox navigated to another document" },
        hasDrawing: false,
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
      className={className}
      // The frame fills a box that clips (overflow-hidden): the keyboard focus ring goes inside, so it is seen.
      style={{ outlineOffset: "calc(var(--vt-focus-width) * -1)" }}
      onLoad={onLoad}
    />
  );
}
