// Engine, DuckDB and sandbox errors stay English in code; this maps them to plain Spanish for the person using the
// canvas (SDI-139 usability: "Recuperación de errores"). Unknown messages pass through unchanged.

type Rule = [pattern: RegExp, message: string | ((match: RegExpExecArray) => string)];

const RULES: Rule[] = [
  [/^(Table|Distinct|Group|Controls|Chart) node requires an input connection$/i, "Conecta una fuente de datos a la entrada de este nodo."],
  [/^Join node requires two input connections$/i, "Conecta dos tablas: una a la entrada izquierda y otra a la derecha."],
  [/^Both upstream nodes must have results$/i, "Las dos tablas conectadas deben tener resultado antes de unirlas. Revisa los nodos anteriores."],
  [/^Join columns must be specified$/i, "Elige la columna de cada tabla que se usará para unirlas."],
  [/^Upstream node has no results$/i, "El nodo anterior todavía no tiene resultado. Revísalo o vuelve a ejecutarlo."],
  [/^No SQL query provided$/i, "Escribe una consulta SQL antes de ejecutar."],
  [/^No table selected$/i, "Elige una tabla de origen."],
  [/Binder Error: Referenced column "([^"]+)" not found/i, (m) => `No se encontró la columna «${m[1]}». Revisa las columnas de la fuente y vuelve a ejecutar.`],
  [/Catalog Error: Table with name ([^\s]+) does not exist/i, (m) => `La tabla «${m[1]}» no existe o ya no está disponible. Elige otra tabla.`],
  [/Parser Error: syntax error at or near "([^"]+)"/i, (m) => `La consulta SQL tiene un error de escritura cerca de «${m[1]}».`],
  [/Parser Error/i, "La consulta SQL tiene un error de escritura. Revísala."],
  [/Conversion Error: Could not convert string '([^']*)' to ([A-Z0-9]+)/i, (m) => `El valor «${m[1]}» no se puede convertir a número o fecha (${m[2]}). Revisa el tipo de la columna.`],
  [/Binder Error: No function matches/i, "Esa operación no se puede aplicar a ese tipo de columna (por ejemplo, sumar texto)."],
  [/Only read-only queries \(SELECT\/WITH\) are allowed/i, "Solo se permiten consultas de lectura que empiecen con SELECT o WITH. Revisa la primera palabra de la consulta."],
  [/Only one SQL statement is allowed/i, "Escribe una sola consulta a la vez (sin varios «;»)."],
  [/Unbalanced parentheses/i, "A la consulta le falta abrir o cerrar un paréntesis."],
  [/The Ibero Data file is larger than 500 MB/i, "El archivo de Ibero Data pesa más de 500 MB y no se puede abrir en vistrace."],
  [/cannot download the file from Ibero Data/i, "No se pudo descargar el archivo desde Ibero Data. Vuelve a abrirlo desde Ibero Data."],
  [/JavaScript nodes must return an array of objects/i, "El código JavaScript debe devolver una lista de objetos, por ejemplo: return input;"],
  [/JavaScript nodes can return up to (\d+) rows/i, (m) => `El código JavaScript puede devolver como máximo ${Number(m[1]).toLocaleString("es-MX")} filas.`],
  [/JavaScript output is too large/i, "El resultado del código JavaScript es demasiado grande."],
  [/JavaScript execution timed out/i, "El código JavaScript tardó demasiado y se detuvo."],
  [/JavaScript row (\d+) is not an object/i, (m) => `La fila ${m[1]} que devuelve el código JavaScript no es un objeto.`],
  [/Could not (run|read) JavaScript|Invalid JavaScript sandbox response/i, "No se pudo ejecutar el código JavaScript."],
  [/Select numeric grid columns for X, Y, and Value/i, "Elige columnas numéricas para X, Y y Valor."],
  [/Choose different source and target columns for a Sankey/i, "Elige columnas distintas para origen y destino del diagrama de Sankey."],
  [/Connect a GeoJSON or TopoJSON table/i, "Conecta una tabla GeoJSON o TopoJSON para dibujar este mapa."],
  [/does not contain valid geometries/i, "La tabla geográfica conectada no contiene geometrías válidas."],
  [/Failed to fetch|NetworkError/i, "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo."],
];

export function userErrorMessage(raw: unknown): string {
  const text = String(raw instanceof Error ? raw.message : raw ?? "").replace(/^Error:\s*/i, "").trim();
  for (const [pattern, message] of RULES) {
    const match = pattern.exec(text);
    if (match) return typeof message === "string" ? message : message(match);
  }
  return text;
}
