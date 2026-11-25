/**
 * Loader of the chart sandbox runtime (public/chart-sandbox/runtime.js) for tests that compare what the sandbox draws
 * with what the page draws. It is a copy of the loader of sandboxRuntime.test.ts: the two files are evaluated as text
 * with Plot, d3 (+ d3-sankey) and topojson as globals, and the runtime is driven through its test hook.
 * It lives outside the chart folder on purpose: the in-page code scan does not apply here.
 */
import fs from "node:fs";
import path from "node:path";
import * as Plot from "@observablehq/plot";
import * as d3Base from "d3";
import * as d3Sankey from "d3-sankey";
import * as topojson from "topojson-client";

const SANDBOX_DIR = path.resolve(process.cwd(), "public/chart-sandbox");

export interface SandboxAnswer {
  canal: string;
  v: number;
  tipo: string;
  id?: string;
  avisos?: string[];
  clase?: string;
  mensaje?: string;
  linea?: number;
}

interface Gancho {
  procesar: (mensaje: unknown) => Promise<SandboxAnswer | null>;
  medir: () => { ancho: number; alto: number };
}

type SandboxGlobal = typeof globalThis & { Plot?: unknown; d3?: unknown; topojson?: unknown; __vtChartSandbox?: Gancho };

/** The six inline scripts of index.html (a short text each), present in the document when the runtime starts. */
const SCRIPTS = ["/* d3 */", "/* plot */", "/* d3-sankey */", "/* topojson */", "/* bloque-base */", "/* runtime */"];

export interface SandboxDrawRequest {
  codigo: string;
  datos: Record<string, unknown>[];
  columnas: { name: string; type: string }[];
  totalFilas: number;
  size: { width: number; height: number };
}

export interface SandboxDrawResult {
  answer: SandboxAnswer | null;
  /** `#grafica.innerHTML` after the draw. */
  html: string;
}

export interface ChartSandbox {
  draw: (request: SandboxDrawRequest) => Promise<SandboxDrawResult>;
  dispose: () => void;
}

export function installChartSandbox(): ChartSandbox {
  const g = globalThis as SandboxGlobal;
  const bloqueBase = fs.readFileSync(path.join(SANDBOX_DIR, "bloque-base.js"), "utf8");
  const runtime = fs.readFileSync(path.join(SANDBOX_DIR, "runtime.js"), "utf8");

  Object.assign(g, { Plot, d3: { ...d3Base, ...d3Sankey }, topojson });
  document.body.innerHTML = `<main id="grafica"></main>${SCRIPTS.map((texto) => `<script>${texto}</script>`).join("")}`;
  const cuerpoInicial = Array.from(document.body.childNodes);
  const cabeceraInicial = Array.from(document.head.childNodes);
  new Function(`${bloqueBase}\n;\n${runtime}`)();
  const gancho = g.__vtChartSandbox;
  if (!gancho) throw new Error("runtime did not install its test hook");

  let counter = 0;
  const draw = async (request: SandboxDrawRequest): Promise<SandboxDrawResult> => {
    // The shared test setup empties the body after every test: put the initial document back before each draw.
    document.head.replaceChildren(...cabeceraInicial);
    document.body.replaceChildren(...cuerpoInicial);
    const grafica = document.getElementById("grafica") as HTMLElement;
    grafica.replaceChildren();
    grafica.removeAttribute("style");
    gancho.medir = () => ({ ancho: request.size.width, alto: request.size.height });
    counter += 1;
    const answer = await gancho.procesar({
      canal: "vistrace-grafica",
      v: 1,
      tipo: "dibujar",
      id: `eq${counter}`,
      codigo: request.codigo,
      datos: request.datos,
      columnas: request.columnas,
      totalFilas: request.totalFilas,
    });
    return { answer, html: (document.getElementById("grafica") as HTMLElement).innerHTML };
  };

  const dispose = () => {
    for (const name of ["Plot", "d3", "topojson", "__vtChartSandbox"]) Reflect.deleteProperty(globalThis, name);
  };
  return { draw, dispose };
}
