// Gráfica «Varias líneas» hecha con Observable Plot.
// Usa datos, width y height.

// Columnas de la gráfica.
const tiempo = "fecha";
const valor = "valor";
const serie = "serie";

// Las fechas escritas como texto se convierten en fechas, igual que en «Crear gráfica».
const filas = conFechas(datos, tiempo);

// Tamaño, con el mínimo de «Crear gráfica».
const anchoGrafica = Math.max(340, width);
const altoGrafica = Math.max(220, height);

// Ajustes automáticos (sus reglas están al final).
const tiempos = columna(filas, tiempo);
const valores = columna(filas, valor);
const series = columna(filas, serie);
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
  color: {
    legend: mostrarLeyenda(series),
    marginLeft: margenIzquierdo
  },
  marks: [
    Plot.line(filas, { x: tiempo, y: valor, stroke: serie })
  ]
});
return comoEnCrearGrafica(grafica);

// Reglas de los ajustes automáticos de «Crear gráfica».

// Los valores de una columna.
function columna(filas, nombre) {
  return filas.map((fila) => fila[nombre]);
}

// Convierte la columna en fechas solo si todos sus valores son fechas.
function conFechas(filas, nombre) {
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
}

// Lee una fecha escrita como 2024-01-31 o 2024-01-31 10:30 (sin zona, en UTC).
function leerFechaIso(valor) {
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

// La leyenda solo se muestra con 8 grupos o menos.
function mostrarLeyenda(valores) {
  return new Set(valores.map((v) => String(v ?? ""))).size <= 8;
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