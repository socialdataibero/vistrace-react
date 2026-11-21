/*
 * Runtime del sandbox de gráficas con código.
 *
 * Corre dentro de <iframe sandbox="allow-scripts"> (origen opaco): no puede leer el almacenamiento, las cookies
 * ni el DOM de la app. Recibe por postMessage el código y las filas (protocolo v1, canal "vistrace-grafica"),
 * ejecuta el código y deja la gráfica como DOM vivo en #grafica. Responde con códigos y mensajes crudos; los
 * textos en español los escribe la app.
 *
 * Usa como globales Plot, d3 y topojson (vendor/) y los nombres del bloque base (bloque-base.js).
 */
/* global Plot, d3, topojson, aplicarTema, TEMAS, T, ESTILO, TIPO, HALO, GLOBO, FUENTE, punto, formatear,
   diferencia, poblacion, bloque, titulo, subtitulo, pie, colorCambio, MAX_COLOR, gruposDeColor */
(function () {
  "use strict";

  const CANAL = "vistrace-grafica";
  const VERSION = 1;
  const SUFIJO = "\n//# sourceURL=receta.js";
  const MAX_TEXTO_MARCO = 300;
  const ESPERA_REDIMENSION = 150;
  /** Reducción mínima para que la gráfica quepa en su marco (nunca se agranda). */
  const REDUCCION_MINIMA = 0.4;

  const NOMBRES = [
    "Plot", "d3", "topojson", "datos", "data", "width", "ancho", "height", "alto", "columnas", "totalFilas",
    "TEMAS", "T", "ESTILO", "TIPO", "HALO", "GLOBO", "FUENTE", "punto", "formatear", "diferencia", "poblacion",
    "bloque", "titulo", "subtitulo", "pie", "colorCambio", "MAX_COLOR", "gruposDeColor", "helpers",
    "geometryFeatures", "waffleY", "sankey",
  ];

  const PlotReal = typeof Plot !== "undefined" ? Plot : null;
  const d3Real = typeof d3 !== "undefined" ? d3 : null;
  const topojsonReal = typeof topojson !== "undefined" ? topojson : undefined;

  aplicarTema("claro");
  if (document.body) {
    document.body.style.background = T.superficie;
    document.body.style.fontFamily = FUENTE;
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

  function textoDe(valor) {
    let texto = "";
    if (typeof valor === "string" || typeof valor === "number") texto = String(valor);
    else if (valor && typeof valor === "object" && typeof valor.nodeType === "number") texto = valor.textContent || "";
    return texto.trim().slice(0, MAX_TEXTO_MARCO);
  }

  const CAMPOS_MARCO = [
    ["title", "titulo"],
    ["subtitle", "subtitulo"],
    ["caption", "pie"],
  ];

  function plotEnvuelto(contexto, opciones) {
    let o = opciones;
    if (o && typeof o === "object") {
      o = { ...o };
      for (const [clave, destino] of CAMPOS_MARCO) {
        if (!(clave in o)) continue;
        const texto = textoDe(o[clave]);
        if (texto && !contexto.marco[destino]) contexto.marco[destino] = texto;
        delete o[clave];
      }
      if (contexto.leyenda === "oculta") {
        for (const escala of ["color", "opacity", "symbol"]) {
          if (o[escala] && typeof o[escala] === "object") o[escala] = { ...o[escala], legend: false };
        }
      }
    }
    const warnOriginal = console.warn;
    console.warn = function (...args) {
      contexto.avisos.push(args.map(String).join(" "));
      warnOriginal.apply(console, args);
    };
    try {
      const resultado = PlotReal.plot(o);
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
    // Sin el parche, `mark.plot()` dibuja igual; solo no se capturan su título ni sus avisos.
  }

  // ------------------------------------------------------------------ compilación

  const COMENTARIOS_INICIALES = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/;
  const FORMA_FUNCION = /^(?:function\b|async\b|\(|[A-Za-z_$][\w$]*\s*=>)/;

  const envolverExpresion = (codigo) => "return (\n" + codigo.replace(/;\s*$/, "") + "\n)" + SUFIJO;
  const envolverCuerpo = (codigo) => "return (async function () {\n" + codigo + "\n}).call(this)" + SUFIJO;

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

  const medidaValida = (valor) => typeof valor === "number" && Number.isFinite(valor) && valor > 0;

  /**
   * Reduce #grafica (con `zoom`, conservando proporciones) para que todo su contenido quepa en la caja del
   * documento: las recetas tienen alto fijo y un marco ancho y bajo cortaba el eje. Nunca agranda. Sin medidas
   * válidas no reduce.
   */
  function ajustarAlMarco(grafica) {
    grafica.style.zoom = "";
    try {
      const contenido = gancho.medirContenido();
      const caja = gancho.medirCaja();
      if (![contenido.ancho, contenido.alto, caja.ancho, caja.alto].every(medidaValida)) return;
      const factor = Math.min(1, caja.ancho / contenido.ancho, caja.alto / contenido.alto);
      // Hacia abajo: redondear hacia arriba podría dejar el contenido una fracción de píxel más alto que la caja.
      if (factor < 1) grafica.style.zoom = String(Math.floor(Math.max(REDUCCION_MINIMA, factor) * 1000) / 1000);
    } catch {
      grafica.style.zoom = "";
    }
  }

  function quitarGlifoDeAviso(raiz) {
    raiz.querySelectorAll("svg > text").forEach((nodo) => {
      const tituloNodo = nodo.querySelector("title");
      const textoTitulo = tituloNodo ? tituloNodo.textContent || "" : "";
      if ((nodo.textContent || "").trim().startsWith("⚠") && /warning/i.test(textoTitulo)) nodo.remove();
    });
  }

  const esElemento = (valor) => Boolean(valor) && typeof valor === "object" && valor.nodeType === 1;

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
    const miTurno = ++turno;
    ultimoMensaje = mensaje;
    const grafica = contenedor();
    grafica.replaceChildren();
    // Cada dibujo empieza sin reducción (también el redibujo tras un cambio de tamaño y uno que termina en error).
    grafica.style.zoom = "";
    const tamano = gancho.medir();
    ultimoTamano = tamano;
    const { id } = mensaje;

    if (!PlotReal || !d3Real || typeof PlotReal.plot !== "function") {
      return respuestaError(id, "entorno", "Plot or d3 is not available");
    }

    const compilado = compilar(mensaje.codigo);
    if (compilado.error) {
      return respuestaError(id, "sintaxis", compilado.error.message);
    }

    const contexto = { marco: {}, avisos: [], ultimoPlot: null, leyenda: mensaje.leyenda };
    const datos = mensaje.datos.map((fila) => ({ ...fila }));
    const columnas = mensaje.columnas.map((columna) => ({ name: columna.name, type: columna.type }));
    const { ancho, alto } = tamano;
    const valores = [
      crearPlot(contexto), d3Real, topojsonReal, datos, datos, ancho, ancho, alto, alto, columnas, mensaje.totalFilas,
      TEMAS, T, ESTILO, TIPO, HALO, GLOBO, FUENTE, punto, formatear, diferencia, poblacion,
      bloque, titulo, subtitulo, pie, colorCambio, MAX_COLOR, gruposDeColor, helpersRetirado,
      ayudanteRetirado("geometryFeatures"), ayudanteRetirado("waffleY"), ayudanteRetirado("sankey"),
    ];

    contextoActivo = contexto;
    try {
      let valor = compilado.fn.apply(undefined, valores);
      if (compilado.forma === "expresion" && typeof valor === "function") valor = valor(datos, ancho, alto);
      valor = await valor;
      if (miTurno !== turno) return null;

      const elemento = esElemento(valor) ? valor : esElemento(contexto.ultimoPlot) ? contexto.ultimoPlot : null;
      if (!elemento) {
        return respuestaError(id, "sin-elemento", "The code returned no element");
      }
      grafica.replaceChildren(elemento);
      quitarGlifoDeAviso(grafica);
      ajustarAlMarco(grafica);
      const marco = {};
      if (contexto.marco.titulo) marco.titulo = contexto.marco.titulo;
      if (contexto.marco.subtitulo) marco.subtitulo = contexto.marco.subtitulo;
      if (contexto.marco.pie) marco.pie = contexto.marco.pie;
      return { canal: CANAL, v: VERSION, tipo: "dibujada", id, marco, avisos: contexto.avisos.slice() };
    } catch (err) {
      if (miTurno !== turno) return null;
      grafica.replaceChildren();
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
    const { id, codigo, datos, columnas, totalFilas, leyenda } = datosMensaje;
    if (typeof id !== "string" || id.length < 1 || id.length > 100) return null;
    if (typeof codigo !== "string") return null;
    if (!Array.isArray(datos) || !datos.every(esObjeto)) return null;
    if (!Array.isArray(columnas)) return null;
    if (!columnas.every((c) => esObjeto(c) && typeof c.name === "string" && typeof c.type === "string")) return null;
    if (typeof totalFilas !== "number" || !Number.isFinite(totalFilas)) return null;
    if (leyenda !== "auto" && leyenda !== "oculta") return null;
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
      // Se mide sin la reducción del dibujo anterior y se devuelve en el acto (sin pintar entre medio).
      const grafica = contenedor();
      const reduccion = grafica.style.zoom;
      grafica.style.zoom = "";
      const tamano = gancho.medir();
      grafica.style.zoom = reduccion;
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

  const gancho = { procesar, entorno, medir, medirContenido, medirCaja };
  globalThis.__vtChartSandbox = gancho;
})();
