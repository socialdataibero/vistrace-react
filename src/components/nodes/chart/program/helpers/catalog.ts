import type { ChartProgram, Expr } from "../ast";

/** Printing order of the helpers (contract 2.7). */
export const HELPER_NAMES = [
  "columna",
  "unicos",
  "fechasComoTexto",
  "conFechas",
  "leerFechaIso",
  "giroAutomatico",
  "margenParaCifras",
  "margenParaCifraCompacta",
  "margenParaNombres",
  "margenParaEtiquetas",
  "etiquetasQueCaben",
  "formatoDeEje",
  "formatoDeFechas",
  "formatoDeNumeros",
  "formatoDeCifra",
  "mostrarLeyenda",
  "sumasPorCategoria",
  "mayorSuma",
  "varianzaAlta",
  "resumirPorCategoria",
  "resumirValores",
  "celdasDelCartograma",
  "esRazon",
  "formatoDeCelda",
  "textoDeCelda",
  "tituloDeCelda",
  "ordenPorValor",
  "reducir",
  "formatoDeValor",
  "textoDelValor",
  "textoDelPunto",
  "comoEnCrearGrafica",
] as const;

export type HelperName = (typeof HELPER_NAMES)[number];

/** Direct dependencies of each helper (the brackets of 2.7). */
export const HELPER_DEPS: Record<HelperName, readonly HelperName[]> = {
  columna: [],
  unicos: [],
  fechasComoTexto: [],
  conFechas: ["leerFechaIso"],
  leerFechaIso: [],
  giroAutomatico: [],
  margenParaCifras: ["margenParaCifraCompacta"],
  margenParaCifraCompacta: [],
  margenParaNombres: [],
  margenParaEtiquetas: [],
  etiquetasQueCaben: [],
  formatoDeEje: ["formatoDeFechas", "formatoDeNumeros"],
  formatoDeFechas: [],
  formatoDeNumeros: ["formatoDeCifra"],
  formatoDeCifra: [],
  mostrarLeyenda: [],
  sumasPorCategoria: [],
  mayorSuma: [],
  varianzaAlta: [],
  resumirPorCategoria: ["resumirValores"],
  resumirValores: [],
  celdasDelCartograma: [],
  esRazon: [],
  formatoDeCelda: [],
  textoDeCelda: ["formatoDeCelda"],
  tituloDeCelda: ["formatoDeCelda"],
  ordenPorValor: ["reducir", "columna"],
  reducir: [],
  formatoDeValor: ["formatoDeNumeros"],
  textoDelValor: ["reducir"],
  textoDelPunto: [],
  comoEnCrearGrafica: [],
};

/** Transitive closure of `used`, in HELPER_ORDER, without repeats. */
export function helperClosure(used: Iterable<HelperName>): HelperName[] {
  const seen = new Set<HelperName>();
  const stack: HelperName[] = [...used];
  while (stack.length > 0) {
    const name = stack.pop() as HelperName;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const dep of HELPER_DEPS[name]) stack.push(dep);
  }
  return HELPER_NAMES.filter((name) => seen.has(name));
}

function collect(expr: Expr, out: Set<HelperName>): void {
  switch (expr.kind) {
    case "lit":
    case "ref":
      return;
    case "arr":
      for (const item of expr.items) collect(item, out);
      return;
    case "obj":
      for (const entry of expr.entries) {
        collect("spread" in entry ? entry.spread : entry.value, out);
      }
      return;
    case "call":
      if (expr.callee.ns === "helper") out.add(expr.callee.name);
      for (const arg of expr.args) collect(arg, out);
      return;
    case "sub":
      collect(expr.left, out);
      collect(expr.right, out);
      return;
    case "cond":
      collect(expr.test, out);
      collect(expr.then, out);
      collect(expr.else, out);
      return;
  }
}

/** Helpers called by the program, plus their dependencies. */
export function helpersUsedBy(program: ChartProgram): HelperName[] {
  const direct = new Set<HelperName>();
  for (const sec of program.sections) {
    for (const st of sec.statements) collect(st.value, direct);
  }
  collect(program.plot, direct);
  return helperClosure(direct);
}
