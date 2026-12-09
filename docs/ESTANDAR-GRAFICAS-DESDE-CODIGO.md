# Estándar para el código de «Crear gráfica desde código»

Todo código de gráfica tiene dos partes: arriba, un **encabezado** de comentarios que dice qué datos espera;
abajo, el **cuerpo** que dibuja. El encabezado no cambia el dibujo: sirve para que otra persona, o el asistente,
pueda usar la gráfica con otros datos, y para que el paso te avise si las columnas no coinciden.

Este estándar amplía el del 7 de diciembre de 2026 para el código de la pestaña «Código» de «Crear gráfica»; no lo
reemplaza.

## 1. Encabezado

Va al inicio, antes de cualquier línea de código. Una clave por renglón, cada renglón empieza con `//`:

```text
// Forma: <nombre de la gráfica>
// Pregunta: <la pregunta que responde, en una frase>
// Filas: <columna> (<tipo>), <columna> (<tipo>: <unidad o significado>), …; una fila por <unidad>
// Tablas: <de qué tabla o tablas salen las filas; si son dos, cómo se unen>
// SQL: <la consulta que prepara las filas>
// Ajustar: <qué hay que cambiar si cambian los datos>
// No: <cuándo no usar esta gráfica>
```

- **Solo `Filas` es obligatoria.** Escribe cada columna que lee el código, con el nombre exacto que tiene en el
  paso anterior, y su tipo: `texto`, `número`, `fecha`, `sí/no` o `GeoJSON como texto` (el nombre del tipo en la
  tabla, como `VARCHAR`, `DOUBLE` o `DATE`, también vale). Separa las columnas con comas. Después de un punto y
  coma di qué es cada fila: «una fila por entidad».
- Si el nombre de una columna tiene espacios o signos, escríbelo entre comillas: `"mes de venta" (fecha)`.
- En `Tablas` di de qué tabla o tablas salen las filas y, si son dos, cómo se unen. Se recomienda siempre que las
  filas salgan de más de una tabla. Si las filas necesitan dos consultas, una antes de «Unir tablas» y otra después,
  cuenta en `Tablas` todo el camino y escribe ahí completa la consulta que no va en `SQL`.
- `Forma` y `SQL` se recomiendan. En `SQL` copia la consulta del paso «Consulta SQL» que prepara las filas (ese paso
  puede ir antes de un «Unir tablas»). Si hay dos consultas, una antes de «Unir tablas» y otra después, en `SQL` va la
  que filtra y agrupa los datos; la otra va completa en `Tablas`.
- `Pregunta`, `Ajustar` y `No` son opcionales en una gráfica propia y obligatorias en una receta de la casa.
- Otros comentarios pueden ir en el encabezado o en el cuerpo; solo cuentan los renglones que empiezan con una
  de las siete claves.

## 2. Los datos

- Los datos llegan en `datos`, una fila por objeto. Nunca pegues filas ni coordenadas en el código.
- Este paso recibe **un solo paso anterior** y como máximo **250 filas** (el paso te avisa cuando recibe menos de las
  que hay). Un paso JavaScript entrega todas las filas que produce, pero él también recibe como máximo 250 filas de
  su paso anterior: no sirve para pasar más de 250 filas de una tabla. Una «Consulta SQL» también recibe un solo
  paso anterior: si los datos vienen de dos tablas (por ejemplo, la geometría y los valores), únelas con un paso
  «Unir tablas»; la tabla izquierda es la que llega a su entrada de arriba (la entrada 1). Agrupa, filtra y ordena en
  SQL.
- Solo para gráficas que necesitan muchas marcas, y no como forma normal: si son más de 250, agrupa en la consulta
  una celda de texto por grupo (por ejemplo, una fila por estado con sus municipios como texto JSON) y léela en el
  código con `JSON.parse`.
- Después de «Unir tablas» llegan todas las columnas de la tabla izquierda con su nombre y las de la derecha sin su
  columna de unión; una columna de la derecha que se llama igual que una de la izquierda llega como
  `<nombre>_right` (por ejemplo, `entidad_right`). Si unes dos veces la misma tabla a una que no comparte nombres de
  columna con ella (por ejemplo, `migracion` con `estados`, una vez por el origen y otra por el destino), la de la
  primera unión queda sin sufijo y la de la segunda llega con `_right`. Si la izquierda ya trae `<nombre>` y `<nombre>_right`
  y la derecha trae otra `<nombre>`, el nombre `<nombre>_right` se repite: quita antes esa columna de la derecha con una
  «Consulta SQL».
- Una «Consulta SQL» también puede nombrar, además de `input`, otras tablas de tu cuenta, con el nombre que muestra
  el panel «Datos», que puede llevar un sufijo, como `estados_1`. Es la forma práctica cuando necesitas la misma tabla
  dos veces (por ejemplo, el origen y el destino); una receta escrita así depende de ese nombre de tabla. Para juntar
  dos tablas, la forma de la casa sigue siendo «Unir tablas».
- En el catálogo de datos la clave de entidad es `cve_ent` (número del 1 al 32; 0 es «Nacional») y el nombre es
  `entidad`. Une siempre por `cve_ent`, nunca por el nombre.
- Una columna `geometry` llega como texto con GeoJSON: conviértela con `JSON.parse`.

## 3. Cuerpo

- **Con Plot:** una sola expresión `Plot.plot({ … })`, o hasta dos líneas `const` de preparación y al final el
  `Plot.plot`. Si la preparación es más larga, termina con `return Plot.plot({ … })`.
- **Con d3:** arma un `div` con `titulo(…)`, `subtitulo(…)`, el `svg` y `pie(…)`, y termina con `return` del `div`.
- Orden de las claves de `Plot.plot`: textos (`title`, `subtitle`, `caption`); tamaño (`width` y `height` tal
  cual, después los márgenes como números); `style`; `projection` si es un mapa; ejes y color (`fx`, `fy`, `x`,
  `y`, `color`); `marks` (la marca principal, luego las etiquetas, la línea base al final).
- Con una barra o un renglón por fila, `height` tal cual deja unos 9 px por barra con 32 filas y los textos se
  enciman: escribe `height: Math.max(height, 18 * datos.length + 40)` (18 px por fila). Si la gráfica queda más alta
  que el paso, se reduce entera, sin que los textos se encimen, pero no a menos del 40 % de su tamaño: si es más de
  dos veces y media más alta que el paso, el resto se ve desplazándose dentro del paso. Agranda el paso para verla a
  su tamaño.
- Columnas por nombre y entre comillas (`x: "pct"`); valores a la vista: márgenes, giros y dominios como números.
- Textos con `titulo()`, `subtitulo()` y `pie()`: el título dice qué se mide; el subtítulo, población, periodo y
  unidad; el pie, la fuente y qué representa cada marca. Este paso no dibuja ningún título por su cuenta.
- Colores de la paleta `T` (`T.rojo`, `T.tinta`, `T.relleno`, `T.categorica`, `T.gris.trazo`…); nunca cambies `T`.
  `T.serie` no existe en este paso: escribe `T.serie ?? T.rojo`.
- Cifras con `formatear()`, `punto()` o `poblacion()`; tamaños de letra con `TIPO`; letra con `FUENTE`; estilo
  general con `ESTILO`.
- No declares variables con los nombres que da el paso (`datos`, `data`, `width`, `height`, `ancho`, `alto`,
  `columnas`, `T`, `titulo`…): las tapas. `const datos = datos.filter(…)` falla al ejecutarse («Cannot access
  'datos' before initialization») y `const width = 600` cambia el ancho sin avisar.
- Aquí no existen `import`, `require`, `html`, `md`, `Inputs` ni `FileAttachment`, y no hay red: `fetch` no puede
  conectarse. No uses `innerHTML` con datos.

## 4. Ejemplos

**Barras con Plot sobre una tabla.** Pasos: «Fuente de datos» `indicador` → «Consulta SQL» → este paso.

```js
// Forma: Barras horizontales
// Pregunta: ¿En qué entidades de la región Sur-Sureste es más alto el porcentaje?
// Filas: entidad (texto), pct (número: porcentaje); una fila por entidad, de mayor a menor
// Tablas: indicador
// SQL: SELECT entidad, pct FROM input WHERE anio = 2020 AND sexo = 'Total' AND region = 'Sur-Sureste' AND pct IS NOT NULL ORDER BY pct DESC
Plot.plot({
  title: titulo("Porcentaje por entidad de la región Sur-Sureste"),
  subtitle: subtitulo("Región Sur-Sureste · total de la población · 2020"),
  caption: pie("Datos de muestra (sintéticos) · cada barra es el porcentaje de la entidad."),
  width,
  height: Math.max(height, 18 * datos.length + 40),
  marginLeft: 150,
  marginRight: 48,
  style: ESTILO,
  x: { axis: null, domain: [0, 100] },
  y: { domain: datos.map((d) => d.entidad), label: null },
  marks: [
    Plot.barX(datos, { x: "pct", y: "entidad", fill: T.serie ?? T.rojo }),
    Plot.text(datos, { x: "pct", y: "entidad", text: (d) => formatear(d.pct), dx: 4, textAnchor: "start", fontSize: TIPO.valor, fill: T.tinta }),
    Plot.ruleX([0], { stroke: T.gris.trazo })
  ]
})
```

**Coropleta: la geometría y los datos unidos con «Unir tablas».** Pasos: «Fuente de datos» `indicador` → «Consulta
SQL» con la consulta de `// SQL:`; después, «Fuente de datos» `estados` y esa consulta → «Unir tablas» (`estados` a la
entrada de arriba: es la tabla izquierda) por `cve_ent` en las dos, con «Todas las filas de la izquierda» → este paso.

```js
// Forma: Coropleta
// Pregunta: ¿Dónde es más alto el porcentaje y dónde más bajo?
// Filas: cve_ent (número), entidad (texto), pct (número: porcentaje, vacío sin dato), geometry (GeoJSON como texto); una fila por entidad
// Tablas: estados + indicador, unidas por cve_ent con «Unir tablas» (todas las filas de estados)
// SQL: SELECT cve_ent, pct FROM input WHERE anio = 2020 AND sexo = 'Total'
// Ajustar: el dominio de color (0 a 100) si el valor no es un porcentaje.
// No: conteos de personas; para eso usa burbujas.
const zonas = { type: "FeatureCollection", features: datos.map(({ geometry, ...d }) => ({ type: "Feature", properties: d, geometry: JSON.parse(geometry) })) };
Plot.plot({
  title: titulo("Porcentaje por entidad"),
  subtitle: subtitulo("Total de la población · 2020 · escala fija de 0 a 100"),
  caption: pie("Datos de muestra (sintéticos) · cada entidad se pinta con su porcentaje; en gris, sin dato."),
  width,
  height,
  style: ESTILO,
  projection: { type: "conic-conformal", parallels: [17.5, 29.5], rotate: [102, 0], domain: zonas },
  color: { type: "linear", domain: [0, 100], range: T.relleno, unknown: T.gris.fondo, legend: true, label: "%" },
  marks: [
    Plot.geo(zonas, { fill: (f) => f.properties.pct, stroke: T.gris.trazo, strokeWidth: 0.5 }),
    Plot.tip(zonas.features, Plot.pointer(Plot.centroid({ ...GLOBO, title: (f) => `${f.properties.entidad}\n${formatear(f.properties.pct)}` })))
  ]
})
```

**Figura con d3.** Pasos: «Fuente de datos» `indicador` → «Consulta SQL» → este paso.

```js
// Forma: Paletas con d3
// Pregunta: ¿Qué diez entidades tienen el porcentaje más alto?
// Filas: entidad (texto), pct (número: porcentaje); una fila por entidad, de mayor a menor
// Tablas: indicador
// SQL: SELECT entidad, pct FROM input WHERE anio = 2020 AND sexo = 'Total' AND cve_ent > 0 AND pct IS NOT NULL ORDER BY pct DESC LIMIT 10
const FILA = 28;
const x = d3.scaleLinear([0, 100], [150, width - 60]);
const svg = d3.create("svg").attr("width", width).attr("height", FILA * datos.length + 8).attr("font-family", FUENTE);
const fila = svg.selectAll("g").data(datos).join("g").attr("transform", (d, i) => `translate(0, ${4 + i * FILA})`);
fila.append("text").attr("x", 142).attr("y", FILA / 2).attr("dy", "0.35em").attr("text-anchor", "end").attr("font-size", TIPO.etiqueta).attr("fill", T.tinta).text((d) => d.entidad);
fila.append("line").attr("x1", x(0)).attr("x2", (d) => x(d.pct)).attr("y1", FILA / 2).attr("y2", FILA / 2).attr("stroke", T.gris.trazo);
fila.append("circle").attr("cx", (d) => x(d.pct)).attr("cy", FILA / 2).attr("r", 5).attr("fill", T.serie ?? T.rojo);
fila.append("text").attr("x", (d) => x(d.pct) + 10).attr("y", FILA / 2).attr("dy", "0.35em").attr("font-size", TIPO.valor).attr("fill", T.tinta).text((d) => formatear(d.pct));
const figura = document.createElement("div");
figura.append(titulo("Las diez entidades con el porcentaje más alto"), subtitulo("Total de la población · 2020"), svg.node(), pie("Datos de muestra (sintéticos) · cada punto es el porcentaje de la entidad."));
return figura;
```
