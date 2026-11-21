/**
 * Recetas del catálogo de gráficas de la casa, como texto, exactamente como las entrega su botón «Copiar»
 * (`dedent(f.receta.toString())`), con la lógica de sus datos de ejemplo. Solo para pruebas del sandbox.
 * Fuente: extracto del catálogo del 2026-11-20 (fichas `barras`, `agrupadas`, `cifra` y `lineas`).
 */
import * as d3 from "d3";

type Fila = Record<string, unknown>;

export interface HouseRecipe {
  id: string;
  /** Texto de la receta tal como lo copia el catálogo. */
  code: string;
  /** Filas de ejemplo de la ficha. */
  rows: () => Fila[];
}

export const barras: HouseRecipe = {
  id: "barras",
  code: "function (datos, width) {\n    const techo = Math.min(d3.max(datos, (d) => d.valor) * 1.12, 100)\n    return Plot.plot({\n      title: titulo(\"Asistencia escolar por grupo de edad\"),\n      subtitle: subtitulo(\"Mujeres · 2024 · Nacional\"),\n      caption: pie(\"INEGI, ENIGH 2024 (datos de ejemplo). Cada barra es el porcentaje del grupo que asiste a la escuela.\"),\n      style: ESTILO, width: Math.max(width, 560), height: 300,\n      marginTop: 10, marginRight: 12, marginBottom: 46, marginLeft: 58,\n      x: { label: \"Edad (años)\" },\n      y: { domain: [0, techo], grid: true, label: \"%\" },\n      marks: [\n        Plot.ruleY([0], { stroke: T.gris.regla }),\n        Plot.barY(datos, { x: \"grupo\", y: \"valor\", fill: T.rojo, fillOpacity: 0.9, insetLeft: 6, insetRight: 6 }),\n        Plot.text(datos, { x: \"grupo\", y: \"valor\", dy: -9, fontSize: TIPO.valor, fontWeight: 600, fill: \"currentColor\", ...HALO,\n          text: (d) => formatear(d.valor) + (d.fragil ? \" *\" : \"\") }),\n        Plot.barY(datos, Plot.pointerX({ x: \"grupo\", y: \"valor\", fill: \"none\", stroke: T.gris.tinta, strokeWidth: 1.8,\n          insetLeft: 6, insetRight: 6, maxRadius: Infinity })),\n        Plot.tip(datos, Plot.pointerX({ x: \"grupo\", y: \"valor\", maxRadius: Infinity, ...GLOBO,\n          title: (d) => `Edad: ${d.grupo} años\\n${formatear(d.valor)}\\nPoblación: ${poblacion(d.num)}` })),\n      ],\n    })\n  }",
  rows: () =>
    ([["3 a 5", 64.8], ["6 a 11", 97.6], ["12 a 14", 93.1], ["15 a 17", 76.4], ["18 a 24", 33.9]] as [string, number][])
      .map(([grupo, valor], i) => ({ grupo, valor, num: valor * 2.1e5 * (i + 2), fragil: i === 0 })),
};

export const agrupadas: HouseRecipe = {
  id: "agrupadas",
  code: "function (datos, width) {\n    const SEXOS = [\"Mujeres\", \"Hombres\"]\n    return Plot.plot({\n      title: titulo(\"Participación laboral por escolaridad\"),\n      subtitle: subtitulo(\"Población de 25 a 64 años · 2024\"),\n      caption: pie(\"INEGI, ENOE 2024 (datos de ejemplo). Cada barra es el porcentaje que trabaja o busca trabajo.\"),\n      style: ESTILO, width: Math.max(width, 560), height: 300,\n      marginTop: 10, marginRight: 12, marginBottom: 46, marginLeft: 58,\n      fx: { label: null, padding: 0.15, domain: [\"Primaria\", \"Secundaria\", \"Media superior\", \"Superior\"] },\n      x: { axis: null, domain: SEXOS },\n      y: { domain: [0, 100], grid: true, label: \"%\" },\n      color: { domain: SEXOS, range: [T.parSexo.mujeres, T.parSexo.hombres], legend: true },\n      marks: [\n        Plot.ruleY([0], { stroke: T.gris.regla }),\n        Plot.barY(datos, { fx: \"escolaridad\", x: \"sexo\", y: \"valor\", fill: \"sexo\", fillOpacity: 0.9, insetLeft: 3, insetRight: 3 }),\n        Plot.text(datos, { fx: \"escolaridad\", x: \"sexo\", y: \"valor\", dy: -9, fontSize: TIPO.etiqueta, fontWeight: 600,\n          fill: \"currentColor\", ...HALO, text: (d) => punto(d.valor, 1) }),\n        Plot.barY(datos, Plot.pointerX({ fx: \"escolaridad\", x: \"sexo\", y: \"valor\", fill: \"none\", stroke: T.gris.tinta,\n          strokeWidth: 1.8, insetLeft: 3, insetRight: 3, maxRadius: Infinity })),\n        Plot.tip(datos, Plot.pointerX({ fx: \"escolaridad\", x: \"sexo\", y: \"valor\", maxRadius: Infinity, ...GLOBO,\n          title: (d) => `${d.escolaridad}\\n${d.sexo}\\n${formatear(d.valor)}\\nPoblación: ${poblacion(d.num)}` })),\n      ],\n    })\n  }",
  rows: () =>
    ["Primaria", "Secundaria", "Media superior", "Superior"].flatMap((escolaridad, i) =>
      ([["Mujeres", 34 + i * 9.5], ["Hombres", 72 + i * 3]] as [string, number][])
        .map(([sexo, valor]) => ({ escolaridad, sexo, valor, num: valor * 1.3e5 }))),
};

export const cifra: HouseRecipe = {
  id: "cifra",
  code: "function (datos, width) {\n    const ultimo = datos.at(-1), previo = datos.at(-2)\n    const cambio = ultimo.valor - previo.valor\n    const caja = document.createElement(\"div\")\n    caja.style.cssText = `font-family:${FUENTE};color:${T.tinta};background:${T.superficie};padding:6px 2px`\n    caja.append(\n      bloque(\"div\", `font:600 12px/1.4 ${FUENTE};letter-spacing:.06em;text-transform:uppercase;color:${T.tintaSuave}`, \"Tasa de desocupación · 2024\"),\n      bloque(\"div\", `font:800 46px/1.1 ${FUENTE};color:${T.rojo};font-variant-numeric:tabular-nums;margin:4px 0`, formatear(ultimo.valor)),\n      bloque(\"div\", `font:600 13px/1.4 ${FUENTE};color:${colorCambio(cambio, \"bajo\")}`, `${diferencia(cambio)} puntos respecto a ${previo.anio}`),\n      Plot.plot({\n        width: Math.min(width, 360), height: 64, margin: 6, axis: null, style: ESTILO,\n        marks: [\n          Plot.lineY(datos, { x: \"anio\", y: \"valor\", stroke: T.gris.trazo, strokeWidth: 1.5, curve: \"monotone-x\" }),\n          Plot.dot(datos, Plot.selectLast({ x: \"anio\", y: \"valor\", fill: T.rojo, r: 3.5 })),\n        ],\n      }),\n      bloque(\"p\", `margin:.4rem 0 0;font:12.5px/1.5 ${FUENTE};color:${T.tintaSuave}`, \"INEGI, ENOE (datos de ejemplo). La línea va de 2005 a 2024.\")\n    )\n    return caja\n  }",
  rows: () =>
    d3.range(2005, 2025).map((anio, i) => ({ anio, valor: 3.6 + Math.sin(i / 3) * 0.6 + (i > 3 && i < 8 ? 1.4 : 0) - i * 0.03 })),
};

export const lineas: HouseRecipe = {
  id: "lineas",
  code: "function (datos, width) {\n    const SERIES = [\"Mujeres\", \"Hombres\"]\n    return Plot.plot({\n      title: titulo(\"Tasa de desocupación\"),\n      subtitle: subtitulo(\"2005 - 2024 · promedio anual\"),\n      caption: pie(\"INEGI, ENOE (datos de ejemplo). Cada línea es el porcentaje de la población activa sin trabajo.\"),\n      style: ESTILO, width: Math.max(width, 560), height: 320,\n      marginTop: 24, marginRight: 128, marginBottom: 46, marginLeft: 58,\n      x: { label: null, tickFormat: String },\n      y: { grid: true, label: \"↑ %\", domain: [0, 7] },\n      color: { domain: SERIES, range: [T.parSexo.mujeres, T.parSexo.hombres] },\n      marks: [\n        Plot.ruleY([0], { stroke: T.gris.regla }),\n        Plot.lineY(datos, { x: \"anio\", y: \"valor\", stroke: \"serie\", strokeWidth: 2.6, curve: \"monotone-x\" }),\n        Plot.text(datos, Plot.selectLast({ x: \"anio\", y: \"valor\", z: \"serie\", textAnchor: \"start\", dx: 10, fontSize: TIPO.etiqueta,\n          fontWeight: 600, fill: \"serie\", ...HALO, text: (d) => `${d.serie}: ${formatear(d.valor)}` })),\n        Plot.ruleX(datos, Plot.pointerX({ x: \"anio\", stroke: T.gris.trazo, strokeDasharray: \"3 3\" })),\n        Plot.tip(datos, Plot.pointerX({ x: \"anio\", y: \"valor\", z: \"serie\", ...GLOBO,\n          title: (d) => `${d.anio}\\n${d.serie}\\n${formatear(d.valor)}` })),\n      ],\n    })\n  }",
  rows: () =>
    d3.range(2005, 2025).flatMap((anio, i) => ([["Mujeres", 3.9], ["Hombres", 3.4]] as [string, number][]).map(([serie, b], k) =>
      ({ anio, serie, valor: b + Math.sin(i / 3 + k) * 0.35 + (i > 3 && i < 7 ? 1.3 : 0) - i * 0.03 + (i === 15 ? 0.9 : 0) }))),
};

export const houseRecipes: HouseRecipe[] = [barras, agrupadas, cifra, lineas];

/** Receta pequeña (no es del catálogo) que usa `d3.sankey()` sobre filas `{ source, target, value }`. */
export const sankeyRecipe: HouseRecipe = {
  id: "sankey",
  code: [
    "function (datos, width) {",
    "  const nombres = Array.from(new Set(datos.flatMap((d) => [d.source, d.target])))",
    "  const { nodes, links } = d3.sankey().nodeId((d) => d.name).nodeWidth(12).nodePadding(10)",
    "    .extent([[1, 1], [width - 1, 280]])({",
    "      nodes: nombres.map((name) => ({ name })),",
    "      links: datos.map((d) => ({ ...d })),",
    "    })",
    "  return Plot.plot({",
    "    style: ESTILO, width, height: 300, axis: null,",
    "    x: { domain: [0, width] }, y: { domain: [280, 0] },",
    "    marks: [",
    "      Plot.rect(nodes, { x1: \"x0\", x2: \"x1\", y1: \"y0\", y2: \"y1\", fill: T.rojo }),",
    "      Plot.link(links, { x1: (d) => d.source.x1, y1: (d) => d.y0, x2: (d) => d.target.x0, y2: (d) => d.y1,",
    "        stroke: T.gris.trazo, strokeOpacity: 0.5, strokeWidth: (d) => Math.max(1, d.width) }),",
    "    ],",
    "  })",
    "}",
  ].join("\n"),
  rows: () => [
    { source: "Primaria", target: "Secundaria", value: 80 },
    { source: "Primaria", target: "Sin estudios", value: 20 },
    { source: "Secundaria", target: "Media superior", value: 55 },
    { source: "Secundaria", target: "Sin estudios", value: 25 },
  ],
};
