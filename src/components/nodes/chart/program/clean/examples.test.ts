import { describe, expect, it } from "vitest";
import { buildCodeStepStarter } from "../../CodeChartStep";
import { getGoldenDataset } from "../../goldens/datasets";
import { ACCEPTANCE, EQUIVALENCE_CASES, EXTRA_CASES, cleanCodeOf, cleanFormProblems, configFor, configOf } from "../equivalence/matrix";

/**
 * Exact-text snapshots of the clean code. Plain string equality: every expected text below was produced by running the
 * generator. Each case is also drawn in the frame and compared with the page by the equivalence suites (the matrix
 * cases and the extra cases of `equivalence/matrix.ts`). Every text is also checked against the form rules.
 */
function codeOf(result: ReturnType<typeof cleanCodeOf>): string {
  if (result.kind !== "code") throw new Error(`no code: ${result.kind}`);
  return result.code;
}

function matrixText(id: string): string {
  const equivalenceCase = EQUIVALENCE_CASES.find((c) => c.id === id);
  if (!equivalenceCase) throw new Error(`no matrix case ${id}`);
  const dataset = getGoldenDataset(equivalenceCase.base.datasetId);
  return codeOf(cleanCodeOf(configOf(equivalenceCase), dataset.columns, dataset.rows, equivalenceCase.base.size));
}

function extraText(id: string): string {
  const extra = EXTRA_CASES.find((c) => c.id === id);
  if (!extra) throw new Error(`no extra case ${id}`);
  return codeOf(cleanCodeOf(extra.config, extra.columns, extra.rows, extra.size));
}

// ── the acceptance example ──
const ACCEPTANCE_DEFAULT = `Plot.plot({
  width,
  height,
  marginBottom: 59,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { tickRotate: -45, label: null },
  y: { label: "price" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`;

const ACCEPTANCE_DESC_VALUES = `const orden = d3.groupSort(datos, (g) => -d3.mean(g, (d) => d.price), (d) => d.product);
Plot.plot({
  width,
  height,
  marginBottom: 59,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, tickRotate: -45, label: null },
  y: { label: "price" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price",
      fill: "#14b8a6"
    })),
    Plot.text(datos, Plot.groupX(
      {
        y: "mean",
        text: (v) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(d3.mean(v))
      },
      { x: "product", y: "price", text: "price", dy: -4, lineAnchor: "bottom" }
    )),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`;

describe("clean code: the acceptance example", () => {
  const config = configFor("vertical-bar", { xColumn: "product", yColumn: "price" });

  it("prints the same text at 340 x 220, 400 x 220 and 600 x 300", () => {
    for (const size of [{ width: 340, height: 220 }, { width: 400, height: 220 }, { width: 600, height: 300 }]) {
      expect(codeOf(cleanCodeOf(config, ACCEPTANCE.columns, ACCEPTANCE.rows, size)), `${size.width} x ${size.height}`).toBe(ACCEPTANCE_DEFAULT);
    }
    expect(cleanFormProblems(ACCEPTANCE_DEFAULT)).toEqual([]);
  });

  it("with «Orden: de mayor a menor» and «Mostrar los valores»", () => {
    const ordered = configFor("vertical-bar", { xColumn: "product", yColumn: "price" }, { order: "desc", showValues: true });
    for (const size of [{ width: 340, height: 220 }, { width: 400, height: 220 }, { width: 600, height: 300 }]) {
      expect(codeOf(cleanCodeOf(ordered, ACCEPTANCE.columns, ACCEPTANCE.rows, size)), `${size.width} x ${size.height}`).toBe(ACCEPTANCE_DESC_VALUES);
    }
    expect(cleanFormProblems(ACCEPTANCE_DESC_VALUES)).toEqual([]);
  });
});

// ── one case per type, and the settings ──
const MATRIX_TEXTS: [label: string, id: string, expected: string][] = [
  [
    "vertical-bar, 60 long labels (tick thinning by width)",
    "default:vertical-bar.cats60.x-departamento.y-presupuesto.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 140,
  marginLeft: 40,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    tickRotate: -45,
    label: null,
    ticks: d3.sort(new Set(datos.map((d) => d.departamento)))
      .filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 40) / 14)) === 0)
  },
  y: {
    label: "presupuesto",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "departamento",
      y: "presupuesto",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "departamento",
      y: "presupuesto"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "vertical-bar, percentage-like name",
    "default:vertical-bar.ventas5.x-producto.y-tasa_conversion.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: null },
  y: {
    label: "tasa_conversion",
    tickFormat: (d) => new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(d * 100) >= 10 ? 0 : 1 })
      .format(d * 100) + "%"
  },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "producto",
      y: "tasa_conversion",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "producto",
      y: "tasa_conversion"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "vertical-bar, DATE column as category (guarded toISOString)",
    "default:vertical-bar.fechaCat.x-fecha.y-ingresos.400x220",
    `const filas = datos.map((d) => ({ ...d, fecha: d.fecha instanceof Date ? d.fecha.toISOString() : d.fecha }));
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 48,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: null,
    ticks: d3.sort(new Set(filas.map((d) => d.fecha)))
      .filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 48) / 48)) === 0)
  },
  y: {
    label: "ingresos",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.barY(filas, Plot.groupX({ y: "sum" }, {
      x: "fecha",
      y: "ingresos",
      fill: "#14b8a6"
    })),
    Plot.tip(filas, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "fecha",
      y: "ingresos"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "horizontal-bar",
    "default:horizontal-bar.ventas5.x-precio_medio.y-producto.color-region.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 56,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: "precio_medio" },
  y: { label: null },
  color: { legend: true, marginLeft: 56 },
  marks: [
    Plot.barX(datos, Plot.groupY({ x: "sum" }, {
      y: "producto",
      x: "precio_medio",
      fill: "region"
    })),
    Plot.ruleX([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "grouped-bar (legend)",
    "default:grouped-bar.ventas5.y-ventas.color-producto.facet-region.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 38,
  marginLeft: 56,
  style: { fontSize: "10px" },
  grid: true,
  fx: { tickRotate: -45, label: null },
  x: { axis: null },
  y: {
    label: "ventas",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  color: { legend: true, marginLeft: 56 },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "producto",
      y: "ventas",
      fill: "producto",
      fx: "region"
    })),
    Plot.ruleY([0])
  ]
})`,
  ],
  [
    "stacked-bar, high variance (log)",
    "default:stacked-bar.stackHi.x-periodo.y-monto.color-segmento.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 64,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: null },
  y: {
    type: "log",
    label: "monto",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  color: { legend: true, marginLeft: 64 },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "periodo",
      y: "monto",
      fill: "segmento",
      sort: { x: "y", reduce: "sum", reverse: true }
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "periodo",
      y: "monto",
      fill: "segmento"
    }))),
    Plot.ruleY([0])
  ]
})`,
  ],
  [
    "histogram",
    "default:histogram.ventas5.x-ventas.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "ventas",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  y: { label: "Frecuencia" },
  marks: [
    Plot.rectY(datos, Plot.binX({ y: "count" }, {
      x: "ventas",
      fill: "#14b8a6"
    })),
    Plot.ruleY([0])
  ]
})`,
  ],
  [
    "temporal-histogram, ISO text",
    "default:temporal-histogram.isoTxt.x-marca.400x220",
    `const filas = datos.map((d) => ({ ...d, marca: d.marca == null ? d.marca : new Date(d.marca + "Z") }));
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "marca",
    tickFormat: new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      .format
  },
  y: { label: "Frecuencia" },
  marks: [
    Plot.rectY(filas, Plot.binX({ y: "count" }, {
      x: "marca",
      fill: "#14b8a6"
    })),
    Plot.ruleY([0])
  ]
})`,
  ],
  [
    "line-chart, DATE column",
    "default:line-chart.fecha90.x-fecha.y-valor.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "fecha",
    tickFormat: new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "short", year: "numeric" }).format
  },
  y: { label: "valor" },
  marks: [
    Plot.line(datos, { x: "fecha", y: "valor", stroke: "#14b8a6" })
  ]
})`,
  ],
  [
    "line-chart, text dates (filas with + \"Z\", guarded)",
    "default:line-chart.isoTxt.x-marca.y-carga.400x220",
    `const filas = datos.map((d) => ({ ...d, marca: d.marca == null ? d.marca : new Date(d.marca + "Z") }));
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "marca",
    tickFormat: new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      .format
  },
  y: { label: "carga" },
  marks: [
    Plot.line(filas, { x: "marca", y: "carga", stroke: "#14b8a6" })
  ]
})`,
  ],
  [
    "multi-series-line (legend)",
    "default:multi-series-line.fecha90.x-fecha.y-valor.color-serie.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "fecha",
    tickFormat: new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "short", year: "numeric" }).format
  },
  y: { label: "valor" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.line(datos, { x: "fecha", y: "valor", stroke: "serie" })
  ]
})`,
  ],
  [
    "area-chart",
    "default:area-chart.fecha10y.x-fecha.y-valor.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 48,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "fecha",
    tickFormat: new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", year: "numeric" }).format
  },
  y: {
    label: "valor",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.areaY(datos, { x: "fecha", y: "valor", fill: "#14b8a6" }),
    Plot.line(datos, { x: "fecha", y: "valor", stroke: "#0d9488" })
  ]
})`,
  ],
  [
    "scatterplot",
    "default:scatterplot.dispersion.x-x_valor.y-y_valor.color-grupo.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: "x_valor" },
  y: { label: "y_valor" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.dot(datos, { x: "x_valor", y: "y_valor", fill: "grupo" })
  ]
})`,
  ],
  [
    "bubble-chart",
    "default:bubble-chart.dispersion.x-x_valor.y-y_valor.size-tam.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: "x_valor" },
  y: { label: "y_valor" },
  marks: [
    Plot.dot(datos, { x: "x_valor", y: "y_valor", fill: "#14b8a6", r: "tam" })
  ]
})`,
  ],
  [
    "dot-comparison, summarised data, colour",
    "default:dot-comparison.ventas5.x-producto.y-precio_medio.color-region.400x220",
    `const puntos = d3.rollups(
  datos,
  (v) => ({ categoria: v[0].producto, valor: d3.sum(v, (d) => d.precio_medio), grupo: v[0].region }),
  (d) => d.producto + "__" + d.region
).map(([, punto]) => punto);
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: null },
  y: { label: "precio_medio" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.ruleY([0]),
    Plot.dot(puntos, { x: "categoria", y: "valor", fill: "grupo" }),
    Plot.tip(puntos, Plot.pointerX({
      x: "categoria",
      y: "valor",
      fill: "grupo"
    }))
  ]
})`,
  ],
  [
    "dot-comparison, order desc",
    "setting:dot-comparison.ventas5.x-producto.y-ventas.400x220:order=desc",
    `const puntos = d3.rollups(
  datos,
  (v) => ({ categoria: v[0].producto, valor: d3.sum(v, (d) => d.ventas) }),
  (d) => d.producto
).map(([, punto]) => punto);
const orden = d3.groupSort(puntos, (g) => -d3.sum(g, (d) => d.valor), (d) => d.categoria);
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 56,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, label: null },
  y: {
    label: "ventas",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.ruleY([0]),
    Plot.dot(puntos, { x: "categoria", y: "valor", fill: "#14b8a6" }),
    Plot.tip(puntos, Plot.pointerX({ x: "categoria", y: "valor" }))
  ]
})`,
  ],
  [
    "beeswarm",
    "default:beeswarm.enjambre.x-salario.color-nivel.middle.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "salario",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.dot(datos, Plot.dodgeY("middle", { x: "salario", fill: "nivel" }))
  ]
})`,
  ],
  [
    "box-plot",
    "default:box-plot.cajas.x-lote.y-peso.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: "lote" },
  y: { label: "peso" },
  marks: [
    Plot.boxY(datos, { x: "lote", y: "peso" })
  ]
})`,
  ],
  [
    "faceted-dodge",
    "default:faceted-dodge.facetas.x-edad.facet-ciudad.color-nivel.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  fx: { label: null },
  x: { axis: null },
  y: { label: "edad" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.dot(datos, Plot.dodgeX("middle", {
      fx: "ciudad",
      y: "edad",
      fill: "nivel"
    }))
  ]
})`,
  ],
  [
    "barcode-strip-plot",
    "default:barcode-strip-plot.enjambre.x-salario.y-nivel.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 52,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "salario",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  y: { domain: new Set(datos.map((d) => d.nivel)), reverse: true, label: null },
  marks: [
    Plot.tickX(datos, { x: "salario", y: "nivel", stroke: "#14b8a6" })
  ]
})`,
  ],
  [
    "heatmap, value column",
    "default:heatmap.calor.x-dia.y-franja.color-visitas.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 74,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "dia",
    ticks: d3.sort(new Set(datos.map((d) => d.dia)))
      .filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 74) / 48)) === 0)
  },
  y: { label: null },
  color: { zero: true, scheme: "blues", legend: true, label: "visitas" },
  marks: [
    Plot.cell(datos, Plot.group({ fill: "median" }, {
      x: "dia",
      y: "franja",
      fill: "visitas",
      inset: 0.5,
      sort: { y: "fill" }
    }))
  ]
})`,
  ],
  [
    "heatmap, count",
    "default:heatmap.calor.x-dia.y-franja.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 74,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "dia",
    ticks: d3.sort(new Set(datos.map((d) => d.dia)))
      .filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 74) / 48)) === 0)
  },
  y: { label: null },
  color: { zero: true, scheme: "blues", legend: true, label: "Conteo" },
  marks: [
    Plot.cell(datos, Plot.group({ fill: "count" }, {
      x: "dia",
      y: "franja",
      inset: 0.5,
      sort: { y: "fill" }
    }))
  ]
})`,
  ],
  [
    "grid-cartogram, ratio, labels, values (no celdas line)",
    "default:grid-cartogram.cartRatio.x-columna.y-fila.color-indice.label-nombre.400x220",
    `Plot.plot({
  width,
  height,
  margin: 12,
  style: { fontSize: "10px" },
  x: { axis: null },
  y: { axis: null },
  color: {
    type: "diverging-log",
    pivot: 1,
    scheme: "PiYG",
    legend: true,
    label: "indice"
  },
  marks: [
    Plot.cell(datos, {
      x: "columna",
      y: "fila",
      fill: "indice",
      inset: 1,
      stroke: "#ffffff",
      tip: true,
      title: (d) => d.nombre + ": " + (
        new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 })
          .format(Math.abs((d.indice - 1) * 100) >= 10
            ? Math.round((d.indice - 1) * 100)
            : Math.round((d.indice - 1) * 100 * 10) / 10) + "%"
      )
    }),
    Plot.text(datos, {
      x: "columna",
      y: "fila",
      text: "nombre",
      dy: -5,
      fontSize: 9,
      fontWeight: 700,
      lineWidth: 8,
      fill: "#0f172a"
    }),
    Plot.text(datos, {
      x: "columna",
      y: "fila",
      text: (d) => new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 })
        .format(Math.abs((d.indice - 1) * 100) >= 10
          ? Math.round((d.indice - 1) * 100)
          : Math.round((d.indice - 1) * 100 * 10) / 10) + "%",
      dy: 8,
      fontSize: 8.5,
      fontWeight: 500,
      lineWidth: 8,
      fill: "#475467"
    })
  ]
})`,
  ],
  [
    "grid-cartogram, plain, no labels",
    "default:grid-cartogram.cartPlainSin.x-columna.y-fila.color-indice.400x220",
    `Plot.plot({
  width,
  height,
  margin: 12,
  style: { fontSize: "10px" },
  x: { axis: null },
  y: { axis: null },
  color: {
    scheme: "blues",
    legend: true,
    label: "indice",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.cell(datos, {
      x: "columna",
      y: "fila",
      fill: "indice",
      inset: 1,
      stroke: "#ffffff",
      tip: true,
      title: (d) => "(" + d.columna + ", " + d.fila + "): " + (
        Math.abs(d.indice) >= 1000
          ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(d.indice)
          : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(d.indice)
      )
    }),
    Plot.text(datos, {
      x: "columna",
      y: "fila",
      text: (d) => Math.abs(d.indice) >= 1000
        ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(d.indice)
        : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(d.indice),
      fontSize: 10,
      fontWeight: 700,
      lineWidth: 8,
      fill: "#0f172a"
    })
  ]
})`,
  ],
  [
    "link-chart",
    "default:link-chart.enlaces.x-antes_x.y-antes_y.x2-despues_x.y2-despues_y.color-bloque.label-pais.400x220",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  x: {
    label: "antes_x",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  y: { label: "antes_y" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.link(datos, {
      x1: "antes_x",
      y1: "antes_y",
      x2: "despues_x",
      y2: "despues_y",
      stroke: "bloque",
      strokeOpacity: 0.7
    }),
    Plot.dot(datos, { x: "despues_x", y: "despues_y", fill: "#14b8a6", r: 4 }),
    Plot.text(datos, {
      x: "despues_x",
      y: "despues_y",
      text: "pais",
      dx: 8,
      textAnchor: "start"
    })
  ]
})`,
  ],
  [
    "setting: vertical labels",
    "setting:vertical-bar.ventas5.x-producto.y-ventas.400x220:xLabels=vertical",
    `Plot.plot({
  width,
  height,
  marginBottom: 48,
  marginLeft: 56,
  style: { fontSize: "10px" },
  grid: true,
  x: { tickRotate: -90, label: null },
  y: {
    label: "ventas",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "producto",
      y: "ventas",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "producto",
      y: "ventas"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "setting: horizontal-bar values",
    "setting:horizontal-bar.ventas5.x-ventas.y-producto.400x220:showValues=true",
    `Plot.plot({
  width,
  height,
  marginRight: 56,
  marginBottom: 36,
  marginLeft: 56,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "ventas",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  y: { label: null },
  marks: [
    Plot.barX(datos, Plot.groupY({ x: "sum" }, {
      y: "producto",
      x: "ventas",
      fill: "#14b8a6"
    })),
    Plot.text(datos, Plot.groupY(
      {
        x: "sum",
        text: (v) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(d3.sum(v))
      },
      { y: "producto", x: "ventas", text: "ventas", dx: 4, textAnchor: "start" }
    )),
    Plot.ruleX([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "setting: stacked order desc",
    "setting:stacked-bar.stackHi.x-periodo.y-monto.color-segmento.400x220:order=desc",
    `const orden = d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.monto), (d) => d.periodo);
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 64,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, label: null },
  y: {
    type: "log",
    label: "monto",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  color: { legend: true, marginLeft: 64 },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "periodo",
      y: "monto",
      fill: "segmento"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "periodo",
      y: "monto",
      fill: "segmento"
    }))),
    Plot.ruleY([0])
  ]
})`,
  ],
  [
    "setting: heatmap mean",
    "setting:heatmap.calor.x-dia.y-franja.color-visitas.400x220:aggregate=mean",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 74,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "dia",
    ticks: d3.sort(new Set(datos.map((d) => d.dia)))
      .filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 74) / 48)) === 0)
  },
  y: { label: null },
  color: { zero: true, scheme: "blues", legend: true, label: "visitas" },
  marks: [
    Plot.cell(datos, Plot.group({ fill: "mean" }, {
      x: "dia",
      y: "franja",
      fill: "visitas",
      inset: 0.5,
      sort: { y: "fill" }
    }))
  ]
})`,
  ],
  [
    "setting: cartogram without values",
    "setting:grid-cartogram.cartRatioSin.x-columna.y-fila.color-indice.400x220:showValues=false",
    `Plot.plot({
  width,
  height,
  margin: 12,
  style: { fontSize: "10px" },
  x: { axis: null },
  y: { axis: null },
  color: {
    type: "diverging-log",
    pivot: 1,
    scheme: "PiYG",
    legend: true,
    label: "indice"
  },
  marks: [
    Plot.cell(datos, {
      x: "columna",
      y: "fila",
      fill: "indice",
      inset: 1,
      stroke: "#ffffff",
      tip: true,
      title: (d) => "(" + d.columna + ", " + d.fila + "): " + (
        new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 })
          .format(Math.abs((d.indice - 1) * 100) >= 10
            ? Math.round((d.indice - 1) * 100)
            : Math.round((d.indice - 1) * 100 * 10) / 10) + "%"
      )
    })
  ]
})`,
  ],
];

describe("clean code: one case per type and the settings", () => {
  it.each(MATRIX_TEXTS)("%s", (_label, id, expected) => {
    expect(matrixText(id)).toBe(expected);
    expect(cleanFormProblems(expected)).toEqual([]);
  });
});

// ── the extra cases ──
// The dot comparison with blanks prints `v[0].categoria` and `(d) => d.categoria + ...` with no `String(...)`: that
// wrapper is printed only when some kept category is not a string, and every kept category of cats16 is one (the null
// row is filtered out and the blank is a string). This text is drawn equal to the page by the extra cases of the points
// suite.
const EXTRA_TEXTS: [label: string, id: string, expected: string][] = [
  [
    "order with blank and null categories (null tail)",
    "golden data vertical-bar cats16 {\"xColumn\":\"categoria\",\"yColumn\":\"valor\"} {\"order\":\"desc\"}",
    `const orden = [
  ...d3.groupSort(datos.filter((d) => d.categoria != null), (g) => -d3.sum(g, (d) => d.valor), (d) => d.categoria),
  ...new Set(datos.filter((d) => d.categoria == null).map((d) => d.categoria))
];
Plot.plot({
  width,
  height,
  marginBottom: 38,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, tickRotate: -45, label: null },
  y: { label: "valor" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "categoria",
      y: "valor",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "categoria",
      y: "valor"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "order, values and 60 thinned labels",
    "golden data vertical-bar cats60 {\"xColumn\":\"departamento\",\"yColumn\":\"presupuesto\"} {\"order\":\"desc\",\"showValues\":true}",
    `const orden = d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.presupuesto), (d) => d.departamento);
Plot.plot({
  width,
  height,
  marginBottom: 140,
  marginLeft: 40,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    domain: orden,
    tickRotate: -45,
    label: null,
    ticks: orden.filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 40) / 14)) === 0)
  },
  y: {
    label: "presupuesto",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "departamento",
      y: "presupuesto",
      fill: "#14b8a6"
    })),
    Plot.text(datos, Plot.groupX(
      {
        y: "sum",
        text: (v) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(d3.sum(v))
      },
      {
        x: "departamento",
        y: "presupuesto",
        text: "presupuesto",
        dy: -4,
        lineAnchor: "bottom"
      }
    )),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "departamento",
      y: "presupuesto"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "dot-comparison with blanks, colour, order and values",
    "golden data dot-comparison cats16 {\"xColumn\":\"categoria\",\"yColumn\":\"valor\",\"colorColumn\":\"grupo\"} {\"order\":\"desc\",\"showValues\":true}",
    `const puntos = d3.rollups(
  datos.filter((d) => d.categoria != null && d.valor != null && String(d.valor).trim() !== "" && Number.isFinite(+d.valor)),
  (v) => ({
    categoria: v[0].categoria,
    valor: d3.sum(v, (d) => +d.valor),
    ...(v[0].grupo != null && v[0].grupo !== "" ? { grupo: String(v[0].grupo) } : {})
  }),
  (d) => d.categoria + "__" + (d.grupo ?? "")
).map(([, punto]) => punto);
const orden = d3.groupSort(puntos, (g) => -d3.sum(g, (d) => d.valor), (d) => d.categoria);
Plot.plot({
  width,
  height,
  marginBottom: 38,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, tickRotate: -45, label: null },
  y: { label: "valor" },
  color: { legend: true, marginLeft: 44 },
  marks: [
    Plot.ruleY([0]),
    Plot.dot(puntos, { x: "categoria", y: "valor", fill: "grupo" }),
    Plot.text(puntos, {
      x: "categoria",
      y: "valor",
      text: (d) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(d.valor),
      dy: -8
    }),
    Plot.tip(puntos, Plot.pointerX({
      x: "categoria",
      y: "valor",
      fill: "grupo"
    }))
  ]
})`,
  ],
  [
    "dot-comparison on a DATE category with colour and order (folded, two const lines)",
    "date category colour desc",
    `const puntos = d3.rollups(
  datos,
  (v) => ({
    categoria: v[0].fecha instanceof Date ? v[0].fecha.toISOString() : v[0].fecha,
    valor: d3.sum(v, (d) => d.val),
    grupo: v[0].grupo
  }),
  (d) => (d.fecha instanceof Date ? d.fecha.toISOString() : d.fecha) + "__" + d.grupo
).map(([, punto]) => punto);
const orden = d3.groupSort(puntos, (g) => -d3.sum(g, (d) => d.valor), (d) => d.categoria);
Plot.plot({
  width,
  height,
  marginBottom: 114,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, tickRotate: -45, label: null },
  y: { label: "val" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.ruleY([0]),
    Plot.dot(puntos, { x: "categoria", y: "valor", fill: "grupo" }),
    Plot.tip(puntos, Plot.pointerX({
      x: "categoria",
      y: "valor",
      fill: "grupo"
    }))
  ]
})`,
  ],
  [
    "order with colour, sum and a floating-point near-tie (long form)",
    "near tie vertical-bar",
    `const orden = d3.groupSort(datos, (g) => -d3.sum(d3.rollup(g, (v) => d3.sum(v, (d) => d.val), (d) => d.grp).values()), (d) => d.cat);
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 72,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, label: null },
  y: {
    label: "val",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  color: { legend: true, marginLeft: 72 },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "cat",
      y: "val",
      fill: "grp"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "cat",
      y: "val",
      fill: "grp"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "order with the mean reducer and a category without values (guard)",
    "mean order guard desc",
    `const orden = [
  ...d3.groupSort(datos.filter((d) => d.cat != null), (g) => -(d3.mean(g, (d) => d.price) ?? -Infinity), (d) => d.cat),
  ...new Set(datos.filter((d) => d.cat == null).map((d) => d.cat))
];
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, label: null },
  y: { label: "price" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "cat",
      y: "price",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "cat",
      y: "price"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
  [
    "grid-cartogram with a null label (celdas kept)",
    "cartogram null label",
    `const celdas = datos.map((d) => ({ x: d.columna, y: d.fila, valor: d.indice, etiqueta: d.nombre == null ? null : String(d.nombre) }));
Plot.plot({
  width,
  height,
  margin: 12,
  style: { fontSize: "10px" },
  x: { axis: null },
  y: { axis: null },
  color: {
    type: "diverging-log",
    pivot: 1,
    scheme: "PiYG",
    legend: true,
    label: "indice"
  },
  marks: [
    Plot.cell(celdas, {
      x: "x",
      y: "y",
      fill: "valor",
      inset: 1,
      stroke: "#ffffff",
      tip: true,
      title: (d) => (d.etiqueta ? d.etiqueta : "(" + d.x + ", " + d.y + ")") + ": " + (
        new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 })
          .format(Math.abs((d.valor - 1) * 100) >= 10
            ? Math.round((d.valor - 1) * 100)
            : Math.round((d.valor - 1) * 100 * 10) / 10) + "%"
      )
    }),
    Plot.text(celdas, {
      x: "x",
      y: "y",
      text: "etiqueta",
      dy: -5,
      fontSize: 9,
      fontWeight: 700,
      lineWidth: 8,
      fill: "#0f172a"
    }),
    Plot.text(celdas, {
      x: "x",
      y: "y",
      text: (d) => new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", useGrouping: false, maximumFractionDigits: 1 })
        .format(Math.abs((d.valor - 1) * 100) >= 10
          ? Math.round((d.valor - 1) * 100)
          : Math.round((d.valor - 1) * 100 * 10) / 10) + "%",
      dy: 8,
      fontSize: 8.5,
      fontWeight: 500,
      lineWidth: 8,
      fill: "#475467"
    })
  ]
})`,
  ],
  [
    "barcode with a group legend",
    "golden data barcode-strip-plot ventas5 {\"xColumn\":\"ventas\",\"yColumn\":\"producto\",\"colorColumn\":\"region\"} {}",
    `Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 56,
  style: { fontSize: "10px" },
  grid: true,
  x: {
    label: "ventas",
    tickFormat: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format
  },
  y: {
    domain: new Set(datos.map((d) => d.producto)),
    reverse: true,
    label: null
  },
  color: { legend: true, marginLeft: 56 },
  marks: [
    Plot.ruleX([0], { stroke: "#94a3b8" }),
    Plot.tickX(datos, { x: "ventas", y: "producto", stroke: "region" })
  ]
})`,
  ],
  [
    "bar with colour, mean and order: the order sums each colour's mean",
    "bar with colour, mean and order",
    `const orden = d3.groupSort(datos, (g) => -d3.sum(d3.rollup(g, (v) => d3.mean(v, (d) => d.val), (d) => d.grp).values()), (d) => d.cat);
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { domain: orden, label: null },
  y: { label: "val" },
  color: { legend: true, marginLeft: 36 },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "cat",
      y: "val",
      fill: "grp"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "cat",
      y: "val",
      fill: "grp"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`,
  ],
];

describe("clean code: extra cases", () => {
  it.each(EXTRA_TEXTS)("%s", (_label, id, expected) => {
    expect(extraText(id)).toBe(expected);
    expect(cleanFormProblems(expected)).toEqual([]);
  });
});

// ── the starter of «Crear gráfica desde código» ──
const STARTER_WITH_ROWS = `// Gráfica con Observable Plot o con d3.
// Usa datos, width y height.
Plot.plot({
  width,
  height,
  marginBottom: 59,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { tickRotate: -45, label: null },
  y: { label: "price" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`;

const STARTER_WITHOUT_ROWS = `// Gráfica con Observable Plot o con d3.
// Usa datos, width y height.
Plot.plot({
  width,
  height,
  marginBottom: 36,
  marginLeft: 36,
  style: { fontSize: "10px" },
  grid: true,
  x: { label: null },
  y: { label: "valor" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: "categoria",
      y: "valor",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: "categoria",
      y: "valor"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`;

describe("clean code: the code-step starter", () => {
  it("with rows: the clean vertical bar of those rows", () => {
    expect(buildCodeStepStarter(ACCEPTANCE.columns, ACCEPTANCE.rows)).toBe(STARTER_WITH_ROWS);
    expect(cleanFormProblems(STARTER_WITH_ROWS)).toEqual([]);
  });

  it("without rows: the generic text", () => {
    expect(buildCodeStepStarter([], [])).toBe(STARTER_WITHOUT_ROWS);
    expect(cleanFormProblems(STARTER_WITHOUT_ROWS)).toEqual([]);
  });
});
