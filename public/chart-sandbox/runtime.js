/*
 * Runtime del sandbox de gráficas con código.
 *
 * Corre dentro de <iframe sandbox="allow-scripts"> (origen opaco): no puede leer el almacenamiento, las cookies
 * ni el DOM de la app. Recibe por postMessage el código y las filas (protocolo v1, canal "vistrace-grafica"),
 * ejecuta el código y deja la gráfica como DOM vivo en #grafica. Responde con códigos y mensajes crudos; los
 * textos en español los escribe la app.
 *
 * El código puede ser de Observable Plot o de d3: la gráfica es lo que devuelve (un elemento, un fragmento o una
 * selección de d3), si no el último Plot.plot(…) del dibujo, y si no lo que dibujó por su cuenta en `contenedor`
 * (#grafica) o en document.body. La figura se muestra entera: con su título, subtítulo, leyenda y pie.
 *
 * Usa como globales Plot, d3 y topojson (vendor/) y los nombres del bloque base (bloque-base.js).
 */
/* global Plot, d3, topojson, aplicarTema, TEMAS, T, ESTILO, TIPO, HALO, GLOBO, FUENTE, punto, formatear,
   diferencia, poblacion, bloque, titulo, subtitulo, pie, colorCambio, MAX_COLOR, gruposDeColor */
(function () {
  "use strict";

  // Sin WebRTC, antes de que corra cualquier código de una gráfica: con RTCPeerConnection el código podría mandar
  // las filas por UDP a una dirección suya (la CSP no lo cubre). Lo borrado no se recupera: el documento no puede
  // abrir ventanas ni workers, y un marco hijo no lo devuelve: uno `about:blank` es otro origen opaco cuya ventana
  // el código no alcanza, y en uno `srcdoc` solo corren copias de los seis scripts de index.html (script-src solo
  // acepta sus hashes), cuyo runtime vuelve a borrarlo. Si alguno no se deja borrar, queda fijo en undefined.
  for (const nombre of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel"]) {
    try {
      delete globalThis[nombre];
    } catch {
      // No configurable: se fija abajo.
    }
    if (Object.prototype.hasOwnProperty.call(globalThis, nombre)) {
      Object.defineProperty(globalThis, nombre, { value: undefined, writable: false });
    }
  }

  const CANAL = "vistrace-grafica";
  const VERSION = 1;
  const SUFIJO = "\n//# sourceURL=receta.js";
  const ESPERA_REDIMENSION = 150;
  /** Reducción mínima para que la gráfica quepa en su marco (nunca se agranda). */
  const REDUCCION_MINIMA = 0.4;
  /** Medidas extra tras reducir, si el documento todavía se desplaza. */
  const PASADAS_EXTRA = 2;
  /** Elementos que se revisan en busca de medidas inválidas, y tope del conteo que se responde. */
  const TOPE_ELEMENTOS = 5000;
  const TOPE_MEDIDAS = 1000;
  const ATRIBUTOS_MEDIDA = [
    "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "dx", "dy", "width", "height", "d", "points",
    "transform", "viewBox",
  ];
  /** Atributos que el navegador rechaza si son negativos. */
  const ATRIBUTOS_NO_NEGATIVOS = ["width", "height", "r", "rx", "ry"];

  const NOMBRES = [
    "Plot", "d3", "topojson", "datos", "data", "width", "ancho", "height", "alto", "columnas", "totalFilas",
    "TEMAS", "T", "ESTILO", "TIPO", "HALO", "GLOBO", "FUENTE", "punto", "formatear", "diferencia", "poblacion",
    "bloque", "titulo", "subtitulo", "pie", "colorCambio", "MAX_COLOR", "gruposDeColor", "helpers",
    "geometryFeatures", "waffleY", "sankey", "contenedor", "container",
  ];

  const PlotReal = typeof Plot !== "undefined" ? Plot : null;
  const d3Real = typeof d3 !== "undefined" ? d3 : null;
  const topojsonReal = typeof topojson !== "undefined" ? topojson : undefined;

  aplicarTema("claro");
  if (document.body) {
    document.body.style.background = T.superficie;
    document.body.style.fontFamily = FUENTE;
  }

  /** Lo que el documento ya tenía al arrancar (#grafica y los seis scripts): la limpieza entre dibujos no lo toca. */
  const nodosIniciales = new Set([
    ...(document.head ? Array.from(document.head.childNodes) : []),
    ...(document.body ? Array.from(document.body.childNodes) : []),
  ]);

  const leerAtributos = (elemento) => elemento.getAttributeNames().map((nombre) => [nombre, elemento.getAttribute(nombre)]);
  /** Atributos de #grafica y de body al arrancar (estilo, clase…): la limpieza entre dibujos los deja así. */
  const atributosIniciales = new Map(
    [document.getElementById("grafica"), document.body].filter(Boolean).map((elemento) => [elemento, leerAtributos(elemento)]),
  );

  function restaurarAtributos(elemento) {
    if (!elemento) return;
    // Un #grafica creado después del arranque (ver contenedor()) solo tenía su id.
    const iniciales = atributosIniciales.get(elemento) ?? [["id", elemento.id]];
    for (const nombre of elemento.getAttributeNames()) {
      if (!iniciales.some(([inicial]) => inicial === nombre)) elemento.removeAttribute(nombre);
    }
    for (const [nombre, valor] of iniciales) {
      if (elemento.getAttribute(nombre) !== valor) elemento.setAttribute(nombre, valor);
    }
  }

  // ------------------------------------------------------------------ ayudantes retirados

  class AyudanteRetirado extends Error {
    constructor(nombre) {
      super("retired helper: " + nombre);
      this.name = "AyudanteRetirado";
      this.nombre = nombre;
    }
  }

  const ayudanteRetirado = (nombre) =>
    function () {
      throw new AyudanteRetirado(nombre);
    };

  const helpersRetirado = new Proxy(
    {},
    {
      get(_objetivo, propiedad) {
        throw new AyudanteRetirado(typeof propiedad === "string" ? "helpers." + propiedad : "helpers");
      },
    },
  );

  // ------------------------------------------------------------------ envoltura de Plot

  /** Dibujo en curso: recibe lo que hace `mark.plot(...)`. Fuera de un dibujo es null. */
  let contextoActivo = null;

  /** `Plot.plot` tal cual (la figura entera, con su título, leyenda y pie), guardando sus avisos y su resultado. */
  function plotEnvuelto(contexto, opciones) {
    const warnOriginal = console.warn;
    console.warn = function (...args) {
      contexto.avisos.push(args.map(String).join(" "));
      warnOriginal.apply(console, args);
    };
    try {
      const resultado = PlotReal.plot(opciones);
      contexto.ultimoPlot = resultado;
      return resultado;
    } finally {
      console.warn = warnOriginal;
    }
  }

  /** Dibujo al que pertenece cada marca creada con la envoltura de ese dibujo. */
  const contextoDeMarca = new WeakMap();

  function crearPlot(contexto) {
    const envoltura = {};
    const ClaseMarca = PlotReal.Mark;
    for (const clave of Object.keys(PlotReal)) {
      const valor = PlotReal[clave];
      // Las fábricas de marcas (`Plot.dot`, `Plot.barY`…) van en minúscula; las clases quedan intactas.
      if (typeof valor === "function" && typeof ClaseMarca === "function" && /^[a-z]/.test(clave)) {
        envoltura[clave] = function (...args) {
          const resultado = valor.apply(PlotReal, args);
          if (resultado instanceof ClaseMarca) contextoDeMarca.set(resultado, contexto);
          return resultado;
        };
      } else {
        envoltura[clave] = valor;
      }
    }
    envoltura.plot = (opciones) => plotEnvuelto(contexto, opciones);
    return envoltura;
  }

  // `Plot.dot(...).plot({...})` pasa por la misma envoltura durante un dibujo.
  try {
    const prototipo = PlotReal && PlotReal.Mark && PlotReal.Mark.prototype;
    if (prototipo && typeof prototipo.plot === "function") {
      const plotDeMarca = prototipo.plot;
      prototipo.plot = function (opciones) {
        // Una marca de un dibujo que ya fue reemplazado no escribe en el dibujo actual.
        const contexto = contextoDeMarca.get(this) ?? contextoActivo;
        if (!contexto || contexto !== contextoActivo) return plotDeMarca.apply(this, arguments);
        const { marks = [], ...resto } = opciones || {};
        return plotEnvuelto(contexto, { ...resto, marks: [...marks, this] });
      };
    }
  } catch {
    // Sin el parche, `mark.plot()` dibuja igual; solo no se capturan sus avisos ni su figura.
  }

  // ------------------------------------------------------------------ compilación

  const COMENTARIOS_INICIALES = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/;
  const FORMA_FUNCION = /^(?:function\b|async\b|\(|[A-Za-z_$][\w$]*\s*=>)/;

  const envolverExpresion = (codigo) => "return (\n" + codigo.replace(/;\s*$/, "") + "\n)" + SUFIJO;
  const envolverCuerpo = (codigo) => "return (async function () {\n" + codigo + "\n}).call(this)" + SUFIJO;

  // Celda de Observable: `nombre = { … }` (o `viewof nombre = { … }`, `mutable nombre = { … }`).
  const INICIO_CELDA = /^((?:(?:viewof|mutable)\s+)?[A-Za-z_$][\w$]*\s*=)\s*\{/;
  // Lo que sigue a la llave parece un objeto literal (`{}`, `{ ...`, `{ clave:` o `{ clave,`): ahí el error de los
  // otros intentos es el bueno y el del intento como celda (el objeto leído como bloque) apunta al lugar equivocado.
  const INICIO_OBJETO = /^(?:\}|\.\.\.|(?:[A-Za-z_$][\w$]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\d+)\s*[:,])/;

  /**
   * El código de una celda de Observable con el `nombre =` cambiado por espacios (los saltos de línea quedan, así
   * que las líneas no se mueven): el bloque que queda se compila como cuerpo y su `return` es el de la función.
   * Basta con que el código empiece como celda (puede seguir con más instrucciones después del bloque).
   * null si el código no empieza así.
   */
  function celdaComoCuerpo(codigo) {
    const inicio = codigo.match(COMENTARIOS_INICIALES)[0].length;
    const resto = codigo.slice(inicio);
    const encontrado = INICIO_CELDA.exec(resto);
    if (!encontrado) return null;
    const nombre = encontrado[1];
    return codigo.slice(0, inicio) + nombre.replace(/[^\n]/g, " ") + resto.slice(nombre.length);
  }

  /** true si el bloque de la celda empieza como un objeto literal (comentarios aparte). */
  function celdaPareceObjeto(codigo) {
    const resto = codigo.slice(codigo.match(COMENTARIOS_INICIALES)[0].length);
    const despues = resto.slice(INICIO_CELDA.exec(resto)[0].length);
    return INICIO_OBJETO.test(despues.slice(despues.match(COMENTARIOS_INICIALES)[0].length));
  }

  function compilar(codigo) {
    let errorExpresion;
    try {
      return { forma: "expresion", fn: new Function(...NOMBRES, envolverExpresion(codigo)) };
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      errorExpresion = err;
    }
    try {
      return { forma: "cuerpo", fn: new Function(...NOMBRES, envolverCuerpo(codigo)) };
    } catch (errorCuerpo) {
      if (!(errorCuerpo instanceof SyntaxError)) throw errorCuerpo;
      const celda = celdaComoCuerpo(codigo);
      if (celda !== null) {
        try {
          return { forma: "cuerpo", fn: new Function(...NOMBRES, envolverCuerpo(celda)) };
        } catch (errorCelda) {
          if (!(errorCelda instanceof SyntaxError)) throw errorCelda;
          // El código empieza como celda: este error describe el error real (el de los otros dos intentos
          // apunta a la primera instrucción del bloque, leído como un objeto literal), salvo que el bloque sí
          // parezca un objeto literal.
          if (!celdaPareceObjeto(codigo)) return { error: errorCelda };
        }
      }
      const inicio = codigo.replace(COMENTARIOS_INICIALES, "");
      const elegido = FORMA_FUNCION.test(inicio) ? errorExpresion : errorCuerpo;
      return { error: elegido };
    }
  }

  function lineaDelStack(err) {
    const stack = err && typeof err === "object" && typeof err.stack === "string" ? err.stack : "";
    const encontrado = /receta\.js:(\d+)(?::\d+)?/.exec(stack);
    return encontrado ? Number(encontrado[1]) : null;
  }

  /** Línea de la función compilada en la que cae la línea 1 del código pegado, por cada envoltura. */
  const desplazamiento = { expresion: null, cuerpo: null };
  for (const [forma, envolver] of [["expresion", envolverExpresion], ["cuerpo", envolverCuerpo]]) {
    try {
      const sonda = {};
      new Function(...NOMBRES, envolver('this.error = new Error("sonda")')).apply(sonda, []);
      const linea = lineaDelStack(sonda.error);
      if (linea !== null) desplazamiento[forma] = linea - 1;
    } catch {
      // Sin desplazamiento no se informa la línea.
    }
  }

  function lineaDelCodigo(err, forma) {
    const base = desplazamiento[forma];
    const linea = lineaDelStack(err);
    if (base === null || linea === null) return undefined;
    const enCodigo = linea - base;
    return enCodigo >= 1 ? enCodigo : undefined;
  }

  // ------------------------------------------------------------------ dibujo

  function contenedor() {
    let grafica = document.getElementById("grafica");
    if (!grafica) {
      grafica = document.createElement("main");
      grafica.id = "grafica";
      document.body.appendChild(grafica);
    }
    return grafica;
  }

  function medir() {
    const grafica = contenedor();
    return {
      ancho: Math.max(1, Math.floor(grafica.clientWidth)),
      alto: Math.max(1, Math.floor(window.innerHeight - 16)),
    };
  }

  /** Tamaño de lo que se dibujó en #grafica (sin reducción). */
  function medirContenido() {
    const grafica = contenedor();
    return { ancho: grafica.scrollWidth, alto: grafica.scrollHeight };
  }

  /** Caja del documento, menos el relleno. */
  function medirCaja() {
    return { ancho: window.innerWidth - 16, alto: window.innerHeight - 16 };
  }

  /** Lo que el documento todavía se puede desplazar (sin la barra: `innerWidth` la incluye y no sirve). */
  function medirSobrante() {
    const raiz = document.documentElement;
    return {
      ancho: Math.max(0, raiz.scrollWidth - raiz.clientWidth),
      alto: Math.max(0, raiz.scrollHeight - raiz.clientHeight),
    };
  }

  const medidaValida = (valor) => typeof valor === "number" && Number.isFinite(valor) && valor > 0;

  /** Quita el ancho fijo (y el atributo `style` si quedó vacío, como estaba). */
  function quitarAncho(grafica) {
    grafica.style.width = "";
    if (grafica.getAttribute("style") === "") grafica.removeAttribute("style");
  }
  const haciaAbajo = (factor) => Math.floor(Math.max(REDUCCION_MINIMA, factor) * 1000) / 1000;

  /**
   * Reduce #grafica (con `zoom`, conservando proporciones) para que todo su contenido quepa en la caja del
   * documento: las recetas tienen alto fijo y un marco ancho y bajo cortaba el eje. Nunca agranda. Sin medidas
   * válidas no reduce. El ancho de #grafica se fija antes de medir y mientras está reducida: la figura se reduce
   * como una imagen, sin que el texto se reacomode ni la barra de desplazamiento cambie su alto. Si después de
   * reducir el documento todavía se desplaza, el factor baja en proporción (a lo más dos veces). Devuelve el factor
   * aplicado (1 si no redujo).
   */
  function ajustarAlMarco(grafica, anchoSinReducir) {
    grafica.style.zoom = "";
    grafica.style.width = anchoSinReducir + "px";
    try {
      const contenido = gancho.medirContenido();
      const caja = gancho.medirCaja();
      if (![contenido.ancho, contenido.alto, caja.ancho, caja.alto].every(medidaValida)) {
        quitarAncho(grafica);
        return 1;
      }
      // Hacia abajo: redondear hacia arriba podría dejar el contenido una fracción de píxel más alto que la caja.
      let factor = Math.min(1, caja.ancho / contenido.ancho, caja.alto / contenido.alto);
      if (factor >= 1) {
        quitarAncho(grafica);
        return 1;
      }
      factor = haciaAbajo(factor);
      grafica.style.zoom = String(factor);
      for (let pasada = 0; pasada < PASADAS_EXTRA && factor > REDUCCION_MINIMA; pasada += 1) {
        const sobra = gancho.medirSobrante();
        if (!(sobra.ancho > 0 || sobra.alto > 0)) break;
        const proporcion = Math.min(caja.alto / (caja.alto + Math.max(0, sobra.alto)), caja.ancho / (caja.ancho + Math.max(0, sobra.ancho)));
        if (!(proporcion > 0 && proporcion < 1)) break;
        factor = haciaAbajo(factor * proporcion);
        grafica.style.zoom = String(factor);
      }
      return factor;
    } catch {
      grafica.style.zoom = "";
      quitarAncho(grafica);
      return 1;
    }
  }

  const NO_VALIDA = /NaN|Infinity/;
  const NEGATIVA = /^\s*-(?:\d|\.\d)/;

  /**
   * Cuántos elementos SVG de #grafica tienen una medida que el navegador rechaza (NaN, Infinity, o un ancho, alto o
   * radio negativo): esos errores no lanzan y solo quedaban en la consola. Revisa a lo más TOPE_ELEMENTOS elementos.
   */
  function contarMedidasInvalidas(grafica) {
    const SVG = "http://www.w3.org/2000/svg";
    const recorrido = document.createTreeWalker(grafica, NodeFilter.SHOW_ELEMENT);
    let revisados = 0;
    let invalidos = 0;
    while (revisados < TOPE_ELEMENTOS && invalidos < TOPE_MEDIDAS) {
      const elemento = recorrido.nextNode();
      if (!elemento) break;
      revisados += 1;
      if (elemento.namespaceURI !== SVG) continue;
      for (const nombre of ATRIBUTOS_MEDIDA) {
        const valor = elemento.getAttribute(nombre);
        if (valor === null) continue;
        if (NO_VALIDA.test(valor) || (ATRIBUTOS_NO_NEGATIVOS.includes(nombre) && NEGATIVA.test(valor))) {
          invalidos += 1;
          break;
        }
      }
    }
    return invalidos;
  }

  function quitarGlifoDeAviso(raiz) {
    raiz.querySelectorAll("svg > text").forEach((nodo) => {
      const tituloNodo = nodo.querySelector("title");
      const textoTitulo = tituloNodo ? tituloNodo.textContent || "" : "";
      if ((nodo.textContent || "").trim().startsWith("⚠") && /warning/i.test(textoTitulo)) nodo.remove();
    });
  }

  const esElemento = (valor) => Boolean(valor) && typeof valor === "object" && valor.nodeType === 1;

  /**
   * Quita lo que dejaron los dibujos anteriores: vacía #grafica, le quita la reducción, devuelve los atributos de
   * #grafica y de body a los del arranque y borra de body y head todo lo que no estaba al arrancar (#grafica y los
   * scripts se quedan).
   */
  function limpiarDocumento(grafica) {
    grafica.replaceChildren();
    grafica.style.zoom = "";
    grafica.style.width = "";
    restaurarAtributos(grafica);
    restaurarAtributos(document.body);
    for (const raiz of [document.head, document.body]) {
      if (!raiz) continue;
      for (const nodo of Array.from(raiz.childNodes)) {
        if (nodo === grafica || nodosIniciales.has(nodo) || nodo.contains(grafica)) continue;
        nodo.remove();
      }
    }
  }

  /** Lo que devolvió el código, si es una gráfica: un elemento, un fragmento con algo o una selección de d3. */
  function graficaDevuelta(valor) {
    if (!valor || (typeof valor !== "object" && typeof valor !== "function")) return null;
    if (valor.nodeType === 1) return valor;
    if (valor.nodeType === 11) return valor.childNodes.length > 0 ? valor : null;
    if (typeof valor.node === "function") {
      const nodo = valor.node();
      return esElemento(nodo) ? nodo : null;
    }
    return null;
  }

  /**
   * Deja en #grafica lo que dibujó el código: lo que devolvió, si no el último Plot.plot(…), y además lo que
   * agregó a body sin posición absoluta ni fija (las ayudas emergentes se quedan en body). Verdadero si #grafica
   * terminó con algún elemento.
   */
  function colocar(valor, contexto, grafica) {
    const devuelto = graficaDevuelta(valor);
    let elegido = null;
    if (devuelto) {
      // `document.body` o #grafica misma no son la gráfica: cuenta lo que el código dibujó por su cuenta.
      if (!devuelto.contains(grafica)) elegido = devuelto;
    } else if (esElemento(contexto.ultimoPlot)) {
      elegido = contexto.ultimoPlot;
    }
    if (elegido && !grafica.contains(elegido)) grafica.appendChild(elegido);
    if (document.body) {
      for (const nodo of Array.from(document.body.childNodes)) {
        if (nodo.nodeType !== 1 || nodo === grafica || nodosIniciales.has(nodo) || nodo.contains(grafica)) continue;
        const posicion = window.getComputedStyle(nodo).position;
        if (posicion === "absolute" || posicion === "fixed") continue;
        grafica.appendChild(nodo);
      }
    }
    return grafica.firstElementChild !== null;
  }

  const MEDIDA_SIMPLE = /^\s*(\d+(?:\.\d*)?|\.\d+)\s*(?:px)?\s*$/;

  function medidaDeAtributo(texto) {
    const encontrado = typeof texto === "string" ? MEDIDA_SIMPLE.exec(texto) : null;
    const valor = encontrado ? Number(encontrado[1]) : NaN;
    return Number.isFinite(valor) && valor > 0 ? valor : null;
  }

  /**
   * Un svg sin viewBox (lo usual con d3) se recortaba con `max-width: 100%`: con width y height numéricos recibe
   * `viewBox="0 0 w h"` y escala. Los svg anidados y los que ya tienen viewBox no cambian.
   */
  function ponerViewBox(grafica) {
    grafica.querySelectorAll("svg").forEach((svg) => {
      if (svg.hasAttribute("viewBox")) return;
      if (svg.parentElement && svg.parentElement.closest("svg")) return;
      const ancho = medidaDeAtributo(svg.getAttribute("width"));
      const alto = medidaDeAtributo(svg.getAttribute("height"));
      if (ancho !== null && alto !== null) svg.setAttribute("viewBox", "0 0 " + ancho + " " + alto);
    });
  }

  const respuestaError = (id, clase, mensaje, extra) => ({
    canal: CANAL,
    v: VERSION,
    tipo: "error",
    id,
    clase,
    mensaje: String(mensaje),
    ...extra,
  });

  let turno = 0;
  let ultimoMensaje = null;
  let ultimoTamano = null;

  async function ejecutar(mensaje) {
    const { id } = mensaje;

    // Nada del documento se toca hasta saber que el código va a correr: con un error de sintaxis (o sin Plot ni
    // d3) el dibujo anterior queda en pantalla y vivo, y un redimensionado sigue redibujando el último código bueno.
    if (!PlotReal || !d3Real || typeof PlotReal.plot !== "function") {
      return respuestaError(id, "entorno", "Plot or d3 is not available");
    }

    const compilado = compilar(mensaje.codigo);
    if (compilado.error) {
      return respuestaError(id, "sintaxis", compilado.error.message);
    }

    const miTurno = ++turno;
    ultimoMensaje = mensaje;
    const grafica = contenedor();
    // Cada dibujo empieza limpio y sin reducción (también el redibujo tras un cambio de tamaño).
    limpiarDocumento(grafica);
    const tamano = gancho.medir();
    ultimoTamano = tamano;

    const contexto = { avisos: [], ultimoPlot: null };
    const datos = mensaje.datos.map((fila) => ({ ...fila }));
    const columnas = mensaje.columnas.map((columna) => ({ name: columna.name, type: columna.type }));
    const { ancho, alto } = tamano;
    const valores = [
      crearPlot(contexto), d3Real, topojsonReal, datos, datos, ancho, ancho, alto, alto, columnas, mensaje.totalFilas,
      TEMAS, T, ESTILO, TIPO, HALO, GLOBO, FUENTE, punto, formatear, diferencia, poblacion,
      bloque, titulo, subtitulo, pie, colorCambio, MAX_COLOR, gruposDeColor, helpersRetirado,
      ayudanteRetirado("geometryFeatures"), ayudanteRetirado("waffleY"), ayudanteRetirado("sankey"), grafica, grafica,
    ];

    contextoActivo = contexto;
    try {
      let valor = compilado.fn.apply(undefined, valores);
      if (compilado.forma === "expresion" && typeof valor === "function") valor = valor(datos, ancho, alto);
      valor = await valor;
      if (miTurno !== turno) return null;

      if (!colocar(valor, contexto, grafica)) {
        limpiarDocumento(grafica);
        return respuestaError(id, "sin-elemento", "The code returned no element and drew nothing");
      }
      ponerViewBox(grafica);
      quitarGlifoDeAviso(grafica);
      const medidasInvalidas = contarMedidasInvalidas(grafica);
      const reduccion = ajustarAlMarco(grafica, tamano.ancho);
      return { canal: CANAL, v: VERSION, tipo: "dibujada", id, avisos: contexto.avisos.slice(), reduccion, medidasInvalidas };
    } catch (err) {
      if (miTurno !== turno) return null;
      limpiarDocumento(grafica);
      if (err instanceof AyudanteRetirado) {
        return respuestaError(id, "ayudante-retirado", err.message, { nombre: err.nombre });
      }
      const mensajeError = String(err?.message ?? err);
      const linea = lineaDelCodigo(err, compilado.forma);
      return respuestaError(id, "ejecucion", mensajeError, linea === undefined ? {} : { linea });
    } finally {
      if (contextoActivo === contexto) contextoActivo = null;
    }
  }

  // ------------------------------------------------------------------ validación del protocolo

  const esObjeto = (valor) => valor !== null && typeof valor === "object" && !Array.isArray(valor);

  function validar(datosMensaje) {
    if (!esObjeto(datosMensaje) || datosMensaje.canal !== CANAL || datosMensaje.v !== VERSION) return null;
    if (datosMensaje.tipo === "hola") return datosMensaje;
    if (datosMensaje.tipo !== "dibujar") return null;
    // Un campo `leyenda` (de versiones anteriores de la app) se ignora.
    const { id, codigo, datos, columnas, totalFilas } = datosMensaje;
    if (typeof id !== "string" || id.length < 1 || id.length > 100) return null;
    if (typeof codigo !== "string") return null;
    if (!Array.isArray(datos) || !datos.every(esObjeto)) return null;
    if (!Array.isArray(columnas)) return null;
    if (!columnas.every((c) => esObjeto(c) && typeof c.name === "string" && typeof c.type === "string")) return null;
    if (typeof totalFilas !== "number" || !Number.isFinite(totalFilas)) return null;
    return datosMensaje;
  }

  function procesar(mensaje) {
    const valido = validar(mensaje);
    if (!valido || valido.tipo !== "dibujar") return Promise.resolve(null);
    return ejecutar(valido);
  }

  // ------------------------------------------------------------------ transporte (la guarda de seguridad)

  const entorno = {
    padre: () => window.parent,
    origen: () => globalThis.origin,
  };

  /** La ventana padre solo si el documento de verdad está aislado (origen opaco) y está dentro de otro. */
  function padreConfiable() {
    try {
      if (entorno.origen() !== "null") return null;
      const padre = entorno.padre();
      if (!padre || padre === window) return null;
      return padre;
    } catch {
      return null;
    }
  }

  function enviar(respuesta) {
    if (!respuesta) return;
    const padre = padreConfiable();
    if (padre) padre.postMessage(respuesta, "*");
  }

  window.addEventListener("message", (evento) => {
    const padre = padreConfiable();
    if (!padre || evento.source !== padre) return;
    const mensaje = validar(evento.data);
    if (!mensaje) return;
    if (mensaje.tipo === "hola") {
      enviar({ canal: CANAL, v: VERSION, tipo: "lista" });
      return;
    }
    ejecutar(mensaje).then(enviar);
  });

  let temporizador = null;
  window.addEventListener("resize", () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      if (!ultimoMensaje) return;
      // Se mide sin la reducción ni el ancho fijo del dibujo anterior y se devuelven en el acto (sin pintar entre medio).
      const grafica = contenedor();
      const reduccion = grafica.style.zoom;
      const anchoFijo = grafica.style.width;
      grafica.style.zoom = "";
      grafica.style.width = "";
      const tamano = gancho.medir();
      grafica.style.zoom = reduccion;
      grafica.style.width = anchoFijo;
      if (ultimoTamano && tamano.ancho === ultimoTamano.ancho && tamano.alto === ultimoTamano.alto) return;
      ejecutar(ultimoMensaje).then(enviar);
    }, ESPERA_REDIMENSION);
  });

  window.addEventListener(
    "wheel",
    (evento) => {
      if (!(evento.ctrlKey || evento.metaKey)) return;
      if (!padreConfiable()) return;
      evento.preventDefault();
      enviar({
        canal: CANAL,
        v: VERSION,
        tipo: "rueda",
        deltaX: evento.deltaX,
        deltaY: evento.deltaY,
        deltaMode: evento.deltaMode,
        ctrlKey: evento.ctrlKey,
        metaKey: evento.metaKey,
        x: evento.clientX,
        y: evento.clientY,
      });
    },
    { passive: false },
  );

  window.addEventListener(
    "pointerdown",
    () => {
      enviar({ canal: CANAL, v: VERSION, tipo: "clic" });
    },
    true,
  );

  const gancho = { procesar, entorno, medir, medirContenido, medirCaja, medirSobrante };
  globalThis.__vtChartSandbox = gancho;
})();
