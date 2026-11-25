import { t } from "@/i18n";
import { chartTheme } from "../../chartTheme";
import type { HelperName } from "./catalog";

/**
 * JavaScript text of every helper, printed into the code of the «Código» tab and run by the sandbox.
 * Each one copies its TypeScript twin (intrinsics.ts) operation by operation; parity.test.ts locks them
 * together. Plain ES2020; they use only their arguments plus `d3`, `document` and `Intl`.
 *
 * Template literals are avoided on purpose: the texts are written with String.raw, so a string
 * concatenation keeps them free of escapes (the result is the same text).
 */

const FONT_LITERAL =
  `'10px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'`;

function build(name: HelperName): string {
  switch (name) {
    case "columna":
      return String.raw`function columna(filas, nombre) {
  return filas.map((fila) => fila[nombre]);
}`;
    case "unicos":
      return String.raw`function unicos(valores) {
  return [...new Set(valores)];
}`;
    case "fechasComoTexto":
      return String.raw`function fechasComoTexto(filas, nombres) {
  return filas.map((fila) => {
    let copia = null;
    for (const nombre of nombres) {
      const v = fila[nombre];
      if (v instanceof Date && !Number.isNaN(v.getTime())) {
        copia = copia ?? { ...fila };
        copia[nombre] = v.toISOString();
      }
    }
    return copia ?? fila;
  });
}`;
    case "conFechas":
      return String.raw`function conFechas(filas, nombre) {
  let alguna = false;
  for (const fila of filas) {
    const v = fila[nombre];
    if (v === null || v === undefined) continue;
    if (leerFechaIso(v) === null) return filas;
    alguna = true;
  }
  if (!alguna) return filas;
  return filas.map((fila) => {
    const fecha = leerFechaIso(fila[nombre]);
    return fecha ? { ...fila, [nombre]: fecha } : fila;
  });
}`;
    case "leerFechaIso":
      return String.raw`function leerFechaIso(valor) {
  if (typeof valor !== "string") return null;
  const patron = new RegExp(
    "^(\\d{4})-(\\d{2})-(\\d{2})" +
    "(?:[T ](\\d{2}):(\\d{2})" +
    "(?::(\\d{2})(?:\\.(\\d{1,9}))?)?" +
    "(Z|[+-]\\d{2}(?::?\\d{2})?)?)?$"
  );
  const m = patron.exec(valor.trim());
  if (!m) return null;
  const [, anio, mes, dia, hora, minuto, segundo, fraccion, zona] = m;
  const mesNumero = Number(mes);
  const diaNumero = Number(dia);
  if (mesNumero < 1 || mesNumero > 12) return null;
  if (diaNumero < 1 || diaNumero > 31) return null;
  if (hora !== undefined && (
    Number(hora) > 23 ||
    Number(minuto) > 59 ||
    Number(segundo ?? 0) > 59
  )) return null;
  let desfase = "Z";
  if (zona && zona !== "Z") {
    const digitos = zona.slice(1).replace(":", "");
    desfase = zona[0] + digitos.slice(0, 2) + ":" +
      (digitos.slice(2) || "00");
  }
  const tiempo = hora === undefined
    ? "00:00:00"
    : hora + ":" + minuto + ":" + (segundo ?? "00");
  const milis = (fraccion ?? "").slice(0, 3).padEnd(3, "0");
  const fecha = new Date(
    anio + "-" + mes + "-" + dia + "T" + tiempo + "." + milis + desfase
  );
  if (Number.isNaN(fecha.getTime())) return null;
  const calendario = new Date(
    Date.UTC(Number(anio), mesNumero - 1, diaNumero)
  );
  if (calendario.getUTCMonth() + 1 !== mesNumero) return null;
  if (calendario.getUTCDate() !== diaNumero) return null;
  return fecha;
}`;
    case "giroAutomatico":
      return String.raw`function giroAutomatico(valores) {
  return new Set(valores).size > 8 ? -45 : 0;
}`;
    case "margenParaCifras":
      return String.raw`function margenParaCifras(valores) {
  const cifras = valores
    .map((v) => (typeof v === "number" ? v : Number(v)))
    .filter((v) => Number.isFinite(v));
  if (cifras.length === 0) return 36;
  const mayor = Math.max(...cifras.map((v) => Math.abs(v)));
  if (mayor >= 1000) return margenParaCifraCompacta(mayor);
  const texto = Math.round(mayor).toLocaleString();
  return Math.max(36, texto.length * 8 + 20);
}`;
    case "margenParaCifraCompacta":
      return String.raw`function margenParaCifraCompacta(cifra) {
  if (!Number.isFinite(cifra) || cifra <= 0) return 36;
  const texto = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(cifra);
  return Math.max(36, texto.length * 8 + 16);
}`;
    case "margenParaNombres":
      return String.raw`function margenParaNombres(valores) {
  const nombres = [...new Set(valores.map((v) => String(v ?? "")))];
  if (nombres.length === 0) return 52;
  let ancho = 0;
  const lienzo = document.createElement("canvas").getContext("2d");
  if (lienzo) {
    lienzo.font = ${FONT_LITERAL};
    const anchos = nombres.map((n) => lienzo.measureText(n).width);
    ancho = Math.max(...anchos);
  }
  if (!Number.isFinite(ancho) || ancho <= 0) {
    ancho = Math.max(...nombres.map((n) => n.length * 6));
  }
  return Math.max(52, Math.min(110, Math.ceil(ancho + 20)));
}`;
    case "margenParaEtiquetas":
      return String.raw`function margenParaEtiquetas(valores, giro) {
  const etiquetas = [...new Set(valores.map((v) => String(v)))];
  if (giro === 0 || etiquetas.length === 0) return 36;
  const largo = Math.max(...etiquetas.map((e) => e.length));
  const angulo = Math.abs(giro) * (Math.PI / 180);
  return Math.max(36, Math.ceil(largo * 6 * Math.sin(angulo)) + 12);
}`;
    case "etiquetasQueCaben":
      return String.raw`function etiquetasQueCaben(valores, espacio, giro, orden) {
  const presentes = valores.filter(
    (v) => v !== null && v !== undefined
  );
  if (presentes.length === 0) return undefined;
  if (!presentes.every((v) => typeof v === "string")) return undefined;
  const lista = orden
    ? orden.filter((v) => v !== null && v !== undefined)
    : [...new Set(presentes)].sort((a, b) =>
        String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  const largo = lista.reduce(
    (m, v) => Math.max(m, String(v).length),
    0
  );
  const paso = giro !== 0
    ? 14
    : Math.min(48, Math.max(20, largo * 6 + 10));
  const caben = Math.max(1, Math.floor(espacio / Math.max(1, paso)));
  if (lista.length <= caben) return undefined;
  const salto = Math.ceil(lista.length / caben);
  return lista.filter((_, i) => i % salto === 0);
}`;
    case "formatoDeEje":
      return String.raw`function formatoDeEje(nombre, valores) {
  if (valores.some((v) => v instanceof Date)) {
    return formatoDeFechas(valores);
  }
  return formatoDeNumeros(nombre, valores);
}`;
    case "formatoDeFechas":
      return String.raw`function formatoDeFechas(valores) {
  let menor = Infinity;
  let mayor = -Infinity;
  let conHora = false;
  for (const v of valores) {
    if (!(v instanceof Date) || Number.isNaN(v.getTime())) continue;
    const t = v.getTime();
    if (t % 86400000 !== 0) conHora = true;
    if (t < menor) menor = t;
    if (t > mayor) mayor = t;
  }
  if (!Number.isFinite(menor) || !Number.isFinite(mayor)) {
    return undefined;
  }
  const dias = (mayor - menor) / 86400000;
  const opciones =
    dias >= 6 * 365 ? { year: "numeric" }
    : dias >= 60 ? { month: "short", year: "numeric" }
    : dias >= 2 ? { day: "numeric", month: "short" }
    : conHora
      ? {
          day: "numeric", month: "short",
          hour: "2-digit", minute: "2-digit"
        }
      : { day: "numeric", month: "short" };
  const formato = new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    ...opciones
  });
  return (v) => formato.format(v);
}`;
    case "formatoDeNumeros":
      return String.raw`function formatoDeNumeros(nombre, valores) {
  if (formatoDeCifra(0, nombre, valores) === undefined) {
    return undefined;
  }
  return (v) => formatoDeCifra(v, nombre, valores) ?? v;
}`;
    case "formatoDeCifra":
      return String.raw`function formatoDeCifra(valor, nombre, valores) {
  const cifras = valores
    .map((v) => (typeof v === "number" ? v : Number(v)))
    .filter((v) => Number.isFinite(v));
  const mayor = cifras.length > 0
    ? Math.max(...cifras.map((v) => Math.abs(v)))
    : Math.abs(valor);
  const esPorcentaje =
    /pct|percent|percentage|porcentaje|tasa|rate|ratio/i.test(nombre);
  if (esPorcentaje) {
    const escalado = mayor <= 1 ? valor * 100 : valor;
    const decimales = Math.abs(escalado) >= 10 ? 0 : 1;
    return new Intl.NumberFormat("en-US", {
      maximumFractionDigits: decimales
    }).format(escalado) + "%";
  }
  if (mayor >= 1000) {
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1
    }).format(valor);
  }
  return undefined;
}`;
    case "mostrarLeyenda":
      return String.raw`function mostrarLeyenda(valores) {
  return new Set(valores.map((v) => String(v ?? ""))).size <= 8;
}`;
    case "sumasPorCategoria":
      return String.raw`function sumasPorCategoria(filas, categoria, valor) {
  const sumas = new Map();
  for (const fila of filas) {
    const clave = String(fila[categoria]);
    const bruto = fila[valor];
    const v = typeof bruto === "number" ? bruto : Number(bruto);
    sumas.set(
      clave,
      (sumas.get(clave) ?? 0) + (Number.isFinite(v) ? v : 0)
    );
  }
  return [...sumas.values()];
}`;
    case "mayorSuma":
      return String.raw`function mayorSuma(filas, categoria, valor) {
  if (filas.length === 0) return 0;
  const sumas = new Map();
  for (const fila of filas) {
    const clave = fila[categoria];
    const bruto = fila[valor];
    const v = typeof bruto === "number" ? bruto : Number(bruto);
    if (!Number.isFinite(v)) continue;
    sumas.set(clave, (sumas.get(clave) ?? 0) + v);
  }
  if (sumas.size === 0) return 0;
  return Math.max(...sumas.values());
}`;
    case "varianzaAlta":
      return String.raw`function varianzaAlta(valores) {
  const positivos = valores.filter((v) => v > 0);
  if (positivos.length < 2) return false;
  const menor = Math.min(...positivos);
  const mayor = Math.max(...positivos);
  return mayor / menor > 100;
}`;
    case "resumirPorCategoria":
      return String.raw`function resumirPorCategoria(
  filas, categoria, valor, reductor, grupo
) {
  const resumen = new Map();
  for (const fila of filas) {
    const clave = fila[categoria];
    const bruto = fila[valor];
    const v = typeof bruto === "number" ? bruto : Number(bruto);
    if (clave === undefined || clave === null) continue;
    if (!Number.isFinite(v)) continue;
    const g = grupo && fila[grupo] !== undefined && fila[grupo] !== null
      ? String(fila[grupo]) : undefined;
    const llave = String(clave) + "__" + (g ?? "");
    const actual = resumen.get(llave) ??
      { categoria: String(clave), grupo: g, cifras: [] };
    actual.cifras.push(v);
    resumen.set(llave, actual);
  }
  return [...resumen.values()].map((r) => ({
    categoria: r.categoria,
    valor: resumirValores(r.cifras, reductor),
    ...(r.grupo ? { grupo: r.grupo } : {})
  }));
}`;
    case "resumirValores":
      return String.raw`function resumirValores(cifras, reductor) {
  if (reductor === "sum" || reductor === "mean") {
    let total = 0;
    for (const v of cifras) total += v;
    if (reductor === "sum") return total;
    return total / Math.max(cifras.length, 1);
  }
  return d3[reductor](cifras);
}`;
    case "celdasDelCartograma":
      return String.raw`function celdasDelCartograma(
  filas, columnaX, columnaY, valor, etiqueta
) {
  const numero = (v) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const celdas = filas.flatMap((fila) => {
    const x = numero(fila[columnaX]);
    const y = numero(fila[columnaY]);
    const v = numero(fila[valor]);
    if (x === null || y === null || v === null) return [];
    const hayEtiqueta = etiqueta &&
      fila[etiqueta] !== undefined && fila[etiqueta] !== null;
    const texto = hayEtiqueta ? String(fila[etiqueta]) : null;
    return [{ x, y, valor: v, etiqueta: texto }];
  });
  if (celdas.length === 0) {
    throw new Error(${JSON.stringify(t("charts.errors.gridColumnsInvalid"))});
  }
  return celdas;
}`;
    case "esRazon":
      return String.raw`function esRazon(celdas) {
  const v = celdas.map((c) => c.valor);
  return v.length > 0 && v.every((x) => x > 0) &&
    Math.min(...v) < 1 && Math.max(...v) > 1;
}`;
    case "formatoDeCelda":
      return String.raw`function formatoDeCelda(valor, razon) {
  if (razon) {
    const cambio = (valor - 1) * 100;
    const redondeado = Math.abs(cambio) >= 10
      ? Math.round(cambio)
      : Math.round(cambio * 10) / 10;
    return (redondeado > 0 ? "+" : "") + redondeado + "%";
  }
  if (Math.abs(valor) >= 1000) {
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1
    }).format(valor);
  }
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.abs(valor) >= 10 ? 0 : 1
  }).format(valor);
}`;
    case "textoDeCelda":
      return String.raw`function textoDeCelda(razon) {
  return (celda) => formatoDeCelda(celda.valor, razon);
}`;
    case "tituloDeCelda":
      return String.raw`function tituloDeCelda(razon) {
  return (celda) => celda.etiqueta
    ? celda.etiqueta + ": " + formatoDeCelda(celda.valor, razon)
    : "(" + celda.x + ", " + celda.y + "): " +
      formatoDeCelda(celda.valor, razon);
}`;
    case "ordenPorValor":
      return String.raw`function ordenPorValor(
  filas, categoria, valor, reductor, sentido, color
) {
  const conValor = [];
  const sinValor = [];
  const vacias = [];
  const grupos = d3.group(filas, (fila) => fila[categoria]);
  for (const [clave, grupo] of grupos) {
    if (clave === null || clave === undefined) {
      vacias.push(clave);
      continue;
    }
    const total = color
      ? d3.sum(
          d3.rollup(
            grupo,
            (g) => reducir(columna(g, valor), reductor),
            (fila) => fila[color]
          ).values()
        )
      : reducir(columna(grupo, valor), reductor);
    (Number.isFinite(total) ? conValor : sinValor).push([clave, total]);
  }
  const porClave = (a, b) => d3.ascending(a[0], b[0]);
  conValor.sort((a, b) =>
    (sentido === "desc" ? b[1] - a[1] : a[1] - b[1]) || porClave(a, b));
  sinValor.sort(porClave);
  const claves = [...conValor, ...sinValor].map(([clave]) => clave);
  return claves.concat(vacias);
}`;
    case "reducir":
      return String.raw`function reducir(valores, reductor) {
  return d3[reductor](valores);
}`;
    case "formatoDeValor":
      return String.raw`function formatoDeValor(nombre, valores) {
  const delEje = formatoDeNumeros(nombre, valores);
  if (delEje) return (v) => String(delEje(v));
  const formato = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2
  });
  return (v) => formato.format(v);
}`;
    case "textoDelValor":
      return String.raw`function textoDelValor(reductor, formato) {
  return (grupo) => formato(reducir(grupo, reductor));
}`;
    case "textoDelPunto":
      return String.raw`function textoDelPunto(formato) {
  return (punto) => formato(punto.valor);
}`;
    case "comoEnCrearGrafica":
      return String.raw`function comoEnCrearGrafica(grafica) {
  grafica.style.color = ${JSON.stringify(chartTheme.colors.text)};
  grafica.style.background = ${JSON.stringify(chartTheme.colors.paper)};
  const leyenda = grafica.querySelector(".plot-d6a7b5-swatches-wrap");
  const primerEstilo = grafica.querySelector("style");
  if (leyenda && primerEstilo) {
    const compacta = document.createElement("style");
    compacta.textContent = [
      "",
      ":where(.plot-d6a7b5-swatches) { font-size: 9px !important; line-height: 1.05; margin-bottom: 0.35em !important; }",
      ":where(.plot-d6a7b5-swatches-wrap) { align-items: flex-start !important; min-height: 22px !important; gap: 4px 6px; max-width: 100%; justify-content: flex-start !important; }",
      ":where(.plot-d6a7b5-swatches-wrap .plot-d6a7b5-swatch) { margin-right: 0 !important; max-width: 180px; white-space: normal; overflow: visible; text-overflow: clip; line-height: 1.15; }",
      ":where(.plot-d6a7b5-swatch > svg) { width: 10px; height: 10px; margin-right: 0.35em !important; flex: none; }",
      ""
    ].join("\n");
    primerEstilo.after(compacta);
  }
  return grafica;
}`;
  }
}

/** The exact JavaScript text of one helper (a function declaration, no trailing newline). */
export function helperSource(name: HelperName): string {
  const text = build(name);
  if (typeof text !== "string") throw new Error("unknown helper");
  return text;
}
