// Copia literal del «bloque base» de la casa (catálogo de gráficas del 2026-11-20). Se reemplaza el archivo completo; nunca se edita.
// ======================================================================
// Bloque base: el mismo de GuiaVisualizacion.md, con T que cambia de tema.
// ======================================================================
const TEMAS = {
  claro: {
    superficie: "#fafaf9", tinta: "#1D1D1B", tintaSuave: "#4a4845", rojo: "#C4101B",
    categorica: ["#C4101B", "#2166AC", "#B87709"],
    parSexo: { mujeres: "#B87709", hombres: "#2166AC" },
    cambio: { desfavorable: "#C4101B", favorable: "#2166AC" },
    gris: { fondo: "#C8C8C2", trazo: "#8A8A84", papel: "#F7F7F5", tinta: "#3A3A36", rejilla: "#EDEDE9", regla: "#E2E8F0" },
    divergente: ["#67001F", "#B2182B", "#D6604D", "#F4A582", "#E8E6E1", "#92C5DE", "#4393C3", "#2166AC", "#053061"],
    secuencial: ["#FDE9E7", "#F8C4BE", "#EF9A93", "#E36F6A", "#D34246", "#C4101B", "#8E0B14"],
    bivariada: [["#E8E6E1", "#A9C3D8", "#5B92C0"], ["#E0B9BC", "#9E9EA8", "#5C6E9E"], ["#D08B92", "#B0707F", "#4A3A62"]],
  },
  oscuro: {
    superficie: "#1e1e1c", tinta: "#ecebe8", tintaSuave: "#c9c7c2", rojo: "#E8474F",
    categorica: ["#EE4C7C", "#4A90D9", "#BE8700"],
    parSexo: { mujeres: "#BE8700", hombres: "#4A90D9" },
    cambio: { desfavorable: "#E8474F", favorable: "#4A90D9" },
    gris: { fondo: "#3E3E3B", trazo: "#75756E", papel: "#1E1E1C", tinta: "#D8D6D1", rejilla: "#2E2E2B", regla: "#2E2E2B" },
    divergente: ["#FFB3B8", "#F27C82", "#E8474F", "#A32C34", "#4A4A45", "#2C5C8C", "#4A90D9", "#7FB6EA", "#B8D8F7"],
    secuencial: ["#3A2223", "#6A2C31", "#9A3A40", "#C64C52", "#E8666C", "#F58A8F", "#FFB3B8"],
    bivariada: [["#2E2E2C", "#2C4356", "#4E88B8"], ["#5A2A2E", "#5A5A63", "#6E86C4"], ["#8C4048", "#A0707C", "#B49AD6"]],
  },
}
let T, ESTILO, HALO
const TIPO = { ejes: 13, valor: 12.5, etiqueta: 11.5 }
const GLOBO = { fontSize: 13, textPadding: 9 }
const FUENTE = 'Inter, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
function aplicarTema(modo) {
  T = { ...TEMAS[modo] }
  T.relleno = T.secuencial.slice(2) // rellenos contra el fondo: sin los dos pasos más claros
  ESTILO = { fontFamily: FUENTE, fontSize: `${TIPO.ejes}px`, color: T.tinta, background: T.superficie }
  HALO = { stroke: T.superficie, strokeWidth: 3, paintOrder: "stroke" }
}
const punto = (v, dec = 0) =>
  Number.isFinite(v) ? v.toLocaleString("es-MX", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : "s/d"
const formatear = (v, formato = "pct") =>
  v == null || !Number.isFinite(v) ? "s/d"
  : formato === "pct" ? `${punto(v, 1)} %`
  : formato === "pesos" ? `$${punto(Math.round(v))}`
  : formato === "horas" ? `${punto(v, 1)} h`
  : punto(v)
const diferencia = (v, dec = 1) =>
  !Number.isFinite(v) ? "s/d" : v > 0 ? `+${punto(v, dec)}` : v < 0 ? `−${punto(-v, dec)}` : "±0"
const poblacion = (n) =>
  !Number.isFinite(n) ? "s/d" : n >= 1e6 ? `${punto(n / 1e6, 2)} M` : n >= 1e4 ? `${punto(n / 1e3, 1)} mil` : punto(n)
const bloque = (tag, css, texto) => {
  const el = document.createElement(tag)
  el.style.cssText = css
  el.textContent = texto
  return el
}
const titulo = (t) => bloque("h3", `margin:0 0 .15rem;font:700 16px/1.3 ${FUENTE};color:${T.rojo}`, t)
const subtitulo = (t) => bloque("p", `margin:0 0 .5rem;font:13.5px/1.4 ${FUENTE};color:${T.tintaSuave}`, t)
const pie = (t) => bloque("p", `margin:.5rem 0 0;font:12.5px/1.5 ${FUENTE};color:${T.tintaSuave}`, t)
const colorCambio = (delta, sentido = "alto") =>
  (sentido === "alto" ? delta < 0 : delta > 0) ? T.cambio.desfavorable : T.cambio.favorable
const MAX_COLOR = 3
function gruposDeColor(presentes, orden) {
  const pos = (g) => (orden.includes(g) ? orden.indexOf(g) : orden.length)
  const lista = [...presentes].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, "es"))
  const principales = lista.slice(0, MAX_COLOR)
  const resto = lista.length > MAX_COLOR
  return {
    domain: resto ? [...principales, "Otras"] : principales,
    range: resto ? [...T.categorica.slice(0, principales.length), T.gris.trazo] : T.categorica.slice(0, principales.length),
    clase: (g) => (principales.includes(g) ? g : "Otras"),
  }
}
