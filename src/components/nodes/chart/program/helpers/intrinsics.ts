import { ascending, group, max, mean, median, min, rollup, sum } from "d3";
import {
  computeCategoricalYMargin,
  computeMaxGroupSum,
  computeYMargin,
  detectsHighVariance,
  getCompactAxisMargin,
  getMarginBottomForLabels,
  getOrdinalTickSpacing,
  getXTickRotation,
  sampleOrdinalTicks,
  shouldShowInlineCategoricalLegend,
} from "@/lib/chartBarUtils";
import {
  buildDateTickFormat,
  buildGridCartogramData,
  ChartSetupError,
  coerceTemporalColumns,
  formatAxisTickValue,
  formatGridCartogramValue,
  isGridRatioDomain,
  parseIsoDateValue,
} from "../../chartUtils";
import type { HelperName } from "./catalog";

/**
 * TypeScript twins of the helpers. The interpreter (the page) calls these; the sandbox runs the JavaScript
 * text of sources.ts. Where an original TypeScript function exists, the twin calls it.
 */

type Row = Record<string, unknown>;
type Reducer = "sum" | "mean" | "median" | "min" | "max";
type Cell = { x: number; y: number; valor: number; etiqueta: string | null };

const REDUCERS: Record<Reducer, (values: Iterable<never>) => unknown> = {
  sum: sum as never,
  mean: mean as never,
  median: median as never,
  min: min as never,
  max: max as never,
};

function reducerOf(name: string): (values: Iterable<never>) => unknown {
  if (!Object.prototype.hasOwnProperty.call(REDUCERS, name)) {
    throw new Error("unknown reducer");
  }
  return REDUCERS[name as Reducer];
}

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined;
}

function columna(filas: Row[], nombre: string): unknown[] {
  return filas.map((fila) => fila[nombre]);
}

function unicos(valores: unknown[]): unknown[] {
  return [...new Set(valores)];
}

function fechasComoTexto(filas: Row[], nombres: string[]): Row[] {
  return filas.map((fila) => {
    let copia: Row | null = null;
    for (const nombre of nombres) {
      const v = fila[nombre];
      if (v instanceof Date && !Number.isNaN(v.getTime())) {
        copia = copia ?? { ...fila };
        copia[nombre] = v.toISOString();
      }
    }
    return copia ?? fila;
  });
}

function conFechas(filas: Row[], nombre: string): Row[] {
  return coerceTemporalColumns(filas, [], [nombre]);
}

function leerFechaIso(valor: unknown): Date | null {
  return parseIsoDateValue(valor);
}

function giroAutomatico(valores: unknown[]): number {
  return getXTickRotation(new Set(valores).size);
}

function margenParaCifras(valores: unknown[]): number {
  return computeYMargin(valores);
}

function margenParaCifraCompacta(cifra: number): number {
  return getCompactAxisMargin(cifra, 36);
}

function margenParaNombres(valores: unknown[]): number {
  return computeCategoricalYMargin([...new Set(valores.map((v) => String(v ?? "")))]);
}

function margenParaEtiquetas(valores: unknown[], giro: number): number {
  return getMarginBottomForLabels([...new Set(valores.map((v) => String(v)))], giro);
}

function etiquetasQueCaben(
  valores: unknown[],
  espacio: number,
  giro: number,
  orden?: unknown[],
): unknown[] | undefined {
  const presentes = valores.filter(isPresent);
  if (presentes.length === 0) return undefined;
  if (!presentes.every((v) => typeof v === "string")) return undefined;
  const lista = orden
    ? orden.filter(isPresent)
    : [...new Set(presentes)].sort((a, b) =>
        String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0,
      );
  return sampleOrdinalTicks(lista, espacio, getOrdinalTickSpacing(lista.map(String), giro));
}

function formatoDeNumeros(nombre: string, valores: unknown[]): ((v: number) => unknown) | undefined {
  if (formatAxisTickValue(0, nombre, valores) === undefined) return undefined;
  return (v) => formatAxisTickValue(v, nombre, valores) ?? v;
}

function formatoDeFechas(valores: unknown[]): ((v: Date) => string) | undefined {
  return buildDateTickFormat(valores);
}

function formatoDeEje(nombre: string, valores: unknown[]): ((v: never) => unknown) | undefined {
  if (valores.some((v) => v instanceof Date)) return formatoDeFechas(valores) as (v: never) => unknown;
  return formatoDeNumeros(nombre, valores) as ((v: never) => unknown) | undefined;
}

function formatoDeCifra(valor: number, nombre: string, valores: unknown[]): string | undefined {
  return formatAxisTickValue(valor, nombre, valores);
}

function mostrarLeyenda(valores: unknown[]): boolean {
  return shouldShowInlineCategoricalLegend(valores, 8);
}

function sumasPorCategoria(filas: Row[], categoria: string, valor: string): number[] {
  const sumas = new Map<string, number>();
  for (const fila of filas) {
    const clave = String(fila[categoria]);
    const bruto = fila[valor];
    const v = typeof bruto === "number" ? bruto : Number(bruto);
    sumas.set(clave, (sumas.get(clave) ?? 0) + (Number.isFinite(v) ? v : 0));
  }
  return [...sumas.values()];
}

function mayorSuma(filas: Row[], categoria: string, valor: string): number {
  return computeMaxGroupSum(filas, categoria, valor);
}

function varianzaAlta(valores: number[]): boolean {
  return detectsHighVariance(valores);
}

function resumirValores(cifras: number[], reductor: string): unknown {
  if (reductor === "sum" || reductor === "mean") {
    let total = 0;
    for (const v of cifras) total += v;
    if (reductor === "sum") return total;
    return total / Math.max(cifras.length, 1);
  }
  return reducerOf(reductor)(cifras as Iterable<never>);
}

function resumirPorCategoria(
  filas: Row[],
  categoria: string,
  valor: string,
  reductor: string,
  grupo?: string,
): { categoria: string; valor: unknown; grupo?: string }[] {
  const resumen = new Map<string, { categoria: string; grupo: string | undefined; cifras: number[] }>();
  for (const fila of filas) {
    const clave = fila[categoria];
    const bruto = fila[valor];
    const v = typeof bruto === "number" ? bruto : Number(bruto);
    if (clave === undefined || clave === null) continue;
    if (bruto === undefined || bruto === null || (typeof bruto === "string" && bruto.trim() === "")) continue;
    if (!Number.isFinite(v)) continue;
    const g = grupo && fila[grupo] !== undefined && fila[grupo] !== null ? String(fila[grupo]) : undefined;
    const llave = String(clave) + "__" + (g ?? "");
    const actual = resumen.get(llave) ?? { categoria: String(clave), grupo: g, cifras: [] };
    actual.cifras.push(v);
    resumen.set(llave, actual);
  }
  return [...resumen.values()].map((r) => ({
    categoria: r.categoria,
    valor: resumirValores(r.cifras, reductor),
    ...(r.grupo ? { grupo: r.grupo } : {}),
  }));
}

function celdasDelCartograma(
  filas: Row[],
  columnaX: string,
  columnaY: string,
  valor: string,
  etiqueta?: string,
): Cell[] {
  const celdas = buildGridCartogramData(filas, columnaX, columnaY, valor, etiqueta).map((c) => ({
    x: c.gridX,
    y: c.gridY,
    valor: c.value,
    etiqueta: c.label,
  }));
  if (celdas.length === 0) throw new ChartSetupError("grid-columns-invalid");
  return celdas;
}

function esRazon(celdas: Cell[]): boolean {
  return isGridRatioDomain(celdas.map((c) => c.valor));
}

function formatoDeCelda(valor: number, razon: boolean): string {
  return formatGridCartogramValue(valor, razon);
}

function textoDeCelda(razon: boolean): (celda: Cell) => string {
  return (celda) => formatoDeCelda(celda.valor, razon);
}

function tituloDeCelda(razon: boolean): (celda: Cell) => string {
  return (celda) =>
    celda.etiqueta
      ? celda.etiqueta + ": " + formatoDeCelda(celda.valor, razon)
      : "(" + celda.x + ", " + celda.y + "): " + formatoDeCelda(celda.valor, razon);
}

function reducir(valores: unknown, reductor: string): unknown {
  return reducerOf(reductor)(valores as Iterable<never>);
}

function ordenPorValor(
  filas: Row[],
  categoria: string,
  valor: string,
  reductor: string,
  sentido: string,
  color?: string,
): unknown[] {
  const conValor: [unknown, number][] = [];
  const sinValor: [unknown, number][] = [];
  const vacias: unknown[] = [];
  const grupos = group(filas, (fila) => fila[categoria]);
  for (const [clave, grupo] of grupos) {
    if (clave === null || clave === undefined) {
      vacias.push(clave);
      continue;
    }
    const total = (
      color
        ? sum(
            rollup(
              grupo,
              (g) => reducir(columna(g, valor), reductor),
              (fila) => fila[color],
            ).values() as Iterable<number>,
          )
        : reducir(columna(grupo, valor), reductor)
    ) as number;
    (Number.isFinite(total) ? conValor : sinValor).push([clave, total]);
  }
  const porClave = (a: [unknown, number], b: [unknown, number]) => ascending(a[0] as never, b[0] as never);
  conValor.sort((a, b) => (sentido === "desc" ? b[1] - a[1] : a[1] - b[1]) || porClave(a, b));
  sinValor.sort(porClave);
  const claves = [...conValor, ...sinValor].map(([clave]) => clave);
  return claves.concat(vacias);
}

function formatoDeValor(nombre: string, valores: unknown[]): (v: number) => string {
  const delEje = formatoDeNumeros(nombre, valores);
  if (delEje) return (v) => String(delEje(v));
  const formato = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return (v) => formato.format(v);
}

function textoDelValor(reductor: string, formato: (v: never) => unknown): (grupo: unknown) => unknown {
  return (grupo) => formato(reducir(grupo, reductor) as never);
}

function textoDelPunto(formato: (v: never) => unknown): (punto: { valor: unknown }) => unknown {
  return (punto) => formato(punto.valor as never);
}

const COMPACT_LEGEND_RULES = [
  ":where(.plot-d6a7b5-swatches) { font-size: 9px !important; line-height: 1.05; margin-bottom: 0.35em !important; }",
  ":where(.plot-d6a7b5-swatches-wrap) { align-items: flex-start !important; min-height: 22px !important; gap: 4px 6px; max-width: 100%; justify-content: flex-start !important; }",
  ":where(.plot-d6a7b5-swatches-wrap .plot-d6a7b5-swatch) { margin-right: 0 !important; max-width: 180px; white-space: normal; overflow: visible; text-overflow: clip; line-height: 1.15; }",
  ":where(.plot-d6a7b5-swatch > svg) { width: 10px; height: 10px; margin-right: 0.35em !important; flex: none; }",
];

/**
 * Page twin: only inserts the compact legend CSS. The page's white container and `--foreground` already give
 * the colour and the background, which the JavaScript twin sets itself (the one documented asymmetry).
 */
function comoEnCrearGrafica<T extends HTMLElement | SVGSVGElement>(grafica: T): T {
  const leyenda = grafica.querySelector(".plot-d6a7b5-swatches-wrap");
  const primerEstilo = grafica.querySelector("style");
  if (leyenda && primerEstilo) {
    const compacta = document.createElement("style");
    compacta.textContent = ["", ...COMPACT_LEGEND_RULES, ""].join("\n");
    primerEstilo.after(compacta);
  }
  return grafica;
}

export const INTRINSICS = {
  columna,
  unicos,
  fechasComoTexto,
  conFechas,
  leerFechaIso,
  giroAutomatico,
  margenParaCifras,
  margenParaCifraCompacta,
  margenParaNombres,
  margenParaEtiquetas,
  etiquetasQueCaben,
  formatoDeEje,
  formatoDeFechas,
  formatoDeNumeros,
  formatoDeCifra,
  mostrarLeyenda,
  sumasPorCategoria,
  mayorSuma,
  varianzaAlta,
  resumirPorCategoria,
  resumirValores,
  celdasDelCartograma,
  esRazon,
  formatoDeCelda,
  textoDeCelda,
  tituloDeCelda,
  ordenPorValor,
  reducir,
  formatoDeValor,
  textoDelValor,
  textoDelPunto,
  comoEnCrearGrafica,
} as const satisfies { readonly [K in HelperName]: (...args: never[]) => unknown };
