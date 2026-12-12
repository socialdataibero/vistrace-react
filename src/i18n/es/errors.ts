// Área "errors" del catálogo — mensajes de error en lenguaje claro que usa src/lib/errorMessages.ts (paquete foundation).
export const errors = {
  previousStep: "el paso anterior",
  types: {
    integer: "números enteros",
    number: "números",
    text: "texto",
    date: "fechas",
    boolean: "valores verdadero/falso",
    geometry: "geometrías",
    other: "otro tipo de dato",
  },
  functions: {
    count: "Contar",
    sum: "Sumar",
    avg: "Promedio",
    min: "Mínimo",
    max: "Máximo",
  },
  conversion: {
    joinTitle: "No se pudieron unir las tablas",
    joinDetail:
      "La columna «{textColumn}» tiene texto (por ejemplo «{value}») y «{otherColumn}» tiene {otherType}. Para unir dos tablas, las dos columnas deben tener el mismo tipo de dato y valores que coincidan, por ejemplo un ID con otro ID.",
    joinDetailOneColumn:
      "La columna «{textColumn}» tiene texto (por ejemplo «{value}») y la otra columna tiene {otherType}. Para unir dos tablas, las dos columnas deben tener el mismo tipo de dato y valores que coincidan, por ejemplo un ID con otro ID.",
    joinDetailNoColumn:
      "Una de las columnas tiene texto (por ejemplo «{value}») y la otra tiene {otherType}. Para unir dos tablas, las dos columnas deben tener el mismo tipo de dato y valores que coincidan, por ejemplo un ID con otro ID.",
    joinHint: "Elige otra pareja de columnas o convierte la columna en un paso «Consulta SQL».",
    title: "Hay un valor con un tipo de dato inesperado",
    detail: "«{value}» no se puede convertir a {type}.",
    hint: "Revisa que la columna tenga solo {type} o elige otra columna.",
  },
  typeMismatch: {
    joinTitle: "No se pudieron unir las tablas",
    title: "No se pueden comparar estos datos",
    detail: "Una columna tiene {left} y la otra tiene {right}.",
    hint: "Elige columnas con el mismo tipo de dato o conviértelas en un paso «Consulta SQL».",
  },
  column: {
    title: "No existe la columna «{column}»",
    detail: "Puede que se haya renombrado o quitado en un paso anterior.",
    candidates: "Columnas parecidas: {list}.",
    hint: "Elige otra columna en la configuración de este paso.",
  },
  table: {
    title: "No se encontró la tabla «{table}»",
    genericTitle: "No se encontró una tabla o función que usa este paso",
    hint: "Puede que se haya eliminado. Vuelve a subirla desde la sección «Datos» o elige otra tabla.",
  },
  ambiguous: {
    title: "La columna «{column}» aparece en las dos tablas",
    hint: "En la consulta SQL indica de qué tabla viene (tabla.columna).",
  },
  function: {
    title: "No se puede calcular «{fn}» con esta columna",
    detail: "La columna tiene {type}.",
    hint: "Usa «Contar» o elige una columna de números.",
  },
  numericColumn: {
    title: "«{column}» no es una columna de números",
    hint: "Para «{fn}» elige una columna numérica, o usa «Contar».",
  },
  groupBy: {
    title: "Falta agrupar una columna",
    detail: "Una columna de la lista no está en el GROUP BY ni dentro de una función de resumen.",
    hint: "En SQL, agrega la columna al GROUP BY o usa una función como SUM o COUNT.",
  },
  syntax: {
    title: "La consulta SQL tiene un error de escritura",
    detail: "Revisa la consulta cerca de «{token}».",
    hint: "Revisa comas, comillas y nombres de columnas.",
    incompleteDetail: "La consulta está incompleta: termina antes de tiempo.",
    incompleteHint: "Revisa que cada paréntesis y cada comilla estén cerrados.",
  },
  parentheses: {
    title: "Falta abrir o cerrar un paréntesis",
  },
  singleStatement: {
    title: "Escribe una sola consulta",
    detail: "Cada paso ejecuta una sola consulta a la vez.",
    hint: "Quita el punto y coma o las consultas adicionales.",
  },
  readOnly: {
    title: "Solo se permiten consultas de lectura",
    detail: "Un paso solo puede leer datos: no puede crear, cambiar ni borrar tablas.",
    hint: "Empieza la consulta con SELECT o WITH.",
  },
  unknownStart: {
    title: "No se reconoce la primera palabra de la consulta",
    detail: "La consulta empieza con «{word}».",
    hint: "Revisa cómo está escrita: una consulta de lectura empieza con SELECT o WITH.",
    hintSuggest: "¿Quisiste escribir {suggestion}? Una consulta de lectura empieza con SELECT o WITH.",
  },
  technical: {
    withOriginal: "{message} (original: {raw})",
  },
  forbidden: {
    detail: "La consulta usa una tabla, un esquema o una función que tu cuenta no puede usar.",
    hint: "Usa solo tablas de tu cuenta.",
  },
  fileRead: {
    title: "No se pudo leer el archivo como {format}",
    hint: "Revisa que el archivo esté completo y bien formado, y vuelve a subirlo.",
  },
  date: {
    title: "Hay una fecha o un valor con formato no reconocido",
    detail: "Valor: «{value}».",
    hint: "Revisa el formato de la columna.",
  },
  range: {
    title: "Un cálculo dio un resultado fuera de rango",
    detail: "Un valor quedó fuera del rango que admite el cálculo, por ejemplo un número demasiado grande o una división entre cero.",
    hint: "Revisa divisiones entre cero o números muy grandes.",
  },
  memory: {
    title: "Los datos son demasiado grandes para este cálculo",
    hint: "Filtra o agrupa los datos antes de este paso.",
  },
  noInput: {
    title: "Este paso no recibe datos",
    hint: "Conecta una tabla a la entrada de este paso.",
  },
  joinInputs: {
    title: "Faltan tablas para unir",
    hint: "Conecta dos tablas a este paso.",
  },
  upstreamEmpty: {
    title: "Los pasos anteriores todavía no tienen datos",
    hint: "Espera a que terminen o revisa si tienen un error.",
  },
  joinColumns: {
    title: "Elige una columna de cada tabla",
    hint: "Usa las listas de columnas de este paso.",
  },
  noTable: {
    title: "Elige una tabla",
    hint: "Selecciona una de las tablas que subiste.",
  },
  noQuery: {
    title: "Escribe una consulta SQL",
  },
  noCode: {
    title: "Escribe el código",
  },
  inputVariable: {
    title: "Primero conecta una tabla a este paso",
    detail: "«input» solo existe cuando este paso recibe datos de otro.",
    hint: "Conecta una tabla a la entrada de este paso, o escribe en la consulta el nombre de una tabla de tu cuenta.",
  },
  jsResult: {
    title: "El código debe devolver una lista de filas",
    rowDetail: "La fila {row} no es un objeto.",
    hint: "Devuelve una lista de objetos, por ejemplo: return input;",
  },
  jsError: {
    title: "El código tiene un error",
    typeDetail: "El código usa un valor que no existe o que no es del tipo esperado.",
    referenceDetail: "El código usa un nombre que no está definido.",
    syntaxDetail: "El código tiene un error de escritura, por ejemplo una coma o un paréntesis de más o de menos.",
    rangeDetail: "Un valor del código quedó fuera del rango permitido.",
    hint: "Revisa el código de este paso. El mensaje original está en los detalles técnicos.",
  },
  cycle: {
    title: "Hay una conexión circular entre pasos",
    hint: "Quita una de las conexiones.",
  },
  network: {
    title: "No hay conexión con el servidor",
    hint: "Revisa tu conexión a internet e inténtalo de nuevo.",
  },
  session: {
    title: "Tu sesión terminó",
    hint: "Vuelve a iniciar sesión.",
  },
  permission: {
    title: "No tienes permiso para esta acción",
  },
  notFound: {
    title: "No se encontró lo que buscabas",
  },
  tooLarge: {
    title: "El archivo o los datos son demasiado grandes",
    hint: "Prueba con un archivo más pequeño o filtra los datos.",
  },
  timeout: {
    title: "El cálculo tardó demasiado",
    hint: "Filtra o agrupa los datos e inténtalo de nuevo.",
  },
  server: {
    title: "Hubo un problema en el servidor",
    hint: "Inténtalo de nuevo en unos minutos.",
  },
  fallback: {
    title: "No se pudo completar este paso",
    hint: "Revisa la configuración. Si el problema continúa, copia los detalles técnicos y compártelos con soporte.",
  },
} as const;
