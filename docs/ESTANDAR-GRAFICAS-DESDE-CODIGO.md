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
- El paso compara `Filas` con las columnas del paso anterior y te deja notas bajo el código cuando una columna de
  `Filas` no llega, cuando un tipo no coincide y cuando el código lee una columna que llega pero no está en `Filas`.
  No avisa cuando el código lee una columna que no existe ni cuando una columna de `Filas` no se lee (el código puede
  leer columnas por un patrón o por las claves de un objeto), y no revisa las lecturas de un código de más de 60,000
  caracteres.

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
- Los datos de muestra están en la carpeta `datos` del proyecto: se suben a mano en el panel «Datos» y cada tabla
  toma el nombre de su archivo (`estados.geojson` crea `estados`, o `estados_1` si ese nombre ya existe;
  `paises.geojson`, `paises`; el nombre real es el que muestra el panel). En esas tablas la clave de entidad es
  `cve_ent` (número del 1 al 32; 0 es «Nacional») y el nombre es `entidad`. Une siempre por `cve_ent`, nunca por el
  nombre.
- Las tablas de la carpeta `datos` del proyecto son de muestra (sintéticas), salvo la geometría de `estados` y
  `paises` y las dos tablas de concepto (`diagrama_pobreza` y `fuentes_rasgos`), que no son datos. Con las de
  muestra, el pie dice «Datos de muestra (sintéticos)» y ningún texto escrito en el código presenta las cifras como
  resultados de una encuesta, un censo o un estudio real. Los valores que llegan en las filas (como `fuente` en
  `cortes_fuentes`) y el año que la tabla trae en una columna (el censo 2020 de `viviendas_servicios`) se muestran
  tal cual, con ese pie.
- Una columna `geometry` llega como texto con GeoJSON: conviértela con `JSON.parse`.

## 3. Cuerpo

- **Con Plot:** una sola expresión `Plot.plot({ … })`, o hasta dos líneas `const` de preparación y al final el
  `Plot.plot`. Sin la guarda de cero filas vale solo si dibuja con cero filas, como el código inicial del paso; si
  no, empieza con la guarda y termina con `return Plot.plot({ … })`, igual que si la preparación es más larga.
- **Con d3:** arma un `div` con `titulo(…)`, `subtitulo(…)`, el `svg` y `pie(…)`, y termina con `return` del `div`.
- El código tiene que funcionar con **cero filas**: el paso lo corre así cuando un filtro no deja ninguna. Empieza el
  cuerpo con
  `` if (!datos.length) return bloque("p", `font:${TIPO.valor}px ${FUENTE};color:${T.tintaSuave}`, "Sin filas para dibujar.") ``
  y pon un respaldo a toda medida que salga de `d3.max` o `Math.max` sobre las filas: `d3.max(datos, (d) => d.pct) ?? 100`.
- Orden de las claves de `Plot.plot`: textos (`title`, `subtitle`, `caption`); tamaño (`width` y el alto,
  después los márgenes como números); `style`; `projection` si es un mapa; ejes y color (`fx`, `fy`, `x`,
  `y`, `color`); `marks` (la marca principal, luego las etiquetas, la línea base al final).
- `height` es el alto de todo el paso: incluye título, subtítulo, leyenda y pie. En `Plot.plot` con textos,
  descuéntalos: `height: height - 80` con un pie de un renglón, `height - 100` con un pie de dos renglones,
  `height - 140` si además hay leyenda de color. Con d3, el `svg` mide `height` menos lo que ocupan los textos (de
  130 a 190 px). Una gráfica más alta que el paso se reduce y deja vacío el lado derecho.
- Con una barra o un renglón por fila, el alto del paso deja unos 9 px por barra con 32 filas y los textos se
  enciman: escribe `height: Math.max(height - 80, 18 * datos.length + 40)` (18 px por fila). Si la gráfica queda más alta
  que el paso, se reduce entera, sin que los textos se encimen, pero no a menos del 40 % de su tamaño: si es más de
  dos veces y media más alta que el paso, el resto se ve desplazándose dentro del paso. Agranda el paso para verla a
  su tamaño.
- Columnas por nombre y entre comillas (`x: "pct"`); valores a la vista: márgenes, giros y dominios como números.
- Textos con `titulo()`, `subtitulo()` y `pie()`: el título dice qué se mide; el subtítulo, población, periodo y
  unidad; el pie, la fuente y qué representa cada marca. Este paso no dibuja ningún título por su cuenta.
- La leyenda, el pie y la `Pregunta` dicen solo lo que el dibujo muestra con estas filas. Una clave de la leyenda
  sin ninguna marca visible, o una promesa del pie («con su cifra», «agrupados por tema») que no se cumple en todas
  las marcas, se quita o se cambia.
- Lo que sale de los datos se calcula de las filas: los años («`${primero} a ${ultimo}`»), cuántos hay, el lugar
  destacado, los que faltan. Escribe a mano solo lo que fija la consulta (el año o el grupo del `WHERE`) y nómbralo
  en `Ajustar`.
- Colores de la paleta `T` (`T.rojo`, `T.tinta`, `T.relleno`, `T.categorica`, `T.gris.trazo`…); nunca cambies `T`.
  `T.serie` no existe en este paso: escribe `T.serie ?? T.rojo`.
  Cada grupo con nombre lleva su color: `gruposDeColor` junta en «Otras» del cuarto grupo en adelante (`MAX_COLOR`
  es 3), así que con cuatro o más destaca uno con `T.rojo` y deja los demás en `T.gris.trazo`. Mujeres y hombres van
  con `T.parSexo`. Dos grupos distintos nunca con el mismo tono: `T.cambio.desfavorable` es el mismo rojo que
  `T.rojo`.
- Cifras con `formatear()`, `punto()` o `poblacion()`; tamaños de letra con `TIPO`; letra con `FUENTE`; estilo
  general con `ESTILO`.
- No declares con los nombres que da el paso (`datos`, `data`, `width`, `height`, `ancho`, `alto`, `columnas`,
  `totalFilas`, `T`, `TEMAS`, `ESTILO`, `TIPO`, `punto`, `formatear`, `bloque`, `titulo`, `subtitulo`, `pie`…), ni
  arriba, ni dentro de una función, ni como parámetro: las tapas. `const datos = datos.filter(…)` falla al
  ejecutarse («Cannot access 'datos' before initialization») y `const ancho = rA + rB` cambia el ancho sin dar error
  (el paso solo lo señala con una nota).
  `alto`, `ancho` y `columnas` son nombres naturales para una celda o una rejilla: usa `altoCelda` o `nCol`.
- Aquí no existen `import`, `require`, `html`, `md`, `Inputs` ni `FileAttachment`, y no hay red: `fetch` no puede
  conectarse. No uses `innerHTML` con datos.
- Un comentario `//` llega hasta el final del renglón: escríbelo en su propio renglón o al final de uno que ya
  terminó. En `height: Math.max(60, …), // sin filas style: ESTILO,` la clave `style` quedó dentro del comentario y
  la gráfica sale con la letra de Plot, sin dar error (el paso solo lo señala con una nota).

## 4. Ejemplos

**Barras con Plot sobre una tabla.** Pasos: «Fuente de datos» `indicador` (la tabla que se crea al subir
`indicador.csv` de la carpeta `datos`) → «Consulta SQL» → este paso.

```js
// Forma: Barras horizontales
// Pregunta: ¿En qué entidades de la región Sur-Sureste es más alto el porcentaje?
// Filas: entidad (texto), pct (número: porcentaje); una fila por entidad, de mayor a menor
// Tablas: indicador
// SQL: SELECT entidad, pct FROM input WHERE anio = 2020 AND sexo = 'Total' AND region = 'Sur-Sureste' AND pct IS NOT NULL ORDER BY pct DESC
// Ajustar: el año (2020) y la región (Sur-Sureste) del WHERE, que el título y el subtítulo repiten.
if (!datos.length) return bloque("p", `font:${TIPO.valor}px ${FUENTE};color:${T.tintaSuave}`, "Sin filas para dibujar.");
return Plot.plot({
  title: titulo("Porcentaje por entidad de la región Sur-Sureste"),
  subtitle: subtitulo("Región Sur-Sureste · total de la población · 2020"),
  caption: pie("Datos de muestra (sintéticos) · cada barra es el porcentaje de la entidad."),
  width,
  height: Math.max(height - 80, 18 * datos.length + 40),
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
// Ajustar: el dominio de color (0 a 100) si el valor no es un porcentaje; el año (2020) del WHERE, que el subtítulo repite.
// No: conteos de personas; para eso usa burbujas.
if (!datos.length) return bloque("p", `font:${TIPO.valor}px ${FUENTE};color:${T.tintaSuave}`, "Sin filas para dibujar.");
const zonas = { type: "FeatureCollection", features: datos.map(({ geometry, ...d }) => ({ type: "Feature", properties: d, geometry: JSON.parse(geometry) })) };
return Plot.plot({
  title: titulo("Porcentaje por entidad"),
  subtitle: subtitulo("Total de la población · 2020 · escala fija de 0 a 100"),
  caption: pie(`Datos de muestra (sintéticos) · cada entidad se pinta con su porcentaje${datos.some((d) => d.pct == null) ? "; en gris, sin dato" : ""}.`),
  width,
  height: height - 140,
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
// Ajustar: el año (2020) del WHERE, que el subtítulo repite, y el LIMIT 10, que la pregunta repite («diez»); el título cuenta las filas.
if (!datos.length) return bloque("p", `font:${TIPO.valor}px ${FUENTE};color:${T.tintaSuave}`, "Sin filas para dibujar.");
const FILA = Math.max(18, Math.min(28, (height - 130 - 8) / datos.length));
const x = d3.scaleLinear([0, 100], [150, width - 60]);
const svg = d3.create("svg").attr("width", width).attr("height", FILA * datos.length + 8).attr("font-family", FUENTE);
const fila = svg.selectAll("g").data(datos).join("g").attr("transform", (d, i) => `translate(0, ${4 + i * FILA})`);
fila.append("text").attr("x", 142).attr("y", FILA / 2).attr("dy", "0.35em").attr("text-anchor", "end").attr("font-size", TIPO.etiqueta).attr("fill", T.tinta).text((d) => d.entidad);
fila.append("line").attr("x1", x(0)).attr("x2", (d) => x(d.pct)).attr("y1", FILA / 2).attr("y2", FILA / 2).attr("stroke", T.gris.trazo);
fila.append("circle").attr("cx", (d) => x(d.pct)).attr("cy", FILA / 2).attr("r", 5).attr("fill", T.serie ?? T.rojo);
fila.append("text").attr("x", (d) => x(d.pct) + 10).attr("y", FILA / 2).attr("dy", "0.35em").attr("font-size", TIPO.valor).attr("fill", T.tinta).text((d) => formatear(d.pct));
const figura = document.createElement("div");
figura.append(titulo(`Las ${datos.length} entidades con el porcentaje más alto`), subtitulo("Total de la población · 2020"), svg.node(), pie("Datos de muestra (sintéticos) · cada punto es el porcentaje de la entidad."));
return figura;
```
