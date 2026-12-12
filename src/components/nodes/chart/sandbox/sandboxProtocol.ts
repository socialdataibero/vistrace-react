// Protocolo v1 entre la app y el sandbox de gráficas con código (public/chart-sandbox/runtime.js).
// Módulo puro: sin React ni catálogo de textos. Todo lo que llega del sandbox se valida y se recorta aquí.
import type { ColumnInfo } from "@/types/nodes";
import { isNumericType, parseIsoDateValue } from "../chartUtils";

export const SANDBOX_CHANNEL = "vistrace-grafica";
export const SANDBOX_VERSION = 1;
export const SANDBOX_URL = "/chart-sandbox/index.html";

export const SANDBOX_CAPS = {
  warnings: 20,
  warningText: 300,
  message: 2000,
  name: 60,
  maxLine: 100000,
  idLength: 100,
  coordinate: 10000,
  invalidMeasures: 1000,
} as const;

/** The shrink factor of a drawing (runtime.js REDUCCION_MINIMA to 1). */
export const MIN_REDUCTION = 0.4;

export type SandboxErrorClass = "sintaxis" | "ejecucion" | "sin-elemento" | "ayudante-retirado" | "entorno";

export interface HelloMessage {
  canal: typeof SANDBOX_CHANNEL;
  v: typeof SANDBOX_VERSION;
  tipo: "hola";
}

export interface DrawMessage {
  canal: typeof SANDBOX_CHANNEL;
  v: typeof SANDBOX_VERSION;
  tipo: "dibujar";
  id: string;
  codigo: string;
  datos: Record<string, unknown>[];
  columnas: { name: string; type: string }[];
  totalFilas: number;
}

export type SandboxMessage =
  | { tipo: "lista" }
  | { tipo: "dibujada"; id: string | null; avisos: string[]; reduccion?: number; medidasInvalidas?: number }
  | { tipo: "error"; id: string | null; clase: SandboxErrorClass; mensaje: string; linea?: number; nombre?: string }
  | {
      tipo: "rueda";
      deltaX: number | null;
      deltaY: number | null;
      deltaMode: number | null;
      ctrlKey: boolean;
      metaKey: boolean;
      x: number | null;
      y: number | null;
    }
  | { tipo: "clic" };

export function buildHelloMessage(): HelloMessage {
  return { canal: SANDBOX_CHANNEL, v: SANDBOX_VERSION, tipo: "hola" };
}

export function buildDrawMessage(input: {
  id: string;
  code: string;
  rows: Record<string, unknown>[];
  columns: ColumnInfo[];
  totalRows: number;
}): DrawMessage {
  return {
    canal: SANDBOX_CHANNEL,
    v: SANDBOX_VERSION,
    tipo: "dibujar",
    id: input.id,
    codigo: input.code,
    datos: input.rows,
    columnas: input.columns.map((column) => ({ name: String(column.name), type: String(column.type) })),
    totalFilas: Number.isFinite(input.totalRows) ? input.totalRows : input.rows.length,
  };
}

const ERROR_CLASSES: readonly SandboxErrorClass[] = ["sintaxis", "ejecucion", "sin-elemento", "ayudante-retirado", "entorno"];

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const capText = (value: unknown, max: number): string | undefined => (typeof value === "string" ? value.slice(0, max) : undefined);

function capId(value: unknown): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= SANDBOX_CAPS.idLength ? value : null;
}

function capNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(-SANDBOX_CAPS.coordinate, Math.min(SANDBOX_CAPS.coordinate, value));
}

/** Mensaje del sandbox validado y recortado, o null si no es del protocolo. */
export function parseSandboxMessage(data: unknown): SandboxMessage | null {
  if (!isPlainObject(data) || data.canal !== SANDBOX_CHANNEL || data.v !== SANDBOX_VERSION) return null;
  switch (data.tipo) {
    case "lista":
      return { tipo: "lista" };
    case "clic":
      return { tipo: "clic" };
    case "dibujada": {
      // Un campo `marco` (de versiones anteriores del sandbox) se ignora.
      const avisos = Array.isArray(data.avisos)
        ? data.avisos
            .filter((item): item is string => typeof item === "string")
            .slice(0, SANDBOX_CAPS.warnings)
            .map((item) => item.slice(0, SANDBOX_CAPS.warningText))
        : [];
      // Two numbers about the drawing, kept only when they are in range (the chart's code could send anything).
      const reduccion = data.reduccion;
      const medidasInvalidas = data.medidasInvalidas;
      return {
        tipo: "dibujada",
        id: capId(data.id),
        avisos,
        ...(typeof reduccion === "number" && Number.isFinite(reduccion) && reduccion >= MIN_REDUCTION && reduccion <= 1 ? { reduccion } : {}),
        ...(typeof medidasInvalidas === "number" && Number.isInteger(medidasInvalidas) && medidasInvalidas >= 0
          ? { medidasInvalidas: Math.min(medidasInvalidas, SANDBOX_CAPS.invalidMeasures) }
          : {}),
      };
    }
    case "error": {
      const clase = ERROR_CLASSES.includes(data.clase as SandboxErrorClass) ? (data.clase as SandboxErrorClass) : "ejecucion";
      const message: SandboxMessage = {
        tipo: "error",
        id: capId(data.id),
        clase,
        mensaje: capText(data.mensaje, SANDBOX_CAPS.message) ?? "",
      };
      if (typeof data.linea === "number" && Number.isInteger(data.linea) && data.linea >= 1 && data.linea <= SANDBOX_CAPS.maxLine) {
        message.linea = data.linea;
      }
      const nombre = capText(data.nombre, SANDBOX_CAPS.name);
      if (nombre) message.nombre = nombre;
      return message;
    }
    case "rueda":
      return {
        tipo: "rueda",
        deltaX: capNumber(data.deltaX),
        deltaY: capNumber(data.deltaY),
        deltaMode: capNumber(data.deltaMode),
        ctrlKey: data.ctrlKey === true,
        metaKey: data.metaKey === true,
        x: capNumber(data.x),
        y: capNumber(data.y),
      };
    default:
      return null;
  }
}

const PLAIN_DECIMAL = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?\s*$/;
export const isTemporalType = (type: string) => /^(date|timestamp)/i.test(type.trim());

const CANONICAL_DATE_JSON = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export interface PrepareRowsOptions {
  /**
   * Qué texto de columnas DATE o TIMESTAMP pasa a Date. "lenient" (por defecto): todo texto ISO que entienda
   * parseIsoDateValue. "canonical": solo el texto exacto de Date.toJSON() (lo que manda el servidor); cualquier otro
   * texto se queda como llegó. En "canonical" la decisión es por columna: si algún texto no es canónico, la columna
   * entera se queda como llegó (igual que la regla de todo o nada de coerceTemporalColumns), y tampoco se tocan las
   * columnas numéricas (bigint y texto decimal llegan como llegaron, que es lo que dibujaba el catálogo). El catálogo
   * usa "canonical"; «Crear gráfica desde código» usa "lenient".
   */
  temporalText?: "lenient" | "canonical";
}

/**
 * Qué texto de fechas recibe el código guardado de un paso del catálogo. Solo reconoce el código guardado en la forma
 * larga de antes (el que llama a `comoEnCrearGrafica(`): ese espera los datos como los dibuja la página
 * ("canonical"). El código limpio de hoy se escribe para la preparación de siempre del marco ("lenient") y no lleva
 * ninguna marca, así que corre con ella, igual que cualquier otro código guardado. Nada reemplaza esta función para
 * el código nuevo.
 */
export function temporalTextForSavedCode(code: string): NonNullable<PrepareRowsOptions["temporalText"]> {
  return /\bcomoEnCrearGrafica\s*\(/.test(code) ? "canonical" : "lenient";
}

/**
 * Filas listas para el código: en columnas numéricas, bigint y texto decimal pasan a Number; en columnas DATE o
 * TIMESTAMP, el texto ISO pasa a Date (ver `temporalText`). Devuelve el mismo arreglo si nada cambia y nunca modifica
 * la entrada.
 */
export function prepareRows(rows: Record<string, unknown>[], columns: ColumnInfo[], options: PrepareRowsOptions = {}): Record<string, unknown>[] {
  const canonicalOnly = options.temporalText === "canonical";
  const numeric = canonicalOnly ? [] : columns.filter((column) => isNumericType(String(column.type))).map((column) => column.name);
  const temporal = columns.filter((column) => !isNumericType(String(column.type)) && isTemporalType(String(column.type))).map((column) => column.name);
  if (numeric.length === 0 && temporal.length === 0) return rows;

  const wholeTemporal = canonicalOnly ? temporal.filter((key) => rows.every((row) => {
    const value = row[key];
    return typeof value !== "string" || (CANONICAL_DATE_JSON.test(value) && parseIsoDateValue(value) !== null);
  })) : temporal;
  if (numeric.length === 0 && wholeTemporal.length === 0) return rows;

  let changed = false;
  const next = rows.map((row) => {
    const updates: [string, unknown][] = [];
    for (const key of numeric) {
      const value = row[key];
      if (typeof value === "bigint") updates.push([key, Number(value)]);
      else if (typeof value === "string" && PLAIN_DECIMAL.test(value)) updates.push([key, Number(value)]);
    }
    for (const key of wholeTemporal) {
      const value = row[key];
      if (typeof value !== "string") continue;
      const parsed = parseIsoDateValue(value);
      if (parsed) updates.push([key, parsed]);
    }
    if (updates.length === 0) return row;
    changed = true;
    return { ...row, ...Object.fromEntries(updates) };
  });
  return changed ? next : rows;
}
