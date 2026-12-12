// Área "sidebar" del catálogo — textos del panel lateral. `data` y `style` los llena el paquete data-panel;
// el resto de las claves de la barra lateral las agrega shell-core.
export const sidebar = {
  data: {
    heading: "Datos",
    upload: "Subir archivo",
    uploading: "Subiendo…",
    uploadingStatus: "Subiendo archivos, espera un momento.",
    show: "Mostrar datos",
    hide: "Ocultar datos",
    searchLabel: "Buscar tablas",
    searchPlaceholder: "Buscar tablas…",
    noResults: "Sin resultados para «{query}»",
    empty: {
      drop: "Arrastra aquí archivos CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON.",
      keyboard: "También puedes usar el botón «Subir archivo».",
      loadSample: "Cargar datos de ejemplo",
      loadingSample: "Cargando…",
    },
    row: {
      columns: { one: "{count} col.", other: "{count} cols." },
      geoBadge: "Geo",
      createMap: "Crear mapa de {table} con la unión sugerida",
      openAsSource: "Abrir {table} como paso de fuente de datos",
      deleteTable: "Eliminar la tabla {table}",
      deleting: "Eliminando la tabla {table}…",
    },
    roles: {
      geometry: "Geo",
      latitude: "Lat",
      longitude: "Lon",
      join_key: "Clave",
    },
    suggestion: {
      title: "Unión sugerida para el mapa",
      checked: {
        one: "Se revisó {count} tabla sin geometría y se eligió la que mejor coincide por el nombre de la clave y los valores compartidos.",
        other:
          "Se revisaron {count} tablas sin geometría y se eligió la que mejor coincide por el nombre de la clave y los valores compartidos.",
      },
      none: "Todavía no hay una tabla con una clave en común. Sube una con una clave compartida, como el código o el nombre del estado, para crear el mapa con un clic.",
      bestMatch: "Mejor coincidencia",
      strength: {
        strong: "Alta",
        good: "Buena",
        possible: "Posible",
      },
      joinOn: "Une la columna {left} con la columna {right}.",
      create: "Crear mapa",
      createLabel: "Crear mapa con {table}",
    },
    fileMeta: "{size} · {type}",
    errors: {
      tooBigTitle: "Archivo demasiado grande",
      tooBig: {
        one: "{names} supera el límite de 500 MB.",
        other: "{names} superan el límite de 500 MB.",
      },
      unsupportedTitle: "Formato no compatible",
      unsupported: {
        one: "{names} no es un formato válido. Usa CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON.",
        other: "{names} no son formatos válidos. Usa CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON.",
      },
      uploadTitle: {
        one: "No se pudo subir {count} archivo",
        other: "No se pudieron subir {count} archivos",
      },
      severalTitle: "Algunos archivos no se pudieron subir",
      andMore: "y {count} más",
      rateLimited: {
        one: "No se subió {names}: el servidor acepta hasta 30 archivos por minuto, contando los que subiste hace poco. Espera un minuto y vuelve a subirlo.",
        other: "No se subieron {count} archivos ({names}): el servidor acepta hasta 30 archivos por minuto, contando los que subiste hace poco. Espera un minuto y vuelve a subirlos.",
      },
      sampleTitle: "No se pudieron cargar los datos de ejemplo",
      sampleDownload: "No se pudo descargar el archivo de ejemplo ({status}).",
      deleteTitle: "No se pudo eliminar la tabla",
    },
    confirmDelete: {
      title: "Eliminar tabla",
      message: "¿Eliminar «{table}»? Esta acción no se puede deshacer.",
    },
  },
  style: {
    heading: "Estilo",
    close: "Cerrar el panel de estilo",
    soon: "Los controles de estilo llegarán pronto.",
    hint: "Selecciona un paso para personalizar su apariencia.",
    theme: {
      heading: "Apariencia",
      mono: "Escala de grises",
      monoHint:
        "Muestra la interfaz en blanco, negro y grises. Lo que eliges, los colores de las gráficas, los errores y los avisos no cambian.",
    },
  },
} as const;
