/**
 * Pruebas del runtime del sandbox de gráficas (public/chart-sandbox/runtime.js) con el bloque base de la casa.
 * Se evalúan los dos archivos como texto dentro de una función, con Plot, d3 (+ d3-sankey) y topojson como
 * globales, y se maneja el runtime por su gancho de pruebas `globalThis.__vtChartSandbox`.
 */
import fs from "node:fs";
import path from "node:path";
import * as Plot from "@observablehq/plot";
import * as d3Base from "d3";
import * as d3Sankey from "d3-sankey";
import * as topojson from "topojson-client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { agrupadas, barras, cifra, lineas, sankeyRecipe } from "./fixtures/houseRecipes";

const SANDBOX_DIR = path.resolve(__dirname, "../../../../../public/chart-sandbox");
const BLOQUE_BASE = fs.readFileSync(path.join(SANDBOX_DIR, "bloque-base.js"), "utf8");
const RUNTIME = fs.readFileSync(path.join(SANDBOX_DIR, "runtime.js"), "utf8");

const APP_ORIGIN = "http://localhost:3000";

type Respuesta = {
  canal: string;
  v: number;
  tipo: string;
  id?: string;
  avisos?: string[];
  clase?: string;
  mensaje?: string;
  linea?: number;
  nombre?: string;
  reduccion?: number;
  medidasInvalidas?: number;
};

type Tamano = { ancho: number; alto: number };

interface Gancho {
  procesar: (mensaje: unknown) => Promise<Respuesta | null>;
  entorno: { padre: () => unknown; origen: () => string };
  medir: () => Tamano;
  medirContenido: () => Tamano;
  medirCaja: () => Tamano;
  medirSobrante: () => Tamano;
}

type Global = typeof globalThis & {
  Plot?: unknown;
  d3?: unknown;
  topojson?: unknown;
  __vtChartSandbox?: Gancho;
  __vtRan?: boolean;
};
const g = globalThis as Global;

function cargarRuntime(): Gancho {
  new Function(`${BLOQUE_BASE}\n;\n${RUNTIME}`)();
  const gancho = g.__vtChartSandbox;
  if (!gancho) throw new Error("runtime did not install its test hook");
  return gancho;
}

let gancho: Gancho;
let padreOriginal: () => unknown;
let origenOriginal: () => string;
let medirOriginal: () => Tamano;
let medirContenidoOriginal: () => Tamano;
let medirCajaOriginal: () => Tamano;
let medirSobranteOriginal: () => Tamano;
let n = 0;

function dibujar(codigo: string, datos: object[] = [], extra: Record<string, unknown> = {}) {
  n += 1;
  return {
    canal: "vistrace-grafica",
    v: 1,
    tipo: "dibujar",
    id: `d${n}`,
    codigo,
    datos,
    columnas: [],
    totalFilas: datos.length,
    ...extra,
  };
}

const grafica = () => document.getElementById("grafica") as HTMLElement;
const puntos = [
  { a: 1, b: 2 },
  { a: 2, b: 3 },
  { a: 3, b: 1 },
];
const DOT = 'Plot.dot(datos, { x: "a", y: "b" })';

async function dibujada(codigo: string, datos: object[] = puntos, extra: Record<string, unknown> = {}) {
  const respuesta = await gancho.procesar(dibujar(codigo, datos, extra));
  expect(respuesta, JSON.stringify(respuesta)).toMatchObject({ canal: "vistrace-grafica", v: 1, tipo: "dibujada" });
  return respuesta as Respuesta;
}

async function fallida(codigo: string, datos: object[] = puntos) {
  const respuesta = await gancho.procesar(dibujar(codigo, datos));
  expect(respuesta?.tipo, JSON.stringify(respuesta)).toBe("error");
  return respuesta as Respuesta;
}

function mensajeEntrante(data: unknown, source: unknown) {
  const evento = new Event("message");
  Object.defineProperty(evento, "data", { value: data });
  Object.defineProperty(evento, "source", { value: source });
  window.dispatchEvent(evento);
}

const esperarUnPoco = () => new Promise((resolve) => setTimeout(resolve, 30));

/** Los seis scripts en línea de index.html (aquí con un texto breve cada uno), en el documento cuando arranca el runtime. */
const SCRIPTS = ["/* d3 */", "/* plot */", "/* d3-sankey */", "/* topojson */", "/* bloque-base */", "/* runtime */"];
let cuerpoInicial: Node[];
let cabeceraInicial: Node[];

/** Los constructores de WebRTC: con ellos el código podría mandar las filas por UDP a una dirección suya. */
const WEBRTC = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel"];

beforeAll(() => {
  Object.assign(g, { Plot, d3: { ...d3Base, ...d3Sankey }, topojson });
  // jsdom no tiene WebRTC: se ponen como los pone el navegador (propiedades configurables de la ventana).
  for (const nombre of WEBRTC) {
    Object.defineProperty(globalThis, nombre, { value: class {}, writable: true, configurable: true, enumerable: false });
  }
  // Scripts puestos con innerHTML: nunca se ejecutan.
  document.body.innerHTML = `<main id="grafica"></main>${SCRIPTS.map((texto) => `<script>${texto}</script>`).join("")}`;
  cuerpoInicial = Array.from(document.body.childNodes);
  cabeceraInicial = Array.from(document.head.childNodes);
  gancho = cargarRuntime();
  padreOriginal = gancho.entorno.padre;
  origenOriginal = gancho.entorno.origen;
  medirOriginal = gancho.medir;
  medirContenidoOriginal = gancho.medirContenido;
  medirCajaOriginal = gancho.medirCaja;
  medirSobranteOriginal = gancho.medirSobrante;
});

afterAll(() => {
  for (const name of ["Plot", "d3", "topojson", "__vtChartSandbox", ...WEBRTC]) Reflect.deleteProperty(globalThis, name);
});

describe("WebRTC", () => {
  it("el runtime quita los constructores de la ventana al arrancar", () => {
    for (const nombre of WEBRTC) expect(Object.prototype.hasOwnProperty.call(globalThis, nombre), nombre).toBe(false);
  });

  it("el código de la gráfica no los ve", async () => {
    const respuesta = await gancho.procesar(
      dibujar(`throw new Error([typeof RTCPeerConnection, typeof webkitRTCPeerConnection, typeof RTCDataChannel, typeof window.RTCPeerConnection].join(","))`),
    );
    expect(respuesta).toMatchObject({ tipo: "error", mensaje: "undefined,undefined,undefined,undefined" });
  });
});

beforeEach(() => {
  document.head.replaceChildren(...cabeceraInicial);
  document.body.replaceChildren(...cuerpoInicial);
  grafica().replaceChildren();
  grafica().removeAttribute("style");
  gancho.entorno.padre = padreOriginal;
  gancho.entorno.origen = origenOriginal;
  gancho.medir = () => ({ ancho: 640, alto: 400 });
  gancho.medirContenido = medirContenidoOriginal;
  gancho.medirCaja = medirCajaOriginal;
  gancho.medirSobrante = medirSobranteOriginal;
  delete g.__vtRan;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("arranque", () => {
  it("aplica el tema claro al documento", () => {
    expect(document.body.style.fontFamily).toContain("Inter");
    expect(document.body.style.background).not.toBe("");
  });

  it("mide el ancho de #grafica y el alto de la ventana menos el relleno", () => {
    expect(medirOriginal()).toEqual({ ancho: 1, alto: Math.max(1, Math.floor(window.innerHeight - 16)) });
  });

  it("fuera de un dibujo, mark.plot() se comporta como el original", () => {
    const figura = Plot.dot(puntos, { x: "a", y: "b" }).plot({ title: "Fuera" });
    expect(figura.textContent).toContain("Fuera");
  });
});

describe("recetas del catálogo de la casa", () => {
  it("barras: la figura se muestra entera, con su título, subtítulo y pie dentro; dibujada no trae marco", async () => {
    const respuesta = await dibujada(barras.code, barras.rows());
    const figura = grafica().firstElementChild as HTMLElement;
    expect(grafica().children).toHaveLength(1);
    expect(figura.tagName).toBe("FIGURE");
    expect(figura.querySelector("svg")).not.toBeNull();
    expect(grafica().querySelectorAll("rect").length).toBeGreaterThanOrEqual(5);
    const texto = figura.textContent ?? "";
    expect(texto).toContain("Asistencia escolar por grupo de edad");
    expect(texto).toContain("Mujeres · 2024 · Nacional");
    expect(figura.querySelector("figcaption")?.textContent).toMatch(/^INEGI, ENIGH 2024/);
    expect(respuesta).not.toHaveProperty("marco");
    expect(Object.keys(respuesta).sort()).toEqual(["avisos", "canal", "id", "medidasInvalidas", "reduccion", "tipo", "v"]);
    expect(respuesta.avisos).toEqual([]);
  });

  it("agrupadas: la leyenda se queda, y un campo leyenda en el mensaje se ignora", async () => {
    await dibujada(agrupadas.code, agrupadas.rows());
    expect(grafica().querySelector("[class*='-swatches']")).not.toBeNull();
    expect(grafica().textContent).toContain("Participación laboral por escolaridad");

    await dibujada(agrupadas.code, agrupadas.rows(), { leyenda: "oculta" });
    expect(grafica().querySelector("[class*='-swatches']")).not.toBeNull();
    await dibujada(agrupadas.code, agrupadas.rows(), { leyenda: 42 });
    expect(grafica().querySelector("[class*='-swatches']")).not.toBeNull();
  });

  it("cifra: una receta que devuelve un <div> se monta con su número", async () => {
    const filas = cifra.rows();
    const respuesta = await dibujada(cifra.code, filas);
    const ultimo = filas.at(-1)?.valor as number;
    const numero = `${ultimo.toLocaleString("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
    expect(grafica().firstElementChild?.tagName).toBe("DIV");
    expect(grafica().textContent).toContain(numero);
    expect(grafica().querySelector("svg")).not.toBeNull();
    expect(respuesta).not.toHaveProperty("marco");
  });

  it("lineas: dibuja las líneas", async () => {
    await dibujada(lineas.code, lineas.rows());
    expect(grafica().querySelectorAll("path").length).toBeGreaterThan(0);
    expect(grafica().querySelector("figure")?.textContent).toContain("Tasa de desocupación");
  });

  it.each([
    ["datos", "Gráfica con Observable Plot o con d3."],
    ["data", "Gráfica con Observable Plot."],
  ])("una receta inicial (expresión Plot.plot con %s, width y height) dibuja sus barras", async (nombreDatos, comentario) => {
    // Same shape as the starters of «Crear gráfica desde código» and of the «Código» tab (contract §3 and §4.6).
    const inicial = [
      `// ${comentario}`,
      "// Usa datos, width y height.",
      "Plot.plot({",
      "  width,",
      "  height,",
      "  marks: [",
      "    Plot.barY(",
      `      ${nombreDatos},`,
      '      Plot.groupX({ y: "sum" }, {',
      '        x: "categoria",',
      '        y: "valor",',
      '        fill: "#c0392b"',
      "      })",
      "    ),",
      '    Plot.ruleY([0], { stroke: "#999999" })',
      "  ]",
      "})",
    ].join("\n");
    const filas = [
      { categoria: "a", valor: 3 },
      { categoria: "a", valor: 2 },
      { categoria: "b", valor: 4 },
    ];
    const respuesta = await dibujada(inicial, filas);
    const svg = grafica().querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("640");
    expect(svg?.getAttribute("height")).toBe("400");
    expect(grafica().querySelectorAll("g[aria-label='bar'] rect").length).toBe(2);
    expect(respuesta.avisos).toEqual([]);
  });

  it("una receta con d3.sankey() dibuja sus nodos", async () => {
    await dibujada(sankeyRecipe.code, sankeyRecipe.rows());
    // Cuatro nodos: Primaria, Secundaria, Sin estudios y Media superior.
    expect(grafica().querySelectorAll("rect").length).toBe(4);
  });
});

describe("formas del código", () => {
  it("cuerpo con return", async () => {
    await dibujada(`const nada = 1;\nreturn Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().querySelector("svg")).not.toBeNull();
  });

  it("expresión suelta con width y height", async () => {
    await dibujada(`Plot.plot({ width, height, marks: [${DOT}] })`);
    const svg = grafica().querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("640");
    expect(svg?.getAttribute("height")).toBe("400");
  });

  it("cuerpo sin return cuya última sentencia llama a Plot.plot", async () => {
    await dibujada(`const marca = ${DOT};\nPlot.plot({ marks: [marca] });`);
    expect(grafica().querySelector("svg")).not.toBeNull();
  });

  it("función flecha: recibe (datos, ancho, alto)", async () => {
    await dibujada(`(filas, w, h) => Plot.plot({ width: w, height: h, marks: [Plot.dot(filas, { x: "a", y: "b" })] })`);
    const svg = grafica().querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("640");
    expect(svg?.getAttribute("height")).toBe("400");
    expect(grafica().querySelectorAll("circle").length).toBe(3);
  });

  it("expresión de función seguida de ;", async () => {
    await dibujada(`function (datos, width, height) {\n  return Plot.plot({ width, marks: [${DOT}] })\n};`);
    expect(grafica().querySelector("svg")?.getAttribute("width")).toBe("640");
  });

  it("comentarios // antes de function (", async () => {
    await dibujada(`// Mi receta\n// copiada del catálogo\nfunction (datos) {\n  return Plot.plot({ marks: [${DOT}] })\n}`);
    expect(grafica().querySelector("svg")).not.toBeNull();
  });

  it("mark.plot({ title }) pasa por la envoltura y su figura se muestra con su título", async () => {
    await dibujada(`${DOT}.plot({ title: "Mi título" });\n42`);
    expect(grafica().querySelector("figure")?.textContent).toContain("Mi título");
    expect(grafica().querySelector("svg")).not.toBeNull();
  });

  it("función async", async () => {
    await dibujada(`async function (datos) {\n  await null\n  return Plot.plot({ marks: [${DOT}] })\n}`);
    expect(grafica().querySelector("svg")).not.toBeNull();
  });

  it("una promesa devuelta", async () => {
    await dibujada(`return new Promise((listo) => setTimeout(() => listo(Plot.plot({ marks: [${DOT}] })), 5))`);
    expect(grafica().querySelector("svg")).not.toBeNull();
  });

  it("sin nada devuelto, se muestra el último Plot.plot del dibujo", async () => {
    await dibujada(
      `Plot.plot({ title: "Primero", marks: [${DOT}] });\nPlot.plot({ title: "Segundo", marks: [${DOT}] });`,
    );
    expect(grafica().children).toHaveLength(1);
    expect(grafica().textContent).toContain("Segundo");
    expect(grafica().textContent).not.toContain("Primero");
  });

  it("chart = Plot.plot({…}) (asignación de Observable) se dibuja como expresión", async () => {
    await dibujada(`chart = Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().querySelectorAll("circle").length).toBe(3);
  });

  it("function chart(datos) {…} con nombre se llama con (datos, ancho, alto)", async () => {
    await dibujada(`function chart(filas, w) {\n  return Plot.plot({ width: w, marks: [Plot.dot(filas, { x: "a", y: "b" })] })\n}`);
    expect(grafica().querySelector("svg")?.getAttribute("width")).toBe("640");
    expect(grafica().querySelectorAll("circle").length).toBe(3);
  });

  it("recibe columnas y totalFilas del mensaje", async () => {
    const respuesta = await gancho.procesar(
      dibujar(`bloque("p", "", columnas.map((c) => c.name + ":" + c.type).join(",") + "|" + totalFilas + "|" + datos.length + "|" + (data === datos))`, puntos, {
        columnas: [{ name: "a", type: "INTEGER" }, { name: "b", type: "DOUBLE" }],
        totalFilas: 5000,
      }),
    );
    expect(respuesta?.tipo).toBe("dibujada");
    expect(grafica().textContent).toBe("a:INTEGER,b:DOUBLE|5000|3|true");
  });
});

describe("nombres que el código puede volver a declarar", () => {
  it("cuerpo que redeclara datos y width", async () => {
    const respuesta = await gancho.procesar(
      dibujar(`const datos = data.slice(0, 2); const width = 300;\nreturn Plot.plot({ width, marks: [${DOT}] })`, puntos),
    );
    expect(respuesta?.mensaje ?? "").not.toMatch(/already been declared/);
    expect(respuesta?.tipo).toBe("dibujada");
    expect(grafica().querySelector("svg")?.getAttribute("width")).toBe("300");
    expect(grafica().querySelectorAll("circle").length).toBe(2);
  });
});

describe("errores", () => {
  it("error de sintaxis en una receta en forma de función: mensaje del intento como expresión, sin línea", async () => {
    const codigo = "function (datos) {\n  return Plot.plot({ marks: [ }\n}";
    let esperado = "";
    try {
      new Function(`return (\n${codigo}\n)`);
    } catch (err) {
      esperado = (err as Error).message;
    }
    const respuesta = await fallida(codigo);
    expect(respuesta.clase).toBe("sintaxis");
    expect(respuesta.mensaje).toBe(esperado);
    expect(respuesta.mensaje).not.toMatch(/require a function name/);
    expect(respuesta).not.toHaveProperty("linea");
  });

  it("error de sintaxis en un cuerpo: mensaje del intento como cuerpo", async () => {
    const codigo = "const x = 1;\nconst = 2";
    let esperado = "";
    try {
      new Function(`return (async function () {\n${codigo}\n}).call(this)`);
    } catch (err) {
      esperado = (err as Error).message;
    }
    const respuesta = await fallida(codigo);
    expect(respuesta.clase).toBe("sintaxis");
    expect(respuesta.mensaje).toBe(esperado);
  });

  it("un throw en la línea N de una receta en forma de función da linea N", async () => {
    document.body.innerHTML = '<main id="grafica"><p>antes</p></main>';
    const respuesta = await fallida('function (datos) {\n  const a = 1\n  throw new Error("boom")\n}');
    expect(respuesta).toMatchObject({ clase: "ejecucion", mensaje: "boom", linea: 3 });
    expect(grafica().childNodes.length).toBe(0);
  });

  it("un throw en la línea N de un cuerpo da linea N", async () => {
    const respuesta = await fallida('const a = 1\nconst b = 2\n\nthrow new Error("cuatro")');
    expect(respuesta).toMatchObject({ clase: "ejecucion", mensaje: "cuatro", linea: 4 });
  });

  it("un error en la primera línea de una expresión da linea 1", async () => {
    const respuesta = await fallida("Math.max(noExiste)");
    expect(respuesta).toMatchObject({ clase: "ejecucion", linea: 1 });
    expect(respuesta.mensaje).toMatch(/noExiste/);
  });

  it("si el motor atribuye el error a la envoltura (primer símbolo de la expresión), no manda línea", async () => {
    // V8 sitúa este ReferenceError en el `return (` de la envoltura, antes del código pegado.
    const respuesta = await fallida("noExiste.plot()");
    expect(respuesta.clase).toBe("ejecucion");
    expect(respuesta).not.toHaveProperty("linea");
  });

  it("lanzar algo que no es Error: mensaje como texto y sin línea", async () => {
    const respuesta = await fallida('throw "cadena"');
    expect(respuesta.clase).toBe("ejecucion");
    expect(respuesta.mensaje).toBe("cadena");
    expect(respuesta).not.toHaveProperty("linea");
  });

  it("devolver 42 sin gráfica da sin-elemento", async () => {
    const respuesta = await fallida("42");
    expect(respuesta.clase).toBe("sin-elemento");
    expect(grafica().childNodes.length).toBe(0);
  });

  it.each([
    ["geometryFeatures(datos)", "geometryFeatures"],
    ["waffleY(datos, {})", "waffleY"],
    ["sankey(datos)", "sankey"],
    ["return helpers.x", "helpers.x"],
  ])("%s da ayudante-retirado", async (codigo, nombre) => {
    const respuesta = await fallida(codigo);
    expect(respuesta).toMatchObject({ clase: "ayudante-retirado", nombre });
  });
});

describe("avisos de Plot", () => {
  let warnOriginal: typeof console.warn;
  beforeEach(() => {
    warnOriginal = console.warn;
  });
  afterEach(() => {
    console.warn = warnOriginal;
  });

  it("barras sobre fechas en texto: el aviso va en avisos y el ⚠ no queda en la gráfica", async () => {
    const espia = vi.fn();
    console.warn = espia;
    const filas = [
      { fecha: "2024-01-01", v: 1 },
      { fecha: "2024-02-01", v: 2 },
    ];
    const respuesta = await dibujada('Plot.plot({ marks: [Plot.barY(datos, { x: "fecha", y: "v" })] })', filas);
    expect(respuesta.avisos?.length).toBeGreaterThan(0);
    expect(respuesta.avisos?.[0]).toMatch(/strings that appear to be dates/);
    expect(grafica().querySelector("svg")).not.toBeNull();
    expect(grafica().textContent).not.toContain("⚠");
    expect(console.warn).toBe(espia);
    expect(espia).toHaveBeenCalled();
  });

  it("console.warn se restaura también cuando Plot.plot lanza", async () => {
    const espia = vi.fn();
    console.warn = espia;
    const respuesta = await fallida(`Plot.plot({ x: { type: "no-existe" }, marks: [${DOT}] })`);
    expect(respuesta.clase).toBe("ejecucion");
    expect(console.warn).toBe(espia);
  });
});

describe("dibujos que se reemplazan", () => {
  it("un dibujar nuevo reemplaza al que sigue esperando", async () => {
    const viejo = gancho.procesar(
      dibujar('async function () {\n  await new Promise((r) => setTimeout(r, 20))\n  return bloque("div", "", "VIEJA")\n}'),
    );
    const nuevo = gancho.procesar(dibujar('bloque("div", "", "NUEVA")'));
    expect(await nuevo).toMatchObject({ tipo: "dibujada" });
    expect(await viejo).toBeNull();
    expect(grafica().textContent).toBe("NUEVA");
  });

  it("un error del dibujo viejo tampoco se responde ni toca la gráfica", async () => {
    const viejo = gancho.procesar(
      dibujar('async function () {\n  await new Promise((r) => setTimeout(r, 20))\n  throw new Error("tarde")\n}'),
    );
    const nuevo = gancho.procesar(dibujar('bloque("div", "", "NUEVA")'));
    await nuevo;
    expect(await viejo).toBeNull();
    expect(grafica().textContent).toBe("NUEVA");
  });

  it("mark.plot() de un dibujo viejo que sigue esperando no se registra en el dibujo actual", async () => {
    const viejo = gancho.procesar(
      dibujar(
        `async function () {\n  await new Promise((r) => setTimeout(r, 10))\n  return ${DOT}.plot({ title: "DE-A" })\n}`,
        puntos,
      ),
    );
    const nuevo = gancho.procesar(
      dibujar("async function () {\n  await new Promise((r) => setTimeout(r, 30))\n  return 42\n}", puntos),
    );
    expect(await viejo).toBeNull();
    const respuesta = await nuevo;
    expect(respuesta, JSON.stringify(respuesta)).toMatchObject({ tipo: "error", clase: "sin-elemento" });
    expect(grafica().querySelector("svg")).toBeNull();
  });

  it("mark.plot() del dibujo actual sigue registrándose después de un await", async () => {
    await dibujada(
      `async function () {\n  await new Promise((r) => setTimeout(r, 5))\n  ${DOT}.plot({ title: "PROPIO" })\n}`,
    );
    expect(grafica().textContent).toContain("PROPIO");
  });

  it("procesar ignora mensajes que no son un dibujar válido", async () => {
    expect(await gancho.procesar({ canal: "vistrace-grafica", v: 1, tipo: "hola" })).toBeNull();
    expect(await gancho.procesar(null)).toBeNull();
  });
});

describe("transporte", () => {
  const CODIGO_BANDERA = `globalThis.__vtRan = true;\nreturn Plot.plot({ marks: [${DOT}] })`;
  let padre: { postMessage: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
  });

  it("con el origen de la app (no opaco) no ejecuta ni responde nada", async () => {
    gancho.entorno.origen = () => APP_ORIGIN;
    document.body.innerHTML = '<main id="grafica"><p id="marca">intacta</p></main>';
    mensajeEntrante({ canal: "vistrace-grafica", v: 1, tipo: "hola" }, padre);
    mensajeEntrante(dibujar(CODIGO_BANDERA, puntos), padre);
    await esperarUnPoco();
    expect(g.__vtRan).toBeUndefined();
    expect(padre.postMessage).not.toHaveBeenCalled();
    expect(document.getElementById("marca")).not.toBeNull();
  });

  it("con origen opaco y el padre como fuente: hola → lista y dibujar → dibujada", async () => {
    gancho.entorno.origen = () => "null";
    mensajeEntrante({ canal: "vistrace-grafica", v: 1, tipo: "hola" }, padre);
    expect(padre.postMessage).toHaveBeenCalledWith({ canal: "vistrace-grafica", v: 1, tipo: "lista" }, "*");

    const mensaje = dibujar(CODIGO_BANDERA, puntos);
    mensajeEntrante(mensaje, padre);
    await vi.waitFor(() => expect(padre.postMessage).toHaveBeenCalledTimes(2));
    expect(padre.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ canal: "vistrace-grafica", v: 1, tipo: "dibujada", id: mensaje.id }),
      "*",
    );
    expect(g.__vtRan).toBe(true);
  });

  it("ignora mensajes cuya fuente no es el padre", async () => {
    gancho.entorno.origen = () => "null";
    const otro = { postMessage: vi.fn() };
    mensajeEntrante({ canal: "vistrace-grafica", v: 1, tipo: "hola" }, otro);
    mensajeEntrante(dibujar(CODIGO_BANDERA, puntos), otro);
    mensajeEntrante(dibujar(CODIGO_BANDERA, puntos), null);
    await esperarUnPoco();
    expect(g.__vtRan).toBeUndefined();
    expect(padre.postMessage).not.toHaveBeenCalled();
    expect(otro.postMessage).not.toHaveBeenCalled();
  });

  it("no hace nada si no tiene un padre real (el padre es la propia ventana)", async () => {
    gancho.entorno.origen = () => "null";
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => {});
    gancho.entorno.padre = () => window;
    mensajeEntrante({ canal: "vistrace-grafica", v: 1, tipo: "hola" }, window);
    mensajeEntrante(dibujar(CODIGO_BANDERA, puntos), window);
    await esperarUnPoco();
    expect(g.__vtRan).toBeUndefined();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["sin canal", { v: 1, tipo: "hola" }],
    ["otro canal", { canal: "otro", v: 1, tipo: "hola" }],
    ["otra versión", { canal: "vistrace-grafica", v: 2, tipo: "hola" }],
    ["versión en texto", { canal: "vistrace-grafica", v: "1", tipo: "hola" }],
    ["tipo desconocido", { canal: "vistrace-grafica", v: 1, tipo: "lista" }],
    ["un arreglo", [{ canal: "vistrace-grafica", v: 1, tipo: "hola" }]],
    ["un texto", "hola"],
  ])("ignora un hola mal formado (%s)", async (_caso, data) => {
    gancho.entorno.origen = () => "null";
    mensajeEntrante(data, padre);
    await esperarUnPoco();
    expect(padre.postMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["id numérico", { id: 7 }],
    ["id vacío", { id: "" }],
    ["id de más de 100", { id: "x".repeat(101) }],
    ["código no texto", { codigo: 12 }],
    ["datos no arreglo", { datos: { a: 1 } }],
    ["filas que no son objetos", { datos: [1, 2] }],
    ["columnas sin type", { columnas: [{ name: "a" }] }],
    ["totalFilas en texto", { totalFilas: "3" }],
    ["otra versión", { v: 2 }],
    ["otro canal", { canal: "x" }],
  ])("ignora un dibujar mal formado (%s)", async (_caso, cambio) => {
    gancho.entorno.origen = () => "null";
    mensajeEntrante({ ...dibujar(CODIGO_BANDERA, puntos), ...cambio }, padre);
    await esperarUnPoco();
    expect(g.__vtRan).toBeUndefined();
    expect(padre.postMessage).not.toHaveBeenCalled();
  });

  it("la guarda lee el padre y el origen en cada mensaje", async () => {
    gancho.entorno.origen = () => APP_ORIGIN;
    mensajeEntrante({ canal: "vistrace-grafica", v: 1, tipo: "hola" }, padre);
    expect(padre.postMessage).not.toHaveBeenCalled();
    gancho.entorno.origen = () => "null";
    mensajeEntrante({ canal: "vistrace-grafica", v: 1, tipo: "hola" }, padre);
    expect(padre.postMessage).toHaveBeenCalledTimes(1);
  });
});

describe("rueda y clic", () => {
  let padre: { postMessage: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
    gancho.entorno.origen = () => "null";
  });

  it("rueda con Ctrl: evita el comportamiento normal y manda rueda", () => {
    const evento = new WheelEvent("wheel", {
      ctrlKey: true, deltaX: 1, deltaY: -5, deltaMode: 0, clientX: 10, clientY: 20, cancelable: true,
    });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(padre.postMessage).toHaveBeenCalledWith(
      {
        canal: "vistrace-grafica", v: 1, tipo: "rueda",
        deltaX: 1, deltaY: -5, deltaMode: 0, ctrlKey: true, metaKey: false, x: 10, y: 20,
      },
      "*",
    );
  });

  it("rueda con ⌘ también manda rueda", () => {
    const evento = new WheelEvent("wheel", { metaKey: true, deltaY: 3, cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(padre.postMessage).toHaveBeenCalledWith(expect.objectContaining({ tipo: "rueda", metaKey: true }), "*");
  });

  it("rueda sin modificador no hace nada", () => {
    const evento = new WheelEvent("wheel", { deltaY: 3, cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(false);
    expect(padre.postMessage).not.toHaveBeenCalled();
  });

  it("pointerdown manda clic", () => {
    window.dispatchEvent(new Event("pointerdown"));
    expect(padre.postMessage).toHaveBeenCalledWith({ canal: "vistrace-grafica", v: 1, tipo: "clic" }, "*");
  });

  it("sin origen opaco, ni rueda ni clic salen", () => {
    gancho.entorno.origen = () => APP_ORIGIN;
    const evento = new WheelEvent("wheel", { ctrlKey: true, deltaY: 3, cancelable: true });
    window.dispatchEvent(evento);
    window.dispatchEvent(new Event("pointerdown"));
    expect(evento.defaultPrevented).toBe(false);
    expect(padre.postMessage).not.toHaveBeenCalled();
  });
});

describe("cambio de tamaño", () => {
  let padre: { postMessage: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
    gancho.entorno.origen = () => "null";
  });

  it("vuelve a dibujar con el mismo id cuando cambió el tamaño, tras la espera", async () => {
    vi.useFakeTimers();
    const mensaje = dibujar(`Plot.plot({ width, marks: [${DOT}] })`, puntos);
    await gancho.procesar(mensaje);
    expect(grafica().querySelector("svg")?.getAttribute("width")).toBe("640");

    gancho.medir = () => ({ ancho: 500, alto: 400 });
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(100);
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(149);
    expect(padre.postMessage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(padre.postMessage).toHaveBeenCalledTimes(1);
    expect(padre.postMessage).toHaveBeenCalledWith(expect.objectContaining({ tipo: "dibujada", id: mensaje.id }), "*");
    expect(grafica().querySelector("svg")?.getAttribute("width")).toBe("500");
  });

  it("no vuelve a dibujar si el tamaño no cambió", async () => {
    vi.useFakeTimers();
    await gancho.procesar(dibujar(`Plot.plot({ width, marks: [${DOT}] })`, puntos));
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(300);
    expect(padre.postMessage).not.toHaveBeenCalled();
  });
});

describe("la gráfica cabe en su marco", () => {
  const contenido = (ancho: number, alto: number) => {
    gancho.medirContenido = () => ({ ancho, alto });
  };
  const caja = (ancho: number, alto: number) => {
    gancho.medirCaja = () => ({ ancho, alto });
  };

  it("mide el contenido con el desplazamiento de #grafica y la caja con la ventana menos el relleno", () => {
    expect(medirContenidoOriginal()).toEqual({ ancho: grafica().scrollWidth, alto: grafica().scrollHeight });
    expect(medirCajaOriginal()).toEqual({ ancho: window.innerWidth - 16, alto: window.innerHeight - 16 });
  });

  it("un contenido de 700×300 en una caja de 714×249 se reduce a 0.83", async () => {
    contenido(700, 300);
    caja(714, 249);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("0.83");
  });

  it("un contenido que cabe no se escala (nunca se agranda)", async () => {
    contenido(300, 200);
    caja(714, 249);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("");
  });

  it("un dibujo que cabe después de uno que no cabía quita la reducción", async () => {
    contenido(700, 300);
    caja(714, 249);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("0.83");
    const medidas: string[] = [];
    gancho.medirContenido = () => {
      medidas.push(grafica().style.zoom);
      return { ancho: 300, alto: 200 };
    };
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(medidas).toEqual([""]);
    expect(grafica().style.zoom).toBe("");
  });

  it("en una caja diminuta no baja de 0.4", async () => {
    contenido(700, 300);
    caja(40, 30);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("0.4");
  });

  it("redondea hacia abajo a tres decimales: el contenido reducido nunca queda más alto que la caja", async () => {
    contenido(700, 300);
    caja(700, 200);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("0.666");
    expect(300 * Number(grafica().style.zoom)).toBeLessThanOrEqual(200);
  });

  it("un dibujo que falla después de uno reducido no deja reducción", async () => {
    contenido(700, 300);
    caja(714, 249);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("0.83");
    await fallida('throw new Error("boom")');
    expect(grafica().style.zoom).toBe("");
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("0.83");
    await fallida("42");
    expect(grafica().style.zoom).toBe("");
  });

  it.each([
    ["contenido en cero", [0, 300], [714, 249]],
    ["caja en cero", [700, 300], [714, 0]],
    ["caja negativa", [700, 300], [-16, -16]],
    ["medida no finita", [Number.NaN, 300], [714, 249]],
    ["medida infinita", [700, Number.POSITIVE_INFINITY], [714, 249]],
  ])("sin medidas válidas (%s) no hay reducción", async (_caso, [ca, cl], [ka, kl]) => {
    contenido(ca, cl);
    caja(ka, kl);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.zoom).toBe("");
  });

  it("el redibujo tras un cambio de tamaño empieza sin reducción y la vuelve a calcular", async () => {
    vi.useFakeTimers();
    const padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
    gancho.entorno.origen = () => "null";
    contenido(700, 300);
    caja(714, 249);
    await gancho.procesar(dibujar(`Plot.plot({ width, marks: [${DOT}] })`, puntos));
    expect(grafica().style.zoom).toBe("0.83");

    const zoomAlMedir: string[] = [];
    gancho.medir = () => {
      zoomAlMedir.push(grafica().style.zoom);
      return { ancho: 500, alto: 400 };
    };
    caja(714, 600);
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(150);
    expect(padre.postMessage).toHaveBeenCalledWith(expect.objectContaining({ tipo: "dibujada" }), "*");
    // Both the size check and the redraw measure without the old reduction.
    expect(zoomAlMedir).toEqual(["", ""]);
    expect(grafica().style.zoom).toBe("");
  });

  it("al comparar el tamaño tras un cambio de ventana deja la reducción como estaba si no redibuja", async () => {
    vi.useFakeTimers();
    const padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
    gancho.entorno.origen = () => "null";
    contenido(700, 300);
    caja(714, 249);
    await gancho.procesar(dibujar(`Plot.plot({ width, marks: [${DOT}] })`, puntos));
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(300);
    expect(padre.postMessage).not.toHaveBeenCalled();
    expect(grafica().style.zoom).toBe("0.83");
  });
});

describe("la reducción: ancho fijo, segunda medida y factor en la respuesta (problemas 3 y 4)", () => {
  const contenido = (ancho: number, alto: number) => {
    gancho.medirContenido = () => ({ ancho, alto });
  };
  const caja = (ancho: number, alto: number) => {
    gancho.medirCaja = () => ({ ancho, alto });
  };

  it("un dibujo que cabe y está sano responde reduccion 1 y medidasInvalidas 0, sin ancho fijo", async () => {
    contenido(300, 200);
    caja(714, 249);
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta).toMatchObject({ reduccion: 1, medidasInvalidas: 0 });
    expect(grafica().style.width).toBe("");
  });

  it("700×300 en una caja de 714×249: reduccion 0.83 y #grafica con el ancho medido sin reducir", async () => {
    contenido(700, 300);
    caja(714, 249);
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta.reduccion).toBe(0.83);
    expect(grafica().style.zoom).toBe("0.83");
    expect(grafica().style.width).toBe("640px");
  });

  it("el contenido se mide con el ancho ya puesto", async () => {
    gancho.medirContenido = () => ({ ancho: 640, alto: grafica().style.width === "" ? 300 : 320 });
    caja(714, 249);
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta.reduccion).toBe(Math.floor((249 / 320) * 1000) / 1000);
  });

  it("si el documento todavía se desplaza 7 px, el factor baja en proporción", async () => {
    contenido(700, 752);
    caja(714, 624);
    gancho.medirSobrante = () => ({ ancho: 0, alto: grafica().style.zoom === "0.829" ? 7 : 0 });
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta.reduccion).toBe(Math.floor(((0.829 * 624) / 631) * 1000) / 1000);
    expect(grafica().style.zoom).toBe(String(respuesta.reduccion));
  });

  it("de 0.83 con 7 px de sobra en una caja de 624 baja a 0.820", async () => {
    let llamadas = 0;
    gancho.medirSobrante = () => {
      llamadas += 1;
      return { ancho: 0, alto: llamadas === 1 ? 7 : 0 };
    };
    // Un contenido que da 0.83 en una caja de 624 de alto: floor(0.83 × 624 / 631 × 1000) / 1000 = 0.820.
    caja(714, 624);
    contenido(700, 624 / 0.83);
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta.reduccion).toBe(0.82);
    expect(llamadas).toBe(2);
  });

  it("sin sobra no cambia; con una sobra que no se va se detiene a las dos pasadas; nunca baja de 0.4", async () => {
    contenido(700, 300);
    caja(714, 249);
    gancho.medirSobrante = () => ({ ancho: 0, alto: 0 });
    expect((await dibujada(`Plot.plot({ marks: [${DOT}] })`)).reduccion).toBe(0.83);

    let llamadas = 0;
    gancho.medirSobrante = () => {
      llamadas += 1;
      return { ancho: 0, alto: 50 };
    };
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(llamadas).toBe(2);
    expect(respuesta.reduccion).toBeLessThan(0.83);

    contenido(700, 300);
    caja(714, 130);
    gancho.medirSobrante = () => ({ ancho: 0, alto: 400 });
    expect((await dibujada(`Plot.plot({ marks: [${DOT}] })`)).reduccion).toBe(0.4);
  });

  it("una sobra con NaN no cambia el factor ni lo vuelve NaN", async () => {
    contenido(700, 300);
    caja(714, 249);
    gancho.medirSobrante = () => ({ ancho: 5, alto: NaN });
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta.reduccion).toBe(0.83);
    expect(grafica().style.zoom).toBe("0.83");
  });

  it("una medida que lanza dentro del ajuste: sin reducción y sin ancho fijo", async () => {
    contenido(700, 300);
    caja(714, 249);
    gancho.medirSobrante = () => {
      throw new Error("medida rota");
    };
    const respuesta = await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(respuesta.reduccion).toBe(1);
    expect(grafica().style.zoom).toBe("");
    expect(grafica().style.width).toBe("");
  });

  it("si el dibujo cabe no mide la sobra", async () => {
    contenido(300, 200);
    caja(714, 249);
    const sobra = vi.fn(() => ({ ancho: 0, alto: 30 }));
    gancho.medirSobrante = sobra;
    expect((await dibujada(`Plot.plot({ marks: [${DOT}] })`)).reduccion).toBe(1);
    expect(sobra).not.toHaveBeenCalled();
  });

  it("la sobra por omisión se mide en el documento, sin la barra", () => {
    const raiz = document.documentElement;
    expect(medirSobranteOriginal()).toEqual({
      ancho: Math.max(0, raiz.scrollWidth - raiz.clientWidth),
      alto: Math.max(0, raiz.scrollHeight - raiz.clientHeight),
    });
  });

  it("un error después de un dibujo reducido no deja ancho fijo", async () => {
    contenido(700, 300);
    caja(714, 249);
    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(grafica().style.width).toBe("640px");
    await fallida('throw new Error("boom")');
    expect(grafica().style.width).toBe("");
  });

  it("la medida tras un cambio de tamaño ve el ancho vacío y lo devuelve si no redibuja", async () => {
    vi.useFakeTimers();
    const padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
    gancho.entorno.origen = () => "null";
    contenido(700, 300);
    caja(714, 249);
    await gancho.procesar(dibujar(`Plot.plot({ width, marks: [${DOT}] })`, puntos));
    const anchoAlMedir: string[] = [];
    gancho.medir = () => {
      anchoAlMedir.push(grafica().style.width);
      return { ancho: 640, alto: 400 };
    };
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(300);
    expect(padre.postMessage).not.toHaveBeenCalled();
    expect(anchoAlMedir).toEqual([""]);
    expect(grafica().style.width).toBe("640px");
    expect(grafica().style.zoom).toBe("0.83");
  });
});

describe("medidas inválidas en el dibujo (problema 7)", () => {
  const svg = (cuerpo: string) => `const s = d3.create("svg").attr("width", 100).attr("height", 100);\n${cuerpo}\nreturn s.node();`;

  it.each([
    ["un rect con height NaN", 's.append("rect").attr("height", NaN);', 1],
    ["un path con d con NaN", 's.append("path").attr("d", "M0,NaNL1,1");', 1],
    ["un viewBox con -Infinity", 's.append("svg").attr("viewBox", "0 0 884 -Infinity");', 1],
    ["un rect con height -102", 's.append("rect").attr("height", -102);', 1],
    ["un circle con r -3", 's.append("circle").attr("r", -3);', 1],
    ["un rect con x -5 (vale)", 's.append("rect").attr("x", -5).attr("width", 3);', 0],
    ["un g con translate(-10,0) (vale)", 's.append("g").attr("transform", "translate(-10,0)");', 0],
    ["dos atributos malos en un elemento", 's.append("rect").attr("x", NaN).attr("width", -1);', 1],
    ["un dibujo sano", 's.append("rect").attr("x", 1).attr("width", 3).attr("height", 4);', 0],
  ])("%s → %i", async (_caso, cuerpo, esperado) => {
    const respuesta = await dibujada(svg(cuerpo));
    expect(respuesta.medidasInvalidas).toBe(esperado);
  });

  it("6,000 elementos malos: cuenta hasta 1,000 y no mira más de 5,000", async () => {
    const respuesta = await dibujada(svg('for (let i = 0; i < 6000; i++) s.append("rect").attr("height", NaN);'));
    expect(respuesta.medidasInvalidas).toBe(1000);
    const sanos = await dibujada(svg('for (let i = 0; i < 5000; i++) s.append("rect").attr("height", 1);\nfor (let i = 0; i < 10; i++) s.append("rect").attr("height", NaN);'));
    expect(sanos.medidasInvalidas).toBe(0);
  });

  it("un div HTML con width NaN no cuenta", async () => {
    const respuesta = await dibujada('const d = document.createElement("div"); d.setAttribute("width", "NaN"); d.append(d3.create("svg").node()); return d;');
    expect(respuesta.medidasInvalidas).toBe(0);
  });
});

describe("d3: lo que cuenta como la gráfica", () => {
  const svgs = () => Array.from(grafica().querySelectorAll("svg"));

  it("cuerpo que devuelve svg.node()", async () => {
    await dibujada('const svg = d3.create("svg").attr("width", 300).attr("height", 120);\nsvg.append("circle").attr("r", 10);\nreturn svg.node();');
    expect(grafica().children).toHaveLength(1);
    expect(grafica().firstElementChild?.tagName).toBe("svg");
    expect(grafica().querySelectorAll("circle")).toHaveLength(1);
  });

  it("devuelve la selección de d3", async () => {
    await dibujada('d3.create("svg").attr("width", 300).attr("height", 120).call((s) => s.append("rect"))');
    expect(grafica().firstElementChild?.tagName).toBe("svg");
    expect(grafica().querySelectorAll("rect")).toHaveLength(1);
  });

  it("dibuja dentro de contenedor y no devuelve nada", async () => {
    await dibujada('const svg = d3.select(contenedor).append("svg").attr("width", 200).attr("height", 100);\nsvg.append("rect");');
    expect(svgs()).toHaveLength(1);
    expect(grafica().querySelectorAll("rect")).toHaveLength(1);
  });

  it('d3.select("#grafica").append("svg")', async () => {
    await dibujada('d3.select("#grafica").append("svg").attr("width", 200).attr("height", 100).append("circle");\nconst nada = 1;');
    expect(svgs()).toHaveLength(1);
    expect(grafica().querySelectorAll("circle")).toHaveLength(1);
  });

  it('d3.select("body").append("svg") pasa a #grafica; una ayuda con position:absolute se queda en body', async () => {
    await dibujada(
      [
        'const svg = d3.select("body").append("svg").attr("width", 300).attr("height", 150);',
        'svg.append("circle").attr("r", 4);',
        'd3.select("body").append("div").attr("id", "ayuda").style("position", "absolute").text("ayuda");',
      ].join("\n"),
    );
    expect(svgs()).toHaveLength(1);
    expect(grafica().lastElementChild?.tagName).toBe("svg");
    const ayuda = document.getElementById("ayuda");
    expect(ayuda?.parentElement).toBe(document.body);
    expect(grafica().contains(ayuda)).toBe(false);
  });

  it("devuelve un elemento que está en body: pasa a #grafica", async () => {
    await dibujada('return d3.select("body").append("svg").attr("width", 10).attr("height", 10).node()');
    expect(svgs()).toHaveLength(1);
    expect(Array.from(document.body.children).some((nodo) => nodo.tagName === "svg")).toBe(false);
  });

  it("devuelve un fragmento: su contenido pasa a #grafica", async () => {
    await dibujada(
      'const f = document.createDocumentFragment();\nf.append(d3.create("svg").node(), document.createElement("p"));\nreturn f;',
    );
    expect(Array.from(grafica().children).map((nodo) => nodo.tagName)).toEqual(["svg", "P"]);
  });

  it("un fragmento vacío no es una gráfica", async () => {
    const respuesta = await fallida("return document.createDocumentFragment()");
    expect(respuesta.clase).toBe("sin-elemento");
  });

  it("devuelve un nodo interior de lo que dibujó en el contenedor: nada se arranca", async () => {
    await dibujada('const svg = d3.select(contenedor).append("svg");\nconst c = svg.append("circle");\nreturn c.node();');
    expect(grafica().children).toHaveLength(1);
    expect(grafica().firstElementChild?.tagName).toBe("svg");
    expect(grafica().querySelector("svg > circle")).not.toBeNull();
  });

  it.each([
    ["document.body", "document.body"],
    ["#grafica misma", "contenedor"],
  ])("devolver %s se ignora y cuenta lo que dibujó", async (_caso, devuelto) => {
    await dibujada(`d3.select(contenedor).append("p").text("hola");\nreturn ${devuelto};`);
    expect(grafica().textContent).toBe("hola");
    expect(grafica().parentElement).toBe(document.body);
    expect(document.body.querySelectorAll("script")).toHaveLength(6);
  });

  it("devolver document.body sin haber dibujado nada da sin-elemento", async () => {
    const respuesta = await fallida("return document.body");
    expect(respuesta.clase).toBe("sin-elemento");
    expect(grafica().parentElement).toBe(document.body);
  });

  it("sin nada devuelto y nada dibujado da sin-elemento", async () => {
    expect((await fallida("const x = 1;")).clase).toBe("sin-elemento");
    // A tooltip alone is not a chart, and is cleaned up.
    const respuesta = await fallida('d3.select("body").append("div").attr("id", "sola").style("position", "fixed");\nconst x = 1;');
    expect(respuesta.clase).toBe("sin-elemento");
    expect(document.getElementById("sola")).toBeNull();
    expect(grafica().childNodes).toHaveLength(0);
  });

  it("contenedor y container son #grafica", async () => {
    await dibujada('bloque("p", "", String(contenedor === document.getElementById("grafica")) + String(container === contenedor))');
    expect(grafica().textContent).toBe("truetrue");
  });
});

describe("limpieza entre dibujos", () => {
  it("lo que un dibujo dejó en body y head desaparece en el siguiente; los seis scripts y #grafica siguen", async () => {
    const marcoGrafica = grafica();
    await dibujada(
      [
        'const estilo = document.createElement("style");',
        'estilo.textContent = "p { color: red }";',
        "document.head.appendChild(estilo);",
        'd3.select("body").append("div").attr("id", "flotante").style("position", "fixed");',
        'document.body.appendChild(document.createTextNode("suelto"));',
        `return Plot.plot({ marks: [${DOT}] });`,
      ].join("\n"),
    );
    expect(document.head.querySelector("style")).not.toBeNull();
    expect(document.getElementById("flotante")).not.toBeNull();

    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(Array.from(document.head.childNodes)).toEqual(cabeceraInicial);
    expect(Array.from(document.body.childNodes)).toEqual(cuerpoInicial);
    expect(grafica()).toBe(marcoGrafica);
    expect(Array.from(document.body.querySelectorAll("script")).map((nodo) => nodo.textContent)).toEqual(SCRIPTS);
  });

  it("los estilos y atributos que un dibujo puso en #grafica y en body no pasan al siguiente", async () => {
    const atributos = (elemento: Element) => elemento.getAttributeNames().map((nombre) => [nombre, elemento.getAttribute(nombre)]);
    const graficaInicial = atributos(grafica());
    const cuerpoAtributos = atributos(document.body);
    await dibujada(
      [
        'contenedor.style.display = "none";',
        'd3.select(contenedor).style("height", "40px").attr("class", "x").attr("data-a", "1");',
        'document.body.className = "oscuro";',
        'document.body.style.background = "black";',
        `return Plot.plot({ marks: [${DOT}] });`,
      ].join("\n"),
    );
    expect(grafica().getAttribute("class")).toBe("x");

    await dibujada(`Plot.plot({ marks: [${DOT}] })`);
    expect(atributos(grafica())).toEqual(graficaInicial);
    expect(atributos(document.body)).toEqual(cuerpoAtributos);
  });

  it("un dibujo que termina en error de ejecución también limpia", async () => {
    await fallida('d3.select("body").append("div").attr("id", "flotante").style("position", "absolute");\nd3.select(contenedor).append("svg");\nthrow new Error("boom");');
    expect(document.getElementById("flotante")).toBeNull();
    expect(grafica().childNodes).toHaveLength(0);
    expect(Array.from(document.body.childNodes)).toEqual(cuerpoInicial);
  });
});

describe("celda de Observable", () => {
  it("chart = { … } con d3 dibuja", async () => {
    const codigo = [
      "chart = {",
      '  const svg = d3.create("svg").attr("width", 300).attr("height", 120);',
      '  svg.append("circle").attr("cx", 60).attr("cy", 60).attr("r", 40);',
      "  return svg.node();",
      "}",
    ].join("\n");
    await dibujada(codigo);
    expect(grafica().querySelectorAll("svg > circle")).toHaveLength(1);
  });

  it.each([
    ["viewof x = {", "viewof"],
    ["mutable y = {", "mutable"],
    ["// comentario\n/* otro */\ngrafica={", "comentarios antes"],
  ])("%s … } también", async (inicio) => {
    await dibujada(`${inicio}\n  const p = document.createElement("p");\n  p.textContent = "hola";\n  return p;\n};  \n`);
    expect(grafica().textContent).toBe("hola");
  });

  it("un error de sintaxis real dentro del bloque sigue dando sintaxis", async () => {
    const respuesta = await fallida("chart = {\n  const = 1;\n  return 2;\n}");
    expect(respuesta.clase).toBe("sintaxis");
  });

  it("una celda seguida de otra instrucción dibuja (el return del bloque es el de la función)", async () => {
    await dibujada('chart = {\n  const p = document.createElement("p");\n  p.textContent = "hola";\n  return p;\n}\nconst despues = 1;');
    expect(grafica().textContent).toBe("hola");
  });

  it("un error dentro de la celda se informa con el mensaje del intento como celda, no con el de la primera instrucción", async () => {
    const bloque = '{\n  const svg = d3.create("svg".attr("width", 300);\n  return svg.node();\n}';
    let esperado = "";
    try {
      new Function(`return (async function () {\n${bloque}\n}).call(this)`);
    } catch (err) {
      esperado = (err as Error).message;
    }
    expect(esperado).not.toBe("");
    const respuesta = await fallida(`chart = ${bloque}`);
    expect(respuesta.clase).toBe("sintaxis");
    expect(respuesta.mensaje).toBe(esperado);
    expect(respuesta.mensaje).not.toMatch(/Unexpected identifier/);
  });

  it("basura después de la llave de cierre da sintaxis y deja el dibujo anterior", async () => {
    await dibujada('chart = {\n  return bloque("div", "", "ANTES");\n}');
    const anterior = grafica().firstElementChild;
    const respuesta = await fallida('chart = {\n  return bloque("div", "", "DESPUES");\n} esto no es código');
    expect(respuesta.clase).toBe("sintaxis");
    expect(grafica().firstElementChild).toBe(anterior);
    expect(grafica().textContent).toBe("ANTES");
  });

  it("«x = { a: 1 }» solo sigue yendo por la forma de expresión", async () => {
    const global = globalThis as Record<string, unknown>;
    try {
      await gancho.procesar(dibujar("vtPruebaCelda = { a: 1 }"));
      expect(global.vtPruebaCelda).toEqual({ a: 1 });
    } finally {
      delete global.vtPruebaCelda;
    }
  });

  it.each([
    ["función", "function (datos) {\n  chart = {\n    const = 1;\n  }\n}", (c: string) => `return (\n${c}\n)`],
    ["cuerpo", "const x = 1;\nchart = {\n  const svg = 2;\n}", (c: string) => `return (async function () {\n${c}\n}).call(this)`],
  ])("código que no empieza como celda (%s) conserva el error elegido hoy", async (_forma, codigo, envolver) => {
    let esperado = "";
    try {
      new Function(envolver(codigo));
    } catch (err) {
      esperado = (err as Error).message;
    }
    const respuesta = await fallida(codigo);
    expect(respuesta.clase).toBe("sintaxis");
    expect(respuesta.mensaje).toBe(esperado);
  });

  it.each([
    ["config = {a: 1, b: 2}\nconst x = (1 + 2;\nreturn x"],
    ["margen = {top: 20, right: 10}\nreturn Plot.plot({ marks: [] "],
    ['etiquetas = { "a": 1, b: 2 }\nconst = 3;'],
  ])("un objeto literal al empezar (%j) conserva el error de la forma de cuerpo", async (codigo) => {
    let esperado = "";
    try {
      new Function(`return (async function () {\n${codigo}\n}).call(this)`);
    } catch (err) {
      esperado = (err as Error).message;
    }
    expect(esperado).not.toBe("");
    const respuesta = await fallida(codigo);
    expect(respuesta.clase).toBe("sintaxis");
    expect(respuesta.mensaje).toBe(esperado);
  });

  it("la línea de un error de ejecución dentro del bloque es la del código", async () => {
    const respuesta = await fallida('// celda\nchart = {\n  const a = 1;\n  throw new Error("aquí");\n}');
    expect(respuesta).toMatchObject({ clase: "ejecucion", mensaje: "aquí", linea: 4 });
  });
});

describe("un error de sintaxis no cambia nada", () => {
  let padre: { postMessage: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    padre = { postMessage: vi.fn() };
    gancho.entorno.padre = () => padre;
    gancho.entorno.origen = () => "null";
  });

  it("deja el dibujo, la reducción, body y head, y un redimensionado redibuja el último código bueno", async () => {
    vi.useFakeTimers();
    gancho.medirContenido = () => ({ ancho: 700, alto: 300 });
    gancho.medirCaja = () => ({ ancho: 714, alto: 249 });
    const bueno = dibujar(
      `d3.select("body").append("div").attr("id", "ayuda").style("position", "absolute");\nreturn Plot.plot({ width, marks: [${DOT}] });`,
      puntos,
    );
    expect(await gancho.procesar(bueno)).toMatchObject({ tipo: "dibujada" });
    const svg = grafica().querySelector("svg");
    expect(grafica().style.zoom).toBe("0.83");
    const cuerpo = Array.from(document.body.childNodes);
    const cabecera = Array.from(document.head.childNodes);

    const respuesta = await gancho.procesar(dibujar("Plot.plot({ marks: [ }", puntos));
    expect(respuesta).toMatchObject({ tipo: "error", clase: "sintaxis" });
    expect(grafica().querySelector("svg")).toBe(svg);
    expect(grafica().style.zoom).toBe("0.83");
    expect(Array.from(document.body.childNodes)).toEqual(cuerpo);
    expect(Array.from(document.head.childNodes)).toEqual(cabecera);

    gancho.medir = () => ({ ancho: 500, alto: 400 });
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(150);
    expect(padre.postMessage).toHaveBeenCalledWith(expect.objectContaining({ tipo: "dibujada", id: bueno.id }), "*");
    expect(grafica().querySelector("svg")?.getAttribute("width")).toBe("500");
  });

  it("no cancela un dibujo asíncrono en curso", async () => {
    const lento = gancho.procesar(
      dibujar('async function () {\n  await new Promise((r) => setTimeout(r, 20))\n  return bloque("div", "", "LENTA")\n}'),
    );
    expect(await gancho.procesar(dibujar("function ( {"))).toMatchObject({ tipo: "error", clase: "sintaxis" });
    expect(await lento).toMatchObject({ tipo: "dibujada" });
    expect(grafica().textContent).toBe("LENTA");
  });
});

describe("svg sin viewBox", () => {
  const svgRaiz = () => grafica().querySelector("svg") as SVGSVGElement;

  it.each([
    ['.attr("width", 960).attr("height", 500)', "0 0 960 500"],
    ['.attr("width", "960px").attr("height", " 500 ")', "0 0 960 500"],
    ['.attr("width", 12.5).attr("height", 4)', "0 0 12.5 4"],
  ])("%s recibe viewBox %s", async (atributos, esperado) => {
    await dibujada(`d3.create("svg")${atributos}.node()`);
    expect(svgRaiz().getAttribute("viewBox")).toBe(esperado);
    expect(svgRaiz().getAttribute("width")).not.toBeNull();
  });

  it.each([
    ["con viewBox", '.attr("width", 960).attr("height", 500).attr("viewBox", "0 0 10 10")', "0 0 10 10"],
    ["width en porcentaje", '.attr("width", "100%").attr("height", 500)', null],
    ["sin height", '.attr("width", 960)', null],
    ["width cero", '.attr("width", 0).attr("height", 500)', null],
  ])("%s queda igual", async (_caso, atributos, esperado) => {
    await dibujada(`d3.create("svg")${atributos}.node()`);
    expect(svgRaiz().getAttribute("viewBox")).toBe(esperado);
  });

  it("un svg anidado no se toca", async () => {
    await dibujada('const svg = d3.create("svg").attr("width", "100%");\nsvg.append("g").append("svg").attr("width", 50).attr("height", 50);\nreturn svg.node();');
    const interior = grafica().querySelector("svg svg") as SVGSVGElement;
    expect(interior).not.toBeNull();
    expect(interior.hasAttribute("viewBox")).toBe(false);
  });
});

// Va al final: carga una segunda copia del runtime (sin Plot), cuyos escuchas quedan en la ventana.
describe("sin Plot", () => {
  it("cada dibujo responde con un error de entorno", async () => {
    const principal = gancho;
    delete g.Plot;
    try {
      const sinPlot = cargarRuntime();
      sinPlot.medir = () => ({ ancho: 640, alto: 400 });
      const respuesta = await sinPlot.procesar(dibujar(`Plot.plot({ marks: [${DOT}] })`, puntos));
      expect(respuesta).toMatchObject({ tipo: "error", clase: "entorno" });
      expect(grafica().childNodes.length).toBe(0);
    } finally {
      g.Plot = Plot;
      g.__vtChartSandbox = principal;
    }
  });
});

// Va al final: carga otra copia del runtime, cuyos escuchas quedan en la ventana.
describe("WebRTC que no se puede borrar", () => {
  it("queda sin valor y sin forma de reponerlo", () => {
    const nombre = "RTCPeerConnection";
    const ventana = globalThis as Record<string, unknown>;
    Object.defineProperty(globalThis, nombre, { value: class {}, writable: true, configurable: false });
    try {
      cargarRuntime();
      expect(ventana[nombre]).toBeUndefined();
      expect(() => {
        ventana[nombre] = class {};
      }).toThrow(TypeError);
      expect(ventana[nombre]).toBeUndefined();
    } finally {
      g.__vtChartSandbox = gancho;
    }
  });
});
