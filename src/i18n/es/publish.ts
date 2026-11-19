// Área "publish" del catálogo — diálogo «Guardar análisis en Ibero Data» (paquete help-dialogs).
export const publish = {
  dialog: {
    title: "Guardar análisis en Ibero Data",
    subtitle: "Dataset: {dataset} · {organization}",
    close: "Cerrar",
    intro:
      "Tu análisis se guardará en Ibero Data, dentro de este dataset. Desde ahí podrás verlo, compartirlo y volver a abrirlo en vistrace para seguir editándolo.",
  },
  mode: {
    legend: "¿Qué quieres hacer?",
    update: "Actualizar «{title}»",
    create: "Guardar como análisis nuevo",
  },
  result: {
    label: "Resultado que se guardará",
    helper:
      "Se guardan los datos de este paso como resultado del análisis, junto con todos los pasos de la página «{page}», para que puedas volver a abrirlo y editarlo.",
    empty: "Todavía no hay resultados en esta página. Agrega una tabla o una gráfica y espera a que termine de calcularse.",
    option: "{step} · {detail} — {page}",
    optionNoDetail: "{step} — {page}",
  },
  title: {
    label: "Título",
    helper: "Así aparecerá en Ibero Data.",
  },
  slug: {
    label: "Dirección web (URL)",
    helper: "Se crea a partir del título. Usa solo minúsculas, números y guiones, por ejemplo: ventas-2024.",
    error: "Usa solo minúsculas, números y guiones, sin espacios ni acentos.",
  },
  folder: {
    label: "Carpeta en Ibero Data",
    helper: "Sirve para organizar tus análisis dentro del dataset.",
  },
  description: {
    label: "Descripción (opcional)",
  },
  visibility: {
    label: "Visibilidad",
    private: "Privado",
    public: "Público",
    helper: "Ibero Data aplica esta visibilidad con sus propias reglas de acceso.",
  },
  blocked: {
    missingTables:
      "No se puede guardar porque esta página usa tablas que no forman parte del dataset «{dataset}»: {tables}. Quita los pasos que usan esas tablas o muévelos a otra página.",
    noDatasetTable:
      "Esta página no usa ninguna tabla del dataset «{dataset}». Agrega una fuente de datos de este dataset para poder guardar.",
    notReady: "Ese resultado todavía no está listo. Espera a que termine de calcularse e inténtalo de nuevo.",
    noRole:
      "Puedes explorar estos datos, pero para guardar análisis en Ibero Data necesitas ser Administrador o Editor de esta organización.",
    expired:
      "Tu permiso para guardar expiró. Regresa a Ibero Data y vuelve a abrir este análisis con «Crear análisis con vistrace».",
    notConnected:
      "Este análisis no está conectado a Ibero Data. Para guardarlo ahí, ábrelo desde un recurso de Ibero Data con el botón «Crear análisis con vistrace».",
  },
  actions: {
    cancel: "Cancelar",
    create: "Guardar análisis",
    update: "Actualizar análisis",
    saving: "Guardando…",
  },
  success: {
    title: "Análisis guardado",
    body: "Guardamos «{title}» en Ibero Data, en el dataset «{dataset}».",
    bodyRows: {
      one: "Guardamos «{title}» ({count} fila) en Ibero Data, en el dataset «{dataset}».",
      other: "Guardamos «{title}» ({count} filas) en Ibero Data, en el dataset «{dataset}».",
    },
    hint: "Para verlo, abre o recarga la página del dataset en Ibero Data.",
    open: "Abrir Ibero Data",
    newTab: "(se abre en otra pestaña)",
    keepEditing: "Seguir editando",
  },
} as const;
