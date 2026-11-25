import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { generateChartCode } from "./generate";
import type { ChartSettings } from "../chartSettings";

const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

function generate(config: ChartConfig, columns: ColumnInfo[], settings: ChartSettings = {}) {
  const result = generateChartCode({ config, columns, settings });
  if (result.kind !== "code") throw new Error(`No code: ${result.kind}`);
  return result.code;
}

/** The program, without the helpers that follow the rules comment. */
function programPart(code: string): string {
  return code.split(`\n\n// ${t("charts.codegen.rules")}\n`)[0];
}

/** The helpers that follow the rules comment, in printed order. */
function helperNames(code: string): string[] {
  return [...code.matchAll(/^function (\w+)\(/gm)].map((match) => match[1]);
}

const barConfig: ChartConfig = { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "estado", yColumn: "ventas" };
const barColumns = [col("estado", "VARCHAR"), col("ventas", "DOUBLE")];

describe("the examples of the contract (2.6)", () => {
  it("(a) vertical-bar with the defaults", () => {
    const code = generate(barConfig, barColumns);
    expect(programPart(code)).toMatchInlineSnapshot(`
      "// Gráfica «Columnas» hecha con Observable Plot.
      // Usa datos, width y height.

      // Columnas de la gráfica.
      const categoria = "estado";
      const valor = "ventas";

      // Tamaño, con el mínimo de «Crear gráfica».
      const anchoGrafica = Math.max(340, width);
      const altoGrafica = Math.max(220, height);

      // Ajustes automáticos (sus reglas están al final).
      const categorias = columna(datos, categoria);
      const valores = columna(datos, valor);
      const margenIzquierdo = margenParaCifras(valores);
      const anchoDelEje = anchoGrafica - margenIzquierdo;
      const giro = giroAutomatico(categorias);

      const grafica = Plot.plot({
        width: anchoGrafica,
        height: altoGrafica,
        marginLeft: margenIzquierdo,
        marginBottom: margenParaEtiquetas(categorias, giro),
        grid: true,
        style: { fontSize: "10px", background: "transparent" },
        x: {
          tickRotate: giro,
          label: null,
          tickFormat: formatoDeEje(categoria, categorias),
          ticks: etiquetasQueCaben(categorias, anchoDelEje, giro)
        },
        y: { label: valor, tickFormat: formatoDeEje(valor, valores) },
        marks: [
          Plot.barY(datos, Plot.groupX({ y: "sum" }, {
            x: categoria,
            y: valor,
            fill: "#14b8a6"
          })),
          Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
            x: categoria,
            y: valor
          }))),
          Plot.ruleY([0], { stroke: "#94a3b8" })
        ]
      });
      return comoEnCrearGrafica(grafica);"
    `);
    expect(helperNames(code)).toEqual([
      "columna", "giroAutomatico", "margenParaCifras", "margenParaCifraCompacta", "margenParaEtiquetas",
      "etiquetasQueCaben", "formatoDeEje", "formatoDeFechas", "formatoDeNumeros", "formatoDeCifra", "comoEnCrearGrafica",
    ]);
  });

  it("(b) the same chart with descending order and values", () => {
    const code = generate(barConfig, barColumns, { order: "desc", showValues: true });
    expect(programPart(code)).toMatchInlineSnapshot(`
      "// Gráfica «Columnas» hecha con Observable Plot.
      // Usa datos, width y height.

      // Columnas de la gráfica.
      const categoria = "estado";
      const valor = "ventas";

      // Tamaño, con el mínimo de «Crear gráfica».
      const anchoGrafica = Math.max(340, width);
      const altoGrafica = Math.max(220, height);

      // Ajustes automáticos (sus reglas están al final).
      const categorias = columna(datos, categoria);
      const valores = columna(datos, valor);
      const margenIzquierdo = margenParaCifras(valores);
      const anchoDelEje = anchoGrafica - margenIzquierdo;
      const giro = giroAutomatico(categorias);
      const orden = ordenPorValor(
        datos,
        categoria,
        valor,
        "sum",
        "desc"
      );
      const textoDeBarra = textoDelValor(
        "sum",
        formatoDeValor(valor, valores)
      );

      const grafica = Plot.plot({
        width: anchoGrafica,
        height: altoGrafica,
        marginLeft: margenIzquierdo,
        marginBottom: margenParaEtiquetas(categorias, giro),
        grid: true,
        style: { fontSize: "10px", background: "transparent" },
        x: {
          domain: orden,
          tickRotate: giro,
          label: null,
          tickFormat: formatoDeEje(categoria, categorias),
          ticks: etiquetasQueCaben(
            categorias,
            anchoDelEje,
            giro,
            orden
          )
        },
        y: { label: valor, tickFormat: formatoDeEje(valor, valores) },
        marks: [
          Plot.barY(datos, Plot.groupX({ y: "sum" }, {
            x: categoria,
            y: valor,
            fill: "#14b8a6"
          })),
          Plot.text(datos, Plot.groupX(
            { y: "sum", text: textoDeBarra },
            {
              x: categoria,
              y: valor,
              text: valor,
              dy: -4,
              lineAnchor: "bottom"
            }
          )),
          Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
            x: categoria,
            y: valor
          }))),
          Plot.ruleY([0], { stroke: "#94a3b8" })
        ]
      });
      return comoEnCrearGrafica(grafica);"
    `);
    expect(helperNames(code)).toEqual([
      "columna", "giroAutomatico", "margenParaCifras", "margenParaCifraCompacta", "margenParaEtiquetas",
      "etiquetasQueCaben", "formatoDeEje", "formatoDeFechas", "formatoDeNumeros", "formatoDeCifra", "ordenPorValor", "reducir", "formatoDeValor",
      "textoDelValor", "comoEnCrearGrafica",
    ]);
  });

  it("(c) line-chart with a DATE column", () => {
    const code = generate(
      { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "ventas" },
      [col("fecha", "DATE"), col("ventas", "DOUBLE")],
    );
    expect(programPart(code)).toMatchInlineSnapshot(`
      "// Gráfica «Línea» hecha con Observable Plot.
      // Usa datos, width y height.

      // Columnas de la gráfica.
      const tiempo = "fecha";
      const valor = "ventas";

      // Las fechas escritas como texto se convierten en fechas, igual que en «Crear gráfica».
      const filas = conFechas(datos, tiempo);

      // Tamaño, con el mínimo de «Crear gráfica».
      const anchoGrafica = Math.max(340, width);
      const altoGrafica = Math.max(220, height);

      // Ajustes automáticos (sus reglas están al final).
      const tiempos = columna(filas, tiempo);
      const valores = columna(filas, valor);
      const margenIzquierdo = margenParaCifras(valores);
      const anchoDelEje = anchoGrafica - margenIzquierdo;

      const grafica = Plot.plot({
        width: anchoGrafica,
        height: altoGrafica,
        marginLeft: margenIzquierdo,
        marginBottom: 36,
        grid: true,
        style: { fontSize: "10px", background: "transparent" },
        x: {
          label: tiempo,
          tickFormat: formatoDeEje(tiempo, tiempos),
          ticks: etiquetasQueCaben(tiempos, anchoDelEje, 0)
        },
        y: { label: valor, tickFormat: formatoDeEje(valor, valores) },
        marks: [
          Plot.line(filas, { x: tiempo, y: valor, stroke: "#14b8a6" })
        ]
      });
      return comoEnCrearGrafica(grafica);"
    `);
    expect(helperNames(code)).toEqual([
      "columna", "conFechas", "leerFechaIso", "margenParaCifras", "margenParaCifraCompacta", "etiquetasQueCaben",
      "formatoDeEje", "formatoDeFechas", "formatoDeNumeros", "formatoDeCifra", "comoEnCrearGrafica",
    ]);
  });

  it("(c) the same chart with a VARCHAR date parses it and thins the labels", () => {
    const code = generate(
      { chartType: "line", chartCatalogId: "line-chart", xColumn: "fecha", yColumn: "ventas" },
      [col("fecha", "VARCHAR"), col("ventas", "DOUBLE")],
    );
    expect(programPart(code)).toMatchInlineSnapshot(`
      "// Gráfica «Línea» hecha con Observable Plot.
      // Usa datos, width y height.

      // Columnas de la gráfica.
      const tiempo = "fecha";
      const valor = "ventas";

      // Las fechas escritas como texto se convierten en fechas, igual que en «Crear gráfica».
      const filas = conFechas(datos, tiempo);

      // Tamaño, con el mínimo de «Crear gráfica».
      const anchoGrafica = Math.max(340, width);
      const altoGrafica = Math.max(220, height);

      // Ajustes automáticos (sus reglas están al final).
      const tiempos = columna(filas, tiempo);
      const valores = columna(filas, valor);
      const margenIzquierdo = margenParaCifras(valores);
      const anchoDelEje = anchoGrafica - margenIzquierdo;

      const grafica = Plot.plot({
        width: anchoGrafica,
        height: altoGrafica,
        marginLeft: margenIzquierdo,
        marginBottom: 36,
        grid: true,
        style: { fontSize: "10px", background: "transparent" },
        x: {
          label: tiempo,
          tickFormat: formatoDeEje(tiempo, tiempos),
          ticks: etiquetasQueCaben(tiempos, anchoDelEje, 0)
        },
        y: { label: valor, tickFormat: formatoDeEje(valor, valores) },
        marks: [
          Plot.line(filas, { x: tiempo, y: valor, stroke: "#14b8a6" })
        ]
      });
      return comoEnCrearGrafica(grafica);"
    `);
    expect(helperNames(code)).toEqual([
      "columna", "conFechas", "leerFechaIso", "margenParaCifras", "margenParaCifraCompacta", "etiquetasQueCaben",
      "formatoDeEje", "formatoDeFechas", "formatoDeNumeros", "formatoDeCifra", "comoEnCrearGrafica",
    ]);
  });

  it("(d) grouped-bar", () => {
    const code = generate(
      { chartType: "bar", chartCatalogId: "grouped-bar", yColumn: "ventas", colorColumn: "producto", facetColumn: "region" },
      [col("ventas", "DOUBLE"), col("producto", "VARCHAR"), col("region", "VARCHAR")],
    );
    expect(programPart(code)).toMatchInlineSnapshot(`
      "// Gráfica «Barras agrupadas» hecha con Observable Plot.
      // Usa datos, width y height.

      // Columnas de la gráfica.
      const valor = "ventas";
      const serie = "producto";
      const grupo = "region";

      // Tamaño, con el mínimo de «Crear gráfica».
      const anchoGrafica = Math.max(340, width);
      const altoGrafica = Math.max(220, height);

      // Ajustes automáticos (sus reglas están al final).
      const valores = columna(datos, valor);
      const series = columna(datos, serie);
      const grupos = columna(datos, grupo);
      const margenIzquierdo = margenParaCifras(valores);
      const giro = -45;

      const grafica = Plot.plot({
        width: anchoGrafica,
        height: altoGrafica,
        marginLeft: margenIzquierdo,
        marginBottom: margenParaEtiquetas(grupos, giro),
        grid: true,
        style: { fontSize: "10px", background: "transparent" },
        fx: { label: null, tickRotate: giro },
        x: { axis: null, label: null },
        y: { label: valor, tickFormat: formatoDeEje(valor, valores) },
        color: {
          legend: mostrarLeyenda(series),
          marginLeft: margenIzquierdo
        },
        marks: [
          Plot.barY(datos, Plot.groupX({ y: "sum" }, {
            x: serie,
            y: valor,
            fill: serie,
            fx: grupo
          })),
          Plot.ruleY([0])
        ]
      });
      return comoEnCrearGrafica(grafica);"
    `);
    expect(helperNames(code)).toEqual([
      "columna", "margenParaCifras", "margenParaCifraCompacta", "margenParaEtiquetas", "formatoDeEje", "formatoDeFechas", "formatoDeNumeros",
      "formatoDeCifra", "mostrarLeyenda", "comoEnCrearGrafica",
    ]);
  });
});
