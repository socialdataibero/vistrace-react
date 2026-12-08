// Gráfica «Cartograma» hecha con Observable Plot.
// Usa datos, width y height.

// Columnas de la gráfica.
const cuadriculaX = "columna";
const cuadriculaY = "fila";
const valor = "indice";

// Tamaño, con el mínimo de «Crear gráfica».
const anchoGrafica = Math.max(340, width);
const altoGrafica = Math.max(220, height);

// Ajustes automáticos (sus reglas están al final).
const celdas = celdasDelCartograma(
  datos,
  cuadriculaX,
  cuadriculaY,
  valor
);
const razon = esRazon(celdas);
const valoresDeCeldas = columna(celdas, "valor");

const grafica = Plot.plot({
  width: anchoGrafica,
  height: altoGrafica,
  marginLeft: 12,
  marginBottom: 12,
  marginTop: 12,
  marginRight: 12,
  grid: false,
  style: { fontSize: "10px", background: "transparent" },
  x: { axis: null },
  y: { axis: null },
  color: razon
    ? {
      type: "diverging-log",
      pivot: 1,
      scheme: "PiYG",
      legend: true,
      label: valor,
      tickFormat: formatoDeNumeros(valor, valoresDeCeldas)
    }
    : {
      scheme: "blues",
      legend: true,
      label: valor,
      tickFormat: formatoDeNumeros(valor, valoresDeCeldas)
    },
  marks: [
    Plot.cell(celdas, {
      x: "x",
      y: "y",
      fill: "valor",
      inset: 1,
      stroke: "#ffffff",
      strokeWidth: 1,
      tip: true,
      title: tituloDeCelda(razon)
    }),
    Plot.text(celdas, {
      x: "x",
      y: "y",
      text: textoDeCelda(razon),
      dy: 0,
      fontSize: 10,
      fontWeight: 700,
      lineWidth: 8,
      textAnchor: "middle",
      lineAnchor: "middle",
      fill: "#0f172a"
    })
  ]
});
return comoEnCrearGrafica(grafica);

// Reglas de los ajustes automáticos de «Crear gráfica».

// Los valores de una columna.
function columna(filas, nombre) {
  return filas.map((fila) => fila[nombre]);
}

// Cifras cortas (1.2K) o porcentajes en el eje, según la columna.
function formatoDeNumeros(nombre, valores) {
  if (formatoDeCifra(0, nombre, valores) === undefined) {
    return undefined;
  }
  return (v) => formatoDeCifra(v, nombre, valores) ?? v;
}

// Escribe una cifra del eje.
function formatoDeCifra(valor, nombre, valores) {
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
}

// Una celda por fila, con su posición y su valor.
function celdasDelCartograma(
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
    throw new Error("Elige columnas de números para la cuadrícula X, la cuadrícula Y y el valor.");
  }
  return celdas;
}

// Los valores son razones alrededor de 1 (por ejemplo 0.8 y 1.3).
function esRazon(celdas) {
  const v = celdas.map((c) => c.valor);
  return v.length > 0 && v.every((x) => x > 0) &&
    Math.min(...v) < 1 && Math.max(...v) > 1;
}

// Escribe el valor de una celda.
function formatoDeCelda(valor, razon) {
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
}

// El valor escrito dentro de cada celda.
function textoDeCelda(razon) {
  return (celda) => formatoDeCelda(celda.valor, razon);
}

// El texto que aparece al pasar el cursor por una celda.
function tituloDeCelda(razon) {
  return (celda) => celda.etiqueta
    ? celda.etiqueta + ": " + formatoDeCelda(celda.valor, razon)
    : "(" + celda.x + ", " + celda.y + "): " +
      formatoDeCelda(celda.valor, razon);
}

// Texto oscuro sobre fondo blanco y leyenda compacta, como en «Crear gráfica».
function comoEnCrearGrafica(grafica) {
  grafica.style.color = "#1a1a2e";
  grafica.style.background = "#ffffff";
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
}