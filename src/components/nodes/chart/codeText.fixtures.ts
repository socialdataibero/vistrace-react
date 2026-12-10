/**
 * Lines copied from the approved recipes of the 127-form sweep (dev-local/catalogo-recetas/estandar/recetas, not in
 * git), so the text checks of the code standard are tested against them without reading files outside the repository.
 * Text only: nothing here is ever run.
 *
 * NESTED_STEP_NAMES: every declaration of a name the step gives inside a function or as a parameter (38 in 14
 * recipes); the line holds it. None may give a note (the check skips ancho, alto, columnas, punto, data, width and
 * height inside functions).
 * TRAILING_COMMENTS: every line with code and then a `//` comment holding «:» and «,» (29). None may give a note.
 */
export interface NestedStepName { recipe: string; line: number; name: string; text: string }
export interface TrailingComment { recipe: string; line: number; text: string }

export const NESTED_STEP_NAMES: NestedStepName[] = [
  { recipe: "abanico-lineas", line: 54, name: "columnas", text: "const opcion = (columnas) => {" },
  { recipe: "abanico-lineas", line: 59, name: "alto", text: "  const arriba = 14, vy = arriba + R, alto = vy + 8 + 14 * renglones + 10;" },
  { recipe: "barra-mapa", line: 49, name: "ancho", text: "function mapaBase(geo0, { ancho, alto, margen = 6, relleno, borde, grosor }) {" },
  { recipe: "barra-mapa", line: 49, name: "alto", text: "function mapaBase(geo0, { ancho, alto, margen = 6, relleno, borde, grosor }) {" },
  { recipe: "barra-mapa", line: 68, name: "ancho", text: "function colocar(etiquetas, { ancho, alto, obstaculos = [], separacion = 10, margen = 2 } = {}) {" },
  { recipe: "barra-mapa", line: 68, name: "alto", text: "function colocar(etiquetas, { ancho, alto, obstaculos = [], separacion = 10, margen = 2 } = {}) {" },
  { recipe: "barra-mapa", line: 223, name: "ancho", text: "const muestra = (ancho, alto, forma) => { const m = nodoSvg(\"svg\", { width: ancho, height: alto, \"aria-hidden\": \"true\" }); m.append(forma); return m }" },
  { recipe: "barra-mapa", line: 223, name: "alto", text: "const muestra = (ancho, alto, forma) => { const m = nodoSvg(\"svg\", { width: ancho, height: alto, \"aria-hidden\": \"true\" }); m.append(forma); return m }" },
  { recipe: "campanas", line: 26, name: "ancho", text: "function partir(texto, ancho, tam, peso = 400, max = 3) {" },
  { recipe: "campanas", line: 100, name: "alto", text: "const textoRenglones = (x, y, lineas, alto, attrs) => {" },
  { recipe: "campanas", line: 110, name: "ancho", text: "const alMes = (v, ancho) => [`≈ ${pesos(v / 3)} al mes`, `≈ ${pesos(v / 3)}/mes`].find((t) => anchoTexto(t, TAM_MES) <= ancho) ?? null;" },
  { recipe: "circulos-anidados", line: 58, name: "ancho", text: "function colocar(etiquetas, { ancho, alto, cajas = [], circulos = [], margen = 2 } = {}) {" },
  { recipe: "circulos-anidados", line: 58, name: "alto", text: "function colocar(etiquetas, { ancho, alto, cajas = [], circulos = [], margen = 2 } = {}) {" },
  { recipe: "espiral-ranking", line: 223, name: "ancho", text: "const lineasCelda = (it, ancho) => partir(it.celda ?? it.texto, it.alLado ? ancho - 28 : ancho)" },
  { recipe: "espiral-ranking", line: 224, name: "ancho", text: "const altoItem = (it, ancho) => (it.alLado ? Math.max(it.alto, lineasCelda(it, ancho).length * renglonLey + 4) : it.alto + 3 + lineasCelda(it, ancho).length * renglonLey) + 9" },
  { recipe: "espiral-ranking", line: 225, name: "ancho", text: "const altoLeyenda = (ancho) => d3.sum(ITEMS, (it) => altoItem(it, ancho))" },
  { recipe: "flechas-cambio", line: 55, name: "ancho", text: "function mapaBase(geo0, { ancho, alto, margen = 6, relleno, borde, grosor }) {" },
  { recipe: "flechas-cambio", line: 55, name: "alto", text: "function mapaBase(geo0, { ancho, alto, margen = 6, relleno, borde, grosor }) {" },
  { recipe: "flechas-cambio", line: 83, name: "ancho", text: "function colocar(etiquetas, { ancho, alto, obstaculos = [], separacion = 10, margen = 2 } = {}) {" },
  { recipe: "flechas-cambio", line: 83, name: "alto", text: "function colocar(etiquetas, { ancho, alto, obstaculos = [], separacion = 10, margen = 2 } = {}) {" },
  { recipe: "flechas", line: 44, name: "ancho", text: "function mapaBase(geo0, { ancho, margen = 6, relleno, borde, grosor }) {" },
  { recipe: "flechas", line: 60, name: "ancho", text: "function colocar(etiquetas, { ancho, alto, obstaculos = [], separacion = 10, margen = 2 } = {}) {" },
  { recipe: "flechas", line: 60, name: "alto", text: "function colocar(etiquetas, { ancho, alto, obstaculos = [], separacion = 10, margen = 2 } = {}) {" },
  { recipe: "flechas", line: 89, name: "punto", text: "  const punto = (t) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]" },
  { recipe: "flechas", line: 161, name: "ancho", text: "const muestra = (ancho, alto, forma) => { const m = nodoSvg(\"svg\", { width: ancho, height: alto, \"aria-hidden\": \"true\" }); m.append(forma); return m }" },
  { recipe: "flechas", line: 161, name: "alto", text: "const muestra = (ancho, alto, forma) => { const m = nodoSvg(\"svg\", { width: ancho, height: alto, \"aria-hidden\": \"true\" }); m.append(forma); return m }" },
  { recipe: "flor-parametrica", line: 176, name: "ancho", text: "const bloqueLeyenda = (tituloBloque, dibujo, ancho) => {" },
  { recipe: "globo-terraqueo", line: 40, name: "ancho", text: "function colocar(etiquetas, { ancho, alto, separacion = 10, margen = 2 }) {" },
  { recipe: "globo-terraqueo", line: 40, name: "alto", text: "function colocar(etiquetas, { ancho, alto, separacion = 10, margen = 2 }) {" },
  { recipe: "hilos-espejo", line: 32, name: "alto", text: "const hilo = (w, alto, signo) => { const h = (signo * alto) / 0.75; return `M0,0C${PICO_X1 * w},${h} ${PICO_X2 * w},${h} ${w},0`; };" },
  { recipe: "hoja-espejo", line: 41, name: "ancho", text: "function renglones(texto, ancho) {" },
  { recipe: "hoja-espejo", line: 131, name: "ancho", text: "const muestra = (ancho, altoM, ...formas) => { const m = nodoSvg(\"svg\", { width: ancho, height: altoM, \"aria-hidden\": \"true\" }); m.style.overflow = \"visible\"; m.style.flex = \"none\"; m.append(...formas); return m; };" },
  { recipe: "ternario", line: 78, name: "ancho", text: "const muestra = (ancho, alto, forma) => { const m = nodoSvg(\"svg\", { width: ancho, height: alto, \"aria-hidden\": \"true\" }); m.append(forma); return m }" },
  { recipe: "ternario", line: 78, name: "alto", text: "const muestra = (ancho, alto, forma) => { const m = nodoSvg(\"svg\", { width: ancho, height: alto, \"aria-hidden\": \"true\" }); m.append(forma); return m }" },
  { recipe: "treemap", line: 22, name: "alto", text: "function partir(s, px, alto, tam) {" },
  { recipe: "voronoi-silueta", line: 167, name: "alto", text: "function polo(poli, { evitar = [], alto = 0, anchoT = 0 } = {}) {" },
  { recipe: "voronoi-silueta", line: 296, name: "alto", text: "      const w = Math.max(...lineas.map((l) => anchoTexto(l, tam, 700)), anchoTexto(cifra, tam - 1.5)), alto = tam * (1.25 * lineas.length + 1.1);" },
  { recipe: "voronoi-silueta", line: 329, name: "alto", text: "  const wd = Math.max(w, conCifra ? anchoTexto(cifra, tam - 1) : 0), alto = tam * (conCifra ? 2.5 : 1.3);" },
];

export const TRAILING_COMMENTS: TrailingComment[] = [
  { recipe: "abanico-serie", line: 10, text: "const SENTIDO = \"bajo\"; // en la informalidad, bajar es lo favorable: sube = rojo, baja = azul" },
  { recipe: "agrupadas", line: 9, text: "const techo = Math.min(d3.max(datos, (d) => d.valor) * 1.15, 100) // tope de y: un poco más que el mayor valor, nunca más de 100" },
  { recipe: "aluvial", line: 99, text: "const H = Math.round(Math.max(380, height - 150)) // alto atado al marco: deja sitio a título, subtítulo y pie" },
  { recipe: "apiladas-flujo", line: 46, text: "const unidad = (H - mt - mb) / Math.max(42, orden.length * 42 + (orden.length - 1) * 60) // barra 42 : cinta 60, como el componente" },
  { recipe: "apiladas", line: 9, text: "const TONOS = [T.secuencial[2], T.secuencial[4], T.secuencial[6]] // las partes tienen orden: una sola tinta, de clara a oscura" },
  { recipe: "areas-superpuestas", line: 14, text: "const FORMATO = \"pesos\" // formatear(v, FORMATO): «$12,077»" },
  { recipe: "barra-mapa", line: 16, text: "const FOCO = 8 // entidad de salida, Chihuahua (las claves llegan como número): sus destinos mayores se reparten por el país" },
  { recipe: "caja", line: 14, text: "  height: height - 90, // height es el marco entero: se descuentan título, subtítulo y pie de dos renglones (tal cual sale barra de desplazamiento)" },
  { recipe: "calendario", line: 13, text: "const CORTE = 6 // el año va en dos franjas: enero a junio arriba, julio a diciembre abajo" },
  { recipe: "cifra", line: 21, text: "const H = Math.max(140, Math.min(230, height - 380)) // la línea acompaña a la cifra: chica, con eje y para leer la escala" },
  { recipe: "columna-rombos", line: 74, text: "const yCorte = (k) => (K - 1 - k) * paso; // k: índice en cortes (0 el más antiguo, abajo)" },
  { recipe: "conectada", line: 10, text: "const ALTO = height - 100, M = { top: 30, right: 40, bottom: 46, left: 58 } // height es el marco entero: se descuentan título, subtítulo y pie de dos renglones (sin esto sale barra de desplazamiento)" },
  { recipe: "crestas", line: 10, text: "const TOPE = Math.min(100, Math.ceil(d3.max(datos, (d) => d.valor) / 10) * 10 + 10) // con estos datos, 80: de 0 a 100 dejaba 30 % del ancho vacío" },
  { recipe: "cuantiles", line: 31, text: "  height: height - 100, // height es el marco entero: descuenta título, subtítulo y pie de dos renglones" },
  { recipe: "diferencia-margen", line: 22, text: "  height: height - 110, // height es el marco entero: descuenta título, subtítulo, leyenda y pie de dos renglones" },
  { recipe: "dispersion", line: 21, text: "  height: height - 130, // height es el marco entero: descuenta título, subtítulo, leyenda y pie de dos renglones" },
  { recipe: "enjambre", line: 21, text: "  height: height - 140, // height es el marco entero: descuenta título, subtítulo, leyenda y pie de dos renglones" },
  { recipe: "franjas-mediana", line: 69, text: "  width, height: Math.max(grupos.length * 34 + 62, height - 160), // alto atado al marco: deja sitio a título, leyenda y pie" },
  { recipe: "heatmap", line: 14, text: "  height: height - 125, // deja sitio a título, subtítulo, leyenda y pie: con height tal cual el marco reducía y mostraba barra de desplazamiento" },
  { recipe: "histograma", line: 14, text: "const globo = (filas) => { // filas del tramo (una por tramo): rango, personas y registros de la muestra" },
  { recipe: "icicle", line: 13, text: "d3.partition().size([H, 3]).padding(1)(raiz) // alto H; tres columnas: raíz, nivel 1 y nivel 2" },
  { recipe: "matriz", line: 14, text: "  height: height - 140, // height es el marco entero: se descuentan título, subtítulo, leyenda y pie (sin esto sale barra de desplazamiento)" },
  { recipe: "mosaico-series", line: 27, text: "  height: Math.max(Math.round(renglones * celda * 0.78) + 16, height - 150), // alto atado al marco: deja sitio a título, subtítulo y pie" },
  { recipe: "puntos-series", line: 17, text: "  height: Math.max(filas.length * 30 + 60, height - 140), // height es el marco entero: descuenta título, subtítulo de dos renglones, leyenda y pie" },
  { recipe: "serpiente", line: 22, text: "const r1 = (v) => Math.round(v * 10) / 10 // también redondea el cambio: −0.03 se escribe «±0», no «−0.0»" },
  { recipe: "tabla-minigraficas", line: 73, text: "const altoFila = Math.max(16, Math.min(30, Math.floor((height - 200) / mitad))) // height es el marco entero: descuenta títulos, leyenda, encabezado y pie" },
  { recipe: "teselas", line: 14, text: "  height: Math.round(width * REJILLA_FILAS / REJILLA_COLS) + 20, // cuadros cuadrados: el alto sigue a la rejilla, no al marco" },
  { recipe: "unidades-espejo", line: 67, text: "const altoMax = Math.max(150, Math.min(250, anchoFig * 0.2, (height - 270) / 2)) // alto de cada lado: el paso incluye título, leyenda y pie" },
  { recipe: "waffle", line: 11, text: "const TEXTOS = 100, ARRIBA = 30, HUECO = 34 // TEXTOS: título, subtítulo y pie fuera del svg; ARRIBA y HUECO: un renglón de rótulo" },
];
