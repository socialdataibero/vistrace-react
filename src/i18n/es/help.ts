// Área "help" del catálogo — centro de ayuda, bienvenida y estado vacío (paquete help-dialogs).
export const help = {
  dialog: {
    title: "Ayuda",
    close: "Cerrar ayuda",
    tabsLabel: "Secciones de la ayuda",
    tabs: {
      "primeros-pasos": "Primeros pasos",
      "tipos-de-paso": "Tipos de paso",
      atajos: "Atajos y gestos",
      preguntas: "Preguntas frecuentes",
    },
  },
  button: {
    label: "Ayuda",
  },
  gettingStarted: {
    intro: "Un análisis en vistrace se arma con pasos conectados entre sí. Estas son las cinco etapas para empezar.",
    steps: {
      data: {
        title: "Sube o elige tus datos",
        body: "Abre la sección «Datos» del panel lateral (con el botón «Mostrar datos» si está oculta) y usa «Subir archivo». Se aceptan archivos CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON. Si llegaste desde Ibero Data, tus tablas ya aparecen ahí.",
      },
      source: {
        title: "Crea un paso «Fuente de datos»",
        body: "Elige una tabla de la sección «Datos» o usa el botón «Fuente de datos» de la barra de herramientas (atajo: F). El paso muestra una vista previa de tus datos.",
      },
      prepare: {
        title: "Prepara los datos",
        body: "Con un paso seleccionado, agrega «Agrupar y resumir», «Unir tablas» o «Quitar duplicados». Cada paso nuevo se conecta al anterior.",
      },
      view: {
        title: "Mira la tabla o crea una gráfica",
        body: "Agrega «Ver tabla» para revisar el resultado, o «Crear gráfica» para elegir el tipo de gráfica y las columnas que quieres mostrar.",
      },
      save: {
        title: "Guarda y comparte",
        body: "Tus cambios se guardan solos mientras tengas conexión. Desde el menú del análisis usa «Guardar versión…» para marcar un punto al que puedas volver, «Guardar análisis en Ibero Data» si vienes de ahí, o «Compartir página (solo lectura)» para enviar un enlace.",
      },
    },
    tip: "Con {undo} puedes deshacer los cambios en los pasos, marcos y páginas, mientras no recargues la página. El historial conserva solo los últimos 100 cambios.",
  },
  stepTypes: {
    intro: "Cada paso hace una tarea. Se conectan de izquierda a derecha: el resultado de uno es la entrada del siguiente.",
    shortcutLabel: "Atajo:",
    extra: {
      pages: {
        title: "Páginas",
        body: "Separan temas o vistas dentro del mismo análisis. Cada página tiene sus propios pasos.",
      },
      frames: {
        title: "Marcos",
        body: "Agrupan pasos visualmente. Selecciona varios pasos y crea un marco desde el menú del botón derecho.",
      },
    },
    moreHeading: "Para ordenar tu trabajo",
    descriptions: {
      controls:
        "Arma una barra de filtros (listas, opciones, casillas para elegir varios valores, interruptor, búsqueda de texto, mínimos, máximos y rangos de números o fechas) sobre las columnas del paso anterior. Lo que elijas se aplica a este paso y a todos los pasos siguientes. Mientras ningún filtro tenga un valor, pasan todas las filas.",
    },
  },
  shortcuts: {
    intro: "Los atajos de teclado funcionan cuando el foco está en el lienzo y no estás escribiendo en un campo.",
    keyboardHeading: "Atajos de teclado",
    gesturesHeading: "Gestos con ratón o trackpad",
    gesturesIntro: "Estos gestos necesitan ratón o trackpad. Cuando existe una forma de hacerlo con el teclado, aparece al lado.",
    keyboardAlternative: "Con teclado: {alternative}",
    alternativeSeparator: "o",
  },
  faq: {
    intro: "Respuestas a lo que más se pregunta.",
    items: {
      autosave: {
        q: "¿Mi trabajo se guarda solo?",
        a: "Sí, mientras tengas conexión. Unos instantes después de cada cambio, vistrace guarda tu análisis en tu cuenta. Si acabas de hacer un cambio, espera unos segundos antes de cerrar. Si ves «Sin conexión», tus cambios todavía no están guardados.",
      },
      versions: {
        q: "¿Qué son las versiones guardadas?",
        a: "Son copias de tu análisis en un momento concreto, a las que puedes volver. Las versiones se guardan solo en este navegador. Se borran al cerrar sesión o cuando la sesión caduca, y solo se conservan las 20 más recientes de todos tus análisis, incluidas las copias automáticas «Antes de abrir…». Para conservar una copia, usa «Descargar copia (.vistrace)».",
      },
      several: {
        q: "¿Puedo tener varios análisis?",
        a: "Cada cuenta tiene un análisis; si llegas desde Ibero Data, hay uno por cada dataset. Para separar temas usa páginas. Para volver a un estado anterior usa «Guardar versión…». Si prefieres descargar una copia (.vistrace), ten en cuenta que al abrirla se eliminan las tablas subidas a tu cuenta; lee la siguiente pregunta.",
      },
      openCopy: {
        q: "¿Qué pasa cuando abro una copia (.vistrace)?",
        a: "Se reemplaza el análisis actual y se eliminan todas las tablas que has subido a tu cuenta, también las de otros análisis. No se puede deshacer. Las copias no incluyen las tablas de más de 100,000 filas, así que tendrías que subirlas de nuevo. Si quieres conservar algo, usa antes «Descargar copia (.vistrace)».",
      },
      share: {
        q: "¿Cómo comparto mi análisis?",
        a: "Usa «Compartir página (solo lectura)» en el menú del análisis. Se comparte una copia de la página actual tal como está ahora; los cambios posteriores no se reflejan. El enlace se puede abrir una sola vez, dentro de las próximas 24 horas: si quien lo recibe recarga o cierra la página, ya no podrá volver a verla.",
      },
      ibero: {
        q: "¿Cómo vuelvo a Ibero Data?",
        a: "Si entraste desde Ibero Data, abre el menú de tu cuenta y elige «Ir a Ibero Data». Se abre en otra pestaña y tu análisis sigue guardado.",
      },
      support: {
        q: "¿A quién le pido ayuda?",
        a: "Escribe a la persona o al equipo que administra vistrace en tu organización. Si tu cuenta viene de Ibero Data, también puedes consultar a su equipo de soporte.",
      },
    },
  },
  welcome: {
    title: "Te damos la bienvenida a vistrace",
    line1: "Sube tus datos y conéctalos paso a paso sobre el lienzo.",
    line2: "Prepara la información: agrupa, filtra y une tablas.",
    line3: "Mira el resultado como tabla o gráfica. Tus cambios se guardan automáticamente mientras tengas conexión.",
    dontShowAgain: "No volver a mostrar",
    seeGuide: "Ver primeros pasos",
    start: "Empezar",
  },
  emptyHint: {
    title: "Esta página está vacía",
    body: "Empieza con una fuente de datos: es el paso que lee una tabla y la deja lista para trabajar.",
    openData: "Mostrar datos",
    addSource: "Agregar fuente de datos",
    seeGuide: "Ver primeros pasos",
  },
} as const;
