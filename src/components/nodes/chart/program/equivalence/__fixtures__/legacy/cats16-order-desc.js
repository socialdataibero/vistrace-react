// Gráfica «Columnas» hecha con Observable Plot.
// Usa datos, width y height.

// Columnas de la gráfica.
const categoria = "categoria";
const valor = "valor";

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
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: categoria,
      y: valor
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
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

// Margen izquierdo para que quepa la cifra más larga.
function margenParaCifras(valores) {
  const cifras = valores
    .map((v) => (typeof v === "number" ? v : Number(v)))
    .filter((v) => Number.isFinite(v));
  if (cifras.length === 0) return 36;
  const mayor = Math.max(...cifras.map((v) => Math.abs(v)));
  if (mayor >= 1000) return margenParaCifraCompacta(mayor);
  const texto = Math.round(mayor).toLocaleString();
  return Math.max(36, texto.length * 8 + 20);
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

// Si las etiquetas del eje no caben, deja una de cada tantas.
function etiquetasQueCaben(valores, espacio, giro, orden) {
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

// Ordena las categorías según el valor de su barra.
function ordenPorValor(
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
}

// Calcula la suma, el promedio, la mediana, el mínimo o el máximo.
function reducir(valores, reductor) {
  return d3[reductor](valores);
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