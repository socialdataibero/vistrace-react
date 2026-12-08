// Gráfica «Barras apiladas» hecha con Observable Plot.
// Usa datos, width y height.

// Columnas de la gráfica.
const categoria = "periodo";
const valor = "monto";
const segmento = "segmento";

// Tamaño, con el mínimo de «Crear gráfica».
const anchoGrafica = Math.max(340, width);
const altoGrafica = Math.max(220, height);

// Ajustes automáticos (sus reglas están al final).
const categorias = columna(datos, categoria);
const segmentos = columna(datos, segmento);
const sumas = sumasPorCategoria(datos, categoria, valor);
const margenIzquierdo = margenParaCifraCompacta(
  mayorSuma(datos, categoria, valor)
);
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
    tickFormat: formatoDeEje(categoria, categorias)
  },
  y: {
    type: varianzaAlta(sumas) ? "log" : undefined,
    label: valor,
    tickFormat: formatoDeNumeros(valor, sumas)
  },
  color: {
    legend: mostrarLeyenda(segmentos),
    marginLeft: margenIzquierdo
  },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: categoria,
      y: valor,
      fill: segmento,
      sort: { x: "y", reduce: "sum", reverse: true }
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: categoria,
      y: valor,
      fill: segmento
    }))),
    Plot.ruleY([0])
  ]
});
return comoEnCrearGrafica(grafica);

// Reglas de los ajustes automáticos de «Crear gráfica».

// Los valores de una columna.
function columna(filas, nombre) {
  return filas.map((fila) => fila[nombre]);
}

// Con más de 8 categorías las etiquetas van en diagonal.
function giroAutomatico(valores) {
  return new Set(valores).size > 8 ? -45 : 0;
}

// Margen izquierdo para una cifra corta (1.2K, 15M).
function margenParaCifraCompacta(cifra) {
  if (!Number.isFinite(cifra) || cifra <= 0) return 36;
  const texto = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(cifra);
  return Math.max(36, texto.length * 8 + 16);
}

// Margen inferior para que las etiquetas giradas no se corten.
function margenParaEtiquetas(valores, giro) {
  const etiquetas = [...new Set(valores.map((v) => String(v)))];
  if (giro === 0 || etiquetas.length === 0) return 36;
  const largo = Math.max(...etiquetas.map((e) => e.length));
  const angulo = Math.abs(giro) * (Math.PI / 180);
  return Math.max(36, Math.ceil(largo * 6 * Math.sin(angulo)) + 12);
}

// Formato de fechas o de cifras, según lo que tenga la columna.
function formatoDeEje(nombre, valores) {
  if (valores.some((v) => v instanceof Date)) {
    return formatoDeFechas(valores);
  }
  return formatoDeNumeros(nombre, valores);
}

// Formato de fechas según cuánto tiempo abarcan los datos.
function formatoDeFechas(valores) {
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

// La leyenda solo se muestra con 8 grupos o menos.
function mostrarLeyenda(valores) {
  return new Set(valores.map((v) => String(v ?? ""))).size <= 8;
}

// Total de cada categoría (los vacíos cuentan como 0).
function sumasPorCategoria(filas, categoria, valor) {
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
}

// El total más grande entre todas las categorías.
function mayorSuma(filas, categoria, valor) {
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
}

// Escala logarítmica cuando un total es más de 100 veces otro.
function varianzaAlta(valores) {
  const positivos = valores.filter((v) => v > 0);
  if (positivos.length < 2) return false;
  const menor = Math.min(...positivos);
  const mayor = Math.max(...positivos);
  return mayor / menor > 100;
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