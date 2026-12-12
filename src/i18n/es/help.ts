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
    intro: "Un análisis en vistrace se arma con pasos conectados entre sí. Estas son las etapas para empezar.",
    steps: {
      data: {
        title: "Sube tus datos",
        body: "Abre la sección «Datos» del panel lateral (con el botón «Mostrar datos» si está oculta) y usa «Subir archivo», o arrastra los archivos al panel. Se aceptan archivos CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON. Mientras no haya tablas, también puedes usar «Cargar datos de ejemplo». Si llegaste desde Ibero Data, tus tablas ya aparecen ahí.",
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
      assistant: {
        title: "Pide ayuda al asistente (opcional)",
        body: "Abre el «Asistente de IA» desde la barra de herramientas y conversa con él sobre tus datos. Si dice que no tiene un modelo conectado, conéctalo en «Configurar asistente» (según el proveedor, la clave puede ser opcional). Cuando proponga cambios en tu análisis, no se aplica nada hasta que pulses «Permitir».",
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
        body: "Agrupan pasos visualmente. Selecciona varios pasos y crea un marco desde el menú del paso (clic derecho, o Mayús + F10 con el teclado).",
      },
      style: {
        title: "Panel de estilo",
        body: "Se abre desde el botón «Panel de estilo» de la barra de herramientas. Todavía no tiene controles: por ahora solo avisa que llegarán pronto.",
      },
    },
    moreHeading: "Para ordenar tu trabajo",
    assistantHeading: "Con el asistente",
    assistantExtra: {
      proposal: {
        title: "Pasos que propone el asistente",
        body: "El asistente puede proponer pasos nuevos o cambiar el código de una gráfica desde código. Primero ves la lista de cambios y no se aplica nada hasta que pulses «Permitir». Con «Rechazar» no cambia nada. El código de los pasos que lo tienen (consulta SQL, JavaScript y gráfica desde código) está en un desplegable cerrado («Ver el código del paso…») para que lo leas antes de decidir.",
      },
      javascript: {
        title: "Aviso en «JavaScript (avanzado)»",
        body: "Si entre los cambios propuestos hay un paso «JavaScript (avanzado)», la lista muestra siempre un aviso: ese código se ejecuta en tu navegador, con tu sesión abierta, y puede leer tus datos y enviarlos a otro sitio. Permítelo solo si entiendes lo que hace.",
      },
    },
    descriptions: {
      javascript:
        "Transforma las filas con código JavaScript. El código se ejecuta en tu navegador, con tu sesión abierta: úsalo solo si entiendes lo que hace.",
      controls:
        "Arma una barra de filtros (listas, opciones, casillas para elegir varios valores, interruptor, búsqueda de texto, mínimos, máximos y rangos de números o fechas) sobre las columnas del paso anterior. Lo que elijas se aplica a este paso y a todos los pasos siguientes. Mientras ningún filtro tenga un valor, pasan todas las filas.",
    },
  },
  shortcuts: {
    intro: "Los atajos de teclado funcionan cuando el foco está en el lienzo y no estás escribiendo en un campo.",
    keyboardHeading: "Atajos de teclado",
    assistantHeading: "En el asistente",
    assistantIntro: "Estas teclas funcionan cuando escribes en el cuadro de mensaje del «Asistente de IA».",
    assistantSend: "Enviar el mensaje",
    assistantNewLine: "Agregar una línea",
    gesturesHeading: "Gestos con ratón o trackpad",
    gesturesIntro: "Estos gestos se hacen con ratón o trackpad. Cada uno trae al lado la forma de hacerlo con el teclado.",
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
      assistant: {
        q: "¿Qué es el Asistente de IA y cómo lo conecto?",
        a: "Es un panel de conversación que te ayuda con tus datos y puede proponer pasos para tu análisis. Ábrelo con el botón «Asistente de IA» de la barra de herramientas. Cada cuenta conecta su propio modelo: en «Configurar asistente» eliges el proveedor, escribes tu clave (en algunos proveedores es opcional y se pide una dirección), pulsas «Probar conexión», eliges el modelo y pulsas «Guardar». Tu clave se guarda cifrada y solo la usa tu cuenta; el consumo se cobra en tu cuenta del proveedor. Las cuentas de visitante no pueden conectar un modelo propio.",
      },
      permission: {
        q: "¿El asistente cambia mi análisis por su cuenta?",
        a: "No. Cuando quiere agregar pasos o cambiar una gráfica desde código, te muestra la lista y espera. Si pulsas «Permitir», se aplican los cambios y puedes deshacerlos con el atajo de deshacer. Si pulsas «Rechazar», o si escribes otro mensaje sin elegir, no se cambia nada. Si en la lista hay un paso «JavaScript (avanzado)», verás un aviso: ese código se ejecuta en tu navegador, con tu sesión abierta.",
      },
      assistantData: {
        q: "¿Qué datos recibe el asistente?",
        a: "Al proveedor de tu modelo se envían los nombres de tus tablas y columnas, un resumen de los pasos, la conversación y el código de una gráfica desde código cuando la hay. Las filas de tus datos no salen.",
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
