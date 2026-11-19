# Textos de la interfaz (es-MX)

Todos los textos visibles viven en `src/i18n/es/<área>.ts`. No hay librería: es un objeto tipado.

## Cambiar un texto

1. Busca el texto en `src/i18n/es/` y cámbialo ahí. No hace falta tocar componentes ni tests.
2. Corre `npx vitest run src/i18n` y `npx tsc --noEmit`.

## Agregar un texto

1. Agrégalo en el archivo del área que corresponde (cada área tiene un paquete dueño; ver el comentario
   al inicio de cada archivo). Si es un texto compartido (Aceptar, Cancelar…) usa `common`. `common` es vocabulario compartido y puede
   contener entradas que aún no se usan: no se borran por estar sin referencias (las claves de las demás áreas
   que nadie usa sí se eliminan).
2. Úsalo en el componente: `t("common.actions.cancel")`. TypeScript avisa si la clave no existe.
3. En los tests, busca el texto con la misma clave: `screen.getByRole("button", { name: t("common.actions.cancel") })`.

## Claves

- Formato `área.componente.elemento[.estado]`, en lowerCamelCase: `canvas.zoom.fit`, `nodes.group.status.incomplete`.
- Los tipos de paso están en `nodeTypes.types.<tipo>.{label,short,description}`.

## Variables y plurales

- Variables con llaves: `"No existe la columna «{column}»"` → `t("errors.column.title", { column: "edad" })`.
  Los números se formatean en es-MX automáticamente.
- Plurales como objeto `{ one, other }`: `{ one: "{count} fila", other: "{count} filas" }` →
  `tp("common.counts.rows", 3)` → "3 filas". Un objeto con exactamente las claves `one` y `other` siempre
  se trata como plural.
- Nunca armes frases pegando pedazos (`"Se cargaron " + n + " tablas"`): usa una sola clave con variables.
- Fechas y números: `formatNumber`, `formatInteger`, `formatCompact`, `formatPercent`, `formatDateTime`,
  `formatRelativeTime` de `src/i18n/format.ts`.
- Nombres guardados en inglés por versiones anteriores ("Untitled Canvas", "Page 2", "Frame 1", "(copy)"):
  muéstralos con `displayCanvasTitle`, `displayPageName`, `displayFrameName` de `src/i18n/display.ts`.
  Nunca cambies el dato guardado.

## Lo que NUNCA se traduce

Solo se traduce la etiqueta visible; los valores que el código compara o guarda se quedan igual:

- ids de tipos de paso (`from`, `sql`, `group`, `join`, `chart`, `table`, `distinct`, `javascript`, `controls`);
- tipos de unión `INNER | LEFT | RIGHT | FULL` y agregaciones `COUNT | SUM | AVG | MIN | MAX`;
- ids de gráficas, de secciones y de pestañas; visibilidad `PRIVATE | PUBLIC`;
- claves de almacenamiento (`vistrace-*`, `vt-ui:*`), ids de elementos que usan los tests. Las preferencias
  del dispositivo (panel lateral contraído, bienvenida descartada…) usan claves que empiezan con `vt-ui:`
  (por ejemplo `vt-ui:sidebar-collapsed`, `vt-ui:welcome-dismissed:v1`), porque las que empiezan con
  `vistrace-` (o `vizcanvas-`) se borran al cerrar sesión o cuando la sesión caduca;
- los mensajes de error en inglés que lanza el motor (`src/engine`, `src/stores`): se traducen al mostrarse
  con `humanizeError` (`src/lib/errorMessages.ts`), no en su origen;
- nombres de producto: vistrace, Ibero Data, DuckDB, SQL, JavaScript.

## Glosario

análisis (el documento), lienzo (la superficie), página, paso (no "nodo"), Fuente de datos, Agrupar y
resumir, Filtro interactivo, Ver tabla, Crear gráfica (nunca "gráfico"), Unir tablas, Consulta SQL,
JavaScript (avanzado), Quitar duplicados, Subir archivo, versión guardada, marco, Compartir, Ejecutar, Ayuda.
Tono: directo, en segunda persona ("Sube un archivo…"), sin tecnicismos y sin signos de exclamación.
