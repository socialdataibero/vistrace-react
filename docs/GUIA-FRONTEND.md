# Guía del frontend de vistrace

Para quien va a seguir cambiando el aspecto de vistrace (sobre todo lo visual y las gráficas) sin romper
el inicio de sesión, el guardado de análisis ni la conexión con Ibero Data.

Cómo correr la app en tu máquina está en el [README](../README.md). Las reglas para sesiones con IA están
en [CLAUDE.md](../CLAUDE.md). El mapa de zonas que usa el script de revisión está en
[`docs/zonas.json`](zonas.json).

## 1. Antes de empezar

- Trabaja en la rama `development` o en una rama creada desde ella (`feat/...`, `fix/...`). **Nunca hagas
  commits en `main`.**
- Comprueba dónde estás y que el árbol esté limpio:

  ```bash
  git branch --show-current   # debe decir development o tu rama
  git status --short          # debe estar vacío antes de empezar
  ```

- Commits al estilo del repositorio: `tipo: descripción en inglés, imperativo y en minúsculas`, por ejemplo
  `fix: keep chart legend visible on small nodes` o `feat(charts): add colorblind-safe palette`. Si hace
  falta, agrega un cuerpo con viñetas que explique el comportamiento.
- Los PR van hacia `development`. Usa la plantilla de PR, que ya incluye las listas de zonas y accesibilidad.

## 2. Mapa de zonas

Son los permisos acordados con el dueño del producto. Se verifican con `npm run check:zones`.

### Zona segura: las gráficas

Aquí puedes trabajar con libertad.

| Ruta | Qué hay |
|---|---|
| `src/components/nodes/chart/**` | Render y estilo de las gráficas (`ChartNode.tsx`, `chartUtils.ts`, `chartTypes/*`) |
| `src/components/charts/**` | Selector de tipo de gráfica e íconos de gráficas |
| `src/lib/chartBarUtils.ts`, `chartCatalog.ts`, `chartFields.ts`, `aiChartDefaults.ts`, `geospatial.ts` | Utilidades y catálogo de gráficas |

En `ChartNode.tsx` cambia solo el render. Las líneas que leen datos de `useDagStore` se quedan como están
(si necesitas algo, derívalo de lo que ya leen). «Ejecutar» de la pestaña Código y el editor del paso «Crear
gráfica desde código» (`CodeChartStep.tsx`, con las mismas lecturas) escriben con `updateNodeConfig`.

### No tocar

El script falla si cambia, se elimina o se renombra cualquiera de estas rutas (y sus pruebas). Leerlas y usar lo que exportan está bien.

| Ruta | Por qué no |
|---|---|
| `src/app/page.tsx` | Punto de entrada: inicio de sesión, enlaces compartidos y traspaso desde Ibero Data |
| `src/lib/session.ts`, `src/lib/serverApi.ts`, `src/hooks/useSessionLifecycle.ts`, `src/stores/authStore.ts` | Sesión y token: un error deja a las personas sin acceso o con la sesión de otra |
| `src/lib/persistence.ts`, `src/db/**` | Formato y envío de lo que se guarda: un cambio puede perder o corromper análisis |
| `src/lib/userStorage.ts`, `src/lib/legacyStorage.ts` | Almacenamiento local por usuario y migración de datos antiguos |
| `src/lib/iberoHandoff.ts`, `src/lib/iberoCanvas.ts`, `src/lib/iberoPublish.ts`, `src/stores/iberoStore.ts` | Conexión con Ibero Data (traspaso, vínculo con el dataset, publicación) |
| `src/engine/**` | Motor que ejecuta los pasos (DAG, SQL, JavaScript): un cambio altera resultados |
| `src/stores/**` | Estado global: es la base de la persistencia y de la sesión |
| `src/app/globals.css` | CSS heredado con las reglas de nodos, puertos y lienzo. **No se edita**: el CSS nuevo va en `src/styles/` |
| `src/lib/columnSemantics.ts`, `src/lib/createStore.ts`, `src/lib/canvasLayout.ts`, `src/types/canvas.ts`, `src/types/data.ts`, `src/types/nodes.ts` | Lo importan los almacenes o el motor: cambiarlo altera su comportamiento |
| Todo el repositorio `vistrace-server` | El backend (NestJS, DuckDB, MongoDB) tiene otro dueño y otro proceso |

Si un cambio parece necesitar una de estas rutas, **detente** y busca una solución en la capa de interfaz.
Si no la hay, pídele la decisión al dueño del producto.

#### Cambios autorizados en zonas protegidas

Una autorización vale solo para los archivos y el propósito que nombra, y el cambio va en un commit propio
para poder revertirlo solo. `npm run check:zones` seguirá marcando esos archivos hasta que el commit esté en
la rama base: es lo esperado.

| Fecha | Archivos | Qué cambió y por qué | Commit |
|---|---|---|---|
| 2026-11-19 | `src/stores/dagStore.ts`, `src/engine/executors/controls.ts` (y sus pruebas nuevas) | El almacén ya no apaga un paso de filtros cuando ningún filtro tiene valor: el paso deja pasar todas las filas. La regla de qué control es utilizable pasó al ejecutor, que además acepta varios valores (`IN`) y búsqueda sin distinguir mayúsculas (`ILIKE`, solo si el control lo pide). Sin esto, «Todas» dejaba vacíos los pasos siguientes | `36f5343` |
| 2026-11-19 | Repositorio `vistrace-server`: solo `src/modules/ai/**` (código, pruebas y `README.md` del módulo) | El asistente de IA ya no depende de un solo proveedor: el backend elige por configuración (`AI_MODEL` en su `.env`) entre Anthropic, OpenAI o cualquier servidor compatible con OpenAI, sin paquetes nuevos. Sin variables nuevas, la petición a Anthropic es idéntica a la anterior (lo fijan pruebas escritas contra el código previo). No se tocaron el controlador, la guarda JWT, el límite de peticiones, DuckDB ni la validación de SQL, y el frontend no cambia. Probado con respuestas simuladas, todavía no con una llave real. Variables y límites: `src/modules/ai/README.md` del backend | `e72e19f` (en `vistrace-server`) |
| 2026-11-22 | Repositorio `vistrace-server`: solo `src/modules/ai/**` | Las cuentas de administración pueden configurar desde la app el proveedor, la clave y el modelo del asistente. La configuración se guarda en la base de datos con la clave cifrada y hay rutas para leerla, guardarla, borrarla y probarla; sin configuración guardada, las variables de entorno funcionan exactamente como antes. Las direcciones escritas a mano se validan, nunca se redirigen y las locales se rechazan salvo que el servidor las permita (`AI_SETTINGS_ALLOW_PRIVATE_HOSTS`). Autorizado por el dueño con «Sí, constrúyela». Detalle: sección «Configuración desde la aplicación» de `src/modules/ai/README.md` del backend | `e6ce5fd` (en `vistrace-server`) |
| 2026-11-22 | Repositorio `vistrace-server`: solo `src/modules/ai/**` | Una configuración del asistente por cuenta en lugar de una para toda la instalación: cada cuenta guarda su propio proveedor, modelo y clave cifrada, solo las peticiones de esa cuenta la usan y el consumo se cobra en su cuenta del proveedor. Ya no interviene ningún rol de administración: las rutas sirven a cualquier cuenta con sesión, y las cuentas de visitante no pueden guardar, probar ni quitar una configuración (403 con `code: "visitor_account"`). Una cuenta sin configuración propia usa el modelo del `.env` del servidor solo si el servidor tiene `AI_USE_SERVER_KEY=true`. Autorizado por el dueño con «la idea es que cada usuario ponga su clave y a él se le cobran». Detalle: sección «Configuración desde la aplicación» de `src/modules/ai/README.md` del backend | `c068b21` (en `vistrace-server`) |

> **Cuidado al editar `src/stores/**` o `src/engine/**` con la app abierta.** Mientras corre `npm run dev`,
> cualquier cambio que haga reevaluar `dagStore.ts` (el propio archivo, el motor o algo que importen) recrea
> el almacén vacío en cada pestaña abierta, sin recargar la página, y el autoguardado escribe ese análisis
> sin pasos en el servidor. No hay historial que lo recupere. Antes de tocar esos archivos, cierra las
> pestañas de la app o detén el servidor de desarrollo. Si ya pasó y la pestaña sigue abierta, Ctrl/⌘+Z
> puede devolver los pasos.

**Regla de dependencias:** los almacenes, el motor y la capa de datos no pueden importar el catálogo de
textos ni componentes; los textos se resuelven en la capa de interfaz. Si un módulo de `src/stores`,
`src/engine` o `src/db` llegara a importar (aunque sea a través de otro archivo) `src/i18n/**`,
`src/components/**`, `src/styles/**`, `src/hooks/**`, `src/lib/errorMessages.ts`, `src/lib/columnLabels.ts`,
`src/lib/utils.ts` o `src/lib/nodeConfig.ts`, editar una etiqueta con la aplicación abierta recrearía los
almacenes vacíos (Fast Refresh) y el autoguardado podría sobrescribir el análisis. Por eso las etiquetas en
español de `columnSemantics.ts` viven en `src/lib/columnLabels.ts`. La prueba
`src/test/restrictedImportGraph.test.ts` recorre el grafo de importaciones de esas carpetas, falla si
encuentra uno de esos archivos e imprime la cadena que lo trae. Los archivos que no son restringidos pero
están en ese grafo (la fila anterior de la tabla) quedan protegidos por la misma razón; si cambia el grafo,
actualiza esa fila, `docs/zonas.json` y `CLAUDE.md`.

### Zona gris: con cuidado

Todo lo demás del frontend. Puedes cambiarlo respetando tokens, catálogo y primitivas, y corriendo las
validaciones. Tres casos especiales:

- **`src/components/canvas/CanvasApp.tsx`.** Puedes cambiar el JSX, los callbacks de interfaz y agregar
  hooks o efectos nuevos. Los bloques de persistencia deben quedar **idénticos byte por byte**:
  `buildCurrentPersistedState`, `buildRemoteSaveState`, `persistCanvasStateNow`, el efecto de autoguardado
  (el del `setTimeout` de 1.5 s con `saveRemoteCanvasState`), `buildHistoryState`, `applyPersistedState`,
  `applyGuestState`, el efecto de hidratación (el que llama a `fetchRemoteCanvasState`), el de restauración
  de datos de ejemplo y el de `executeAll`. El script los localiza por sus marcas de código
  (ver `bloquesIntactos` en `docs/zonas.json`).
- **`src/components/auth/**`** (`LoginPage`, `RegisterPage`, `UserMenu`): solo diseño menor. Se vale cambiar
  clases de color, atributos `aria-*`, envolver en landmarks y mostrar un texto del catálogo o de
  `@/lib/authMessages` (por ejemplo `{displayAuthError(error)}` y su importación). Nunca se tocan
  manejadores, llamadas `fetch`, manejo de token o sesión, validaciones ni el flujo de control. El script
  **falla** si una línea cambiada parece lógica (`fetch`, token, `useState`, `await`, `setError`…, con la
  excepción de las importaciones de `@/hooks/useDocumentTitle`, `@/i18n`, `@/components/ui/*` y
  `@/lib/authMessages`) y también si se elimina o renombra uno de esos archivos.
- **`package.json` / `package-lock.json` / `.github/workflows/**`**: el script avisa. Solo se editan los
  scripts, y las dependencias nuevas requieren acuerdo del dueño.
- **`docs/zonas.json` y `scripts/check-zones.mjs`**: son la propia guarda; el script avisa si cambian. El mapa
  se lee de la rama base (no de tu copia), así que editarlo en tu rama no quita ninguna protección.
  Cada bloque de persistencia de `CanvasApp.tsx` debe aparecer exactamente una vez; pegar el original en un
  comentario no cuenta.

## 3. Cómo está organizado el frontend

```text
src/
  app/            rutas de Next.js (page.tsx y globals.css están protegidos); layout.tsx monta estilos e íconos
  styles/         tokens.css, a11y.css, canvas-chrome.css e index.css (la entrada)
  i18n/           catálogo de textos en español, por área, y utilidades de formato
  components/
    ui/           primitivas: Tooltip, IconButton, ModalShell, Dialog, ContextMenu, VisuallyHidden, IconDefaults
    canvas/       el marco de la app y el lienzo: CanvasApp, CanvasSidebar, Toolbar, ZoomControls, InfiniteCanvas…
    panels/       paneles: PagesPanel, DataPanel, StylePanel, AIPanel, IberoPublishDialog, TitleCard
    nodes/        los pasos del análisis (FromNode, SQLNode, JoinNode…) y shared/ (NodeShell, TablePreview…)
    nodes/chart/  gráficas: ChartNode, chartUtils, chartTheme, chartTypes/* (zona segura)
    charts/       selector de tipo de gráfica e íconos
    help/         centro de ayuda, botón de ayuda y sugerencia del lienzo vacío
    auth/         inicio de sesión, registro y menú de cuenta (solo diseño menor)
  hooks/          hooks de React (atajos, viewport, selección, guardado…)
  lib/            utilidades puras (iconography, nodeConfig, errorMessages, helpContent, shortcutsCatalog…)
```

### Estilos (`src/styles`)

`src/styles/index.css` es la única hoja que importa `layout.tsx`. Importa, en este orden, el `globals.css`
heredado y después los archivos nuevos; así lo nuevo gana a lo heredado sin editarlo.

| Archivo | Para qué |
|---|---|
| `tokens.css` | **Único lugar para colores**, radios, sombras, capas (z-index) y medidas. Define variables `--vt-*` y las expone como utilidades de Tailwind (`text-ink-muted`, `bg-accent-strong`, `border-border-strong`, `bg-surface`…) |
| `a11y.css` | Anillo de foco global, burbuja de los tooltips (`.vt-tooltip`), movimiento reducido y correcciones de contraste de reglas heredadas |
| `canvas-chrome.css` | Disposición del marco de la app: barra lateral, barra inferior y reglas responsivas |
| `index.css` | Entrada que ordena los anteriores |

No redefinas en `tokens.css` las variables antiguas de `globals.css` (`--accent`, `--node-*`, `--port-color`,
`--canvas-*`, `--warning`, `--edge-color`): las usan reglas protegidas.

### Textos (`src/i18n`)

Todos los textos visibles viven en `src/i18n/es/<área>.ts` (`common`, `nodeTypes`, `errors`, `ui`, `shell`,
`sidebar`, `toolbar`, `canvas`, `nodes`, `charts`, `help`, `publish`, `ai`, `auth`) y se usan con `t("área.clave")`
o `tp(...)` para plurales. Fechas y números: `src/i18n/format.ts`. Nombres guardados en inglés por versiones
anteriores: `src/i18n/display.ts`. Reglas completas y glosario: [`src/i18n/README.md`](../src/i18n/README.md).

### Primitivas (`src/components/ui`)

| Primitiva | Úsala para |
|---|---|
| `Tooltip` | Mostrar una etiqueta al pasar el cursor **y** al enfocar con teclado. Envuelve un solo hijo enfocable |
| `IconButton` | Todo botón que solo tiene un ícono: exige `label` (nombre accesible y tooltip) |
| `ModalShell` | Cualquier ventana modal: `role="dialog"`, foco atrapado, Escape y retorno del foco |
| `Dialog` | Avisos y confirmaciones (construido sobre `ModalShell`) |
| `ContextMenu` + `useMenuKeyboard` | Menús con el patrón WAI-ARIA (flechas, Inicio/Fin, Escape) |
| `VisuallyHidden` | Texto que solo lee el lector de pantalla |
| `IconDefaults` | Marca los íconos de react-icons como decorativos (`aria-hidden`) para toda la app |

Como los íconos son decorativos por defecto, **todo botón de solo ícono necesita nombre accesible**.

### Marco, pasos y gráficas

- **Marco de la app.** `CanvasApp.tsx` arma la pantalla. La barra lateral (`CanvasSidebar.tsx`) contiene el
  título (`TitleCard`), las páginas (`PagesPanel.tsx`) y los datos (`DataPanel.tsx`). La barra inferior es
  `Toolbar.tsx`; el zoom, `ZoomControls.tsx`; el lienzo, `InfiniteCanvas.tsx`. Las medidas del marco viven en
  `canvas-chrome.css` (`--vt-sidebar-w`, `--vt-zoom-w`); la barra lateral no debe pasar de 320 px.
- **Pasos.** Cada tipo de paso es un componente en `src/components/nodes/` sobre `shared/NodeShell.tsx`.
  Nombre, ícono y descripción de cada tipo salen de `src/lib/nodeConfig.ts`, `src/lib/iconography.ts` y el
  área `nodeTypes` del catálogo.
- **Cajas de introducción (`shared/NodeIntroHeader.tsx`).** Las usan «Agrupar y resumir», «Unir tablas», «Quitar
  duplicados» y «Filtro interactivo». Son una superficie neutra con borde gris y sin barra de color a la izquierda
  (no recibe `nodeType`); el color de cada paso (`nodeColors.ts`) ya no se usa ahí.
- **Conexiones (`canvas/EdgeRenderer.tsx`).** Cada conexión visible lleva encima un trazo invisible y más ancho
  (12 unidades) que recibe el puntero; el `<svg>` sigue sin recibir eventos en el resto, así que el lienzo, los pasos
  y los marcos se comportan igual. Clic izquierdo la selecciona (solo estado de la interfaz, no se guarda; se ve
  resaltada, con su flecha del mismo color) y limpia los pasos y el marco elegidos; Escape, un clic en el lienzo, un
  paso o un marco, o que la conexión desaparezca, la deseleccionan. Con una conexión elegida y el foco en el lienzo,
  Supr o Retroceso la quitan con `removeEdge` del almacén (nunca borran pasos) y el paso de destino se
  vuelve a ejecutar sin esa entrada. Clic derecho sobre una conexión la selecciona y abre un menú con «Quitar
  conexión». Por teclado (el `<svg>` es `aria-hidden` y las conexiones no reciben foco), el menú de un paso (clic
  derecho o Mayús+F10) trae «Quitar conexión desde «origen»» por cada entrada. No son interactivas en modo
  presentación, con la mano o Espacio, mientras se dibuja una conexión nueva ni mientras se arrastra o cambia de
  tamaño un paso o un marco. Tras quitar una, una región `role="status"` del lienzo lo anuncia. Ctrl/⌘ + Z la
  recupera por el historial del lienzo (`dag.edges` va en cada instantánea).
  <!-- TODO orquestador: comprobar en un navegador real el clic sobre el trazo bajo zoom, el resaltado y que Ctrl/⌘ + Z devuelve la conexión -->
  `removeEdge` no actualiza `inputIds` del paso (`addEdge` sí); es del almacén (protegido) y queda así.
- **Paso de filtros («Filtro interactivo», tipo `controls`).** El cuerpo es `ControlsNode.tsx` con dos vistas:
  «Usar filtros» (`controls/FilterBar.tsx`, la barra) y «Configurar» (`controls/FilterEditor.tsx`). Cada
  control está en `controls/widgets/`. Lo que se guarda y el SQL que resulta se deciden en
  `src/lib/filterControls/` (biblioteca pura, sin React ni catálogo; sus pruebas pasan cada valor por el
  ejecutor real). Las opciones de las listas y los límites de los rangos salen de consultas de solo lectura
  sobre el resultado del paso anterior (`controls/useColumnProfile.ts`); los cambios se aplican una vez por
  gesto y de uno en uno (`controls/useFilterExecution.ts`). Los campos extra de cada control (`label`,
  `widget`, `allLabel`, `suffix`, `onValue`, `caseInsensitive`) viajan dentro del objeto guardado; el tipo
  está en `src/lib/filterControls/types.ts`, no en `src/types`.
- **Gráficas.** `ChartNode.tsx` dibuja con Observable Plot. Cada familia está en `chartTypes/*.ts`
  (`BarCharts`, `LineAreaCharts`, `ScatterCharts`, `DistribCharts`, `SpecialCharts`) y las utilidades
  comunes en `chartUtils.ts`. `chartTheme.ts` (en la misma carpeta) reúne el color de las marcas sin serie, las tintas, los tamaños de letra y
  los rellenos de mapa. Los esquemas de color que Plot elige solo (`blues`, `greens`, `PiYG` y la paleta
  categórica de las demás gráficas) **no** están ahí: siguen como literales o en `chartTypes/*`. Su
  `categoricalDefault` se usa para el mapa de árbol y para elegir la letra legible sobre cada rectángulo. El catálogo de tipos está en `src/lib/chartCatalog.ts`.
- **«Crear gráfica» es el paso del catálogo y está como antes** (pestañas «Tipo», «Datos», «Opciones» con Título y
  Pie de la gráfica, y «Código»). Su pestaña «Código» es la tarjeta de siempre (ahora la dibuja `chart/ChartCodeCard.tsx`,
  que comparte con «Crear gráfica desde código»; el marcado no cambia), pero el código ya no corre en la
  página: una gráfica con `customEnabled` y código guardado la dibuja el sandbox (ver abajo) en el editor y en
  presentación. «Ejecutar» (o Ctrl/⌘ + Intro) guarda el código, activa el modo código y dibuja en un sandbox
  limpio; nunca convierte el código en una gráfica del catálogo. Elegir un tipo en «Tipo» apaga el modo código sin
  borrar el código; cambiar tipo, columnas o textos nunca reescribe `customCode`.
- **«Crear gráfica desde código» (`chart/CodeChartStep.tsx`).** Es un nodo `chart` cuya configuración lleva
  `variant: "code"` y `customEnabled: true` (`src/lib/nodeKinds.ts`: `CODE_CHART_CONFIG`, `isCodeChartNode`, nombre e
  ícono de la variante). No es un `NodeType` nuevo porque eso exigiría tocar el motor, los almacenes, `src/types` y
  las tablas de tamaños, todos protegidos; así el motor, la persistencia, el tamaño (760 × 420), copiar, duplicar y
  los enlaces lo tratan como cualquier gráfica. La opción de la barra inferior, del menú «Agregar paso» y del «+» de
  cada paso es `CODE_CHART_PALETTE_ITEM` en `src/lib/nodeConfig.ts` (grupo «Avanzado», después de
  «JavaScript (avanzado)»; «Explorar» tiene solo «Ver tabla» y «Crear gráfica»). Al crearlo, la configuración de la variante viaja como tercer argumento de `onAddNode` hasta
  `handleAddNode` de `CanvasApp.tsx`, que crea el nodo con `{ ...getDefaultNodeConfig(type), ...config }` en una
  sola escritura. `ChartNode.tsx` solo elige el componente: `CodeChartStep` para la variante y el del catálogo para
  lo demás (sin hooks, porque deshacer puede cambiar la variante). El paso tiene a la izquierda una columna de
  `w-64` con la misma tarjeta de la pestaña «Código» (`ChartCodeCard`: «Código de la gráfica», el enlace «Ejecutar» y
  el editor, que crece con el contenido); debajo, solo cuando aplican, el aviso de filas recortadas y el de error de
  sintaxis. No tiene botón para ocultarla, línea de ayuda ni lista de columnas. A la derecha va la gráfica. **Se actualiza al escribir:** 700 ms después de la última tecla
  (`CODE_STEP_LIVE_DELAY_MS`) guarda el borrador (`customCode`, una sola escritura, nunca `variant`) y el sandbox
  redibuja en el mismo documento; si la gráfica estaba detenida (en pausa, tiempo agotado o entorno), además pide
  un sandbox limpio. «Ejecutar» y Ctrl/⌘ + Intro guardan al momento y siempre piden un sandbox limpio; salir del
  editor o cerrar el paso guarda lo pendiente. Sin código guardado muestra un código inicial con las columnas del
  paso anterior (sin escribirlo); el borrador sigue al almacén cuando el código cambia desde fuera (deshacer,
  rehacer, el asistente). Con código guardado también dibuja sin filas, con `datos = []`, por si el código trae sus
  propios datos; sin código guardado y sin filas muestra «Conecta este paso…» en lugar de la gráfica.
  No hay claves de almacenamiento nuevas: usa las mismas `vt-ui:chart-run:<id>` y `vt-ui:chart-sandbox-quarantine`.
- **Vista compartida de una gráfica con código (`chart/CodeChartView.tsx`).** La usan la pestaña «Código» y el paso
  nuevo: la superficie del sandbox, los estados «Dibujando…», «Reiniciando…», la pausa con «Dibujar la gráfica», los
  errores (en el editor, el mensaje del motor y la línea; en presentación, solo el título) e «Intentar de nuevo».
  La gráfica anterior sigue a la vista mientras se dibuja la siguiente (`hasDrawing` del estado de
  `CodeChartSurface`). En el paso nuevo, un error de sintaxis deja el dibujo y se muestra junto al editor.
- **Gráficas con código: el sandbox.** El código nunca se ejecuta en la página de la app. Lo
  corre un documento aparte, `public/chart-sandbox/` (`index.html`, `runtime.js`, el bloque base de la casa
  `bloque-base.js` y las copias de `vendor/`), dentro de `<iframe sandbox="allow-scripts">`
  (`chart/sandbox/CodeChartSurface.tsx`). El iframe lleva **solo** `allow-scripts`: sin `allow-same-origin` el
  documento tiene un origen opaco y no puede leer el almacenamiento (donde vive la sesión), las cookies ni el DOM
  de la app; sin `allow-forms`, `allow-popups`, `allow-modals` ni `allow-top-navigation*` tampoco abre ventanas ni
  mueve la página. La CSP de `next.config.ts` (más un `<meta>` de respaldo) le bloquea las peticiones de red
  ordinarias (`fetch`, imágenes, hojas de estilo y scripts de otros sitios), pero no es una barrera completa (ver
  «Gráficas con código: lo que el sandbox no impide» en la sección 7). **Los seis scripts viajan en línea dentro de
  `index.html`** (`script-src 'unsafe-inline' 'unsafe-eval'`, sin direcciones): WebKit (Safari) no hace coincidir
  `'self'` con nada bajo un origen opaco sobre http, así que con direcciones ningún script cargaba. Sin direcciones
  tampoco puede cargarse un script de ningún sitio. `index.html` **se genera, no se edita**: ejecuta
  `node scripts/build-chart-sandbox.mjs` después de copiar una versión nueva de una biblioteca a `vendor/`, de
  reemplazar `bloque-base.js` y de cualquier cambio en `runtime.js`; `sandboxAssets.test.ts` falla si no coincide con
  sus fuentes. El generador se niega a escribir si una fuente contiene `</script`, `<script` o `<!--`.
  <!-- TODO orquestador: confirmar en Safari real que el entorno de gráficas carga -->
  La app y el sandbox
  hablan solo por `postMessage` con el protocolo de `chart/sandbox/sandboxProtocol.ts` (canal
  `vistrace-grafica`, versión 1), que valida y recorta todo lo que llega; la app **nunca** inserta marcado que
  venga del sandbox: los avisos y los errores llegan como texto y se muestran como texto de React. La figura que
  devuelve Plot se muestra completa, con el título, el subtítulo, la leyenda y el pie que traiga el código.
  **Nombres disponibles:** `datos` (= `data`, las filas del paso anterior ya preparadas por `prepareRows`: números
  y fechas según el tipo de cada columna), `width`/`ancho`, `height`/`alto`, `columnas`, `totalFilas`, `Plot`, `d3`
  (con `d3.sankey`), `topojson`, `contenedor` (= `container`, el elemento donde va la gráfica, vacío al empezar) y
  los nombres del bloque base (`T`, `ESTILO`, `titulo`, `subtitulo`, `pie`, `formatear`…); una receta del catálogo
  de gráficas se pega tal cual. **Formas aceptadas:** una expresión (`Plot.plot({ … })`; si es una función, se
  llama con `(datos, ancho, alto)`), un cuerpo de función con `return`, y la forma de celda de Observable
  (`chart = { … return svg.node(); }`, también `viewof` y `mutable`; los números de línea no se mueven). **Qué es
  la gráfica:** lo que el código devuelve (un elemento, un fragmento o una selección de d3); si no, el último
  `Plot.plot` de ese dibujo; si no, lo que el código dibujó por su cuenta en `contenedor` o agregó a `body` (lo que
  no tiene `position` absoluta o fija pasa al contenedor; los globos absolutos se quedan en `body`); si no hay
  nada, «El código no devolvió ni dibujó una gráfica». Un `svg` sin `viewBox` con `width` y `height` numéricos
  recibe `viewBox="0 0 w h"` para escalarse en vez de recortarse. **Un error de sintaxis no cambia nada:** el
  código se compila antes de tocar el documento, así que el dibujo anterior sigue vivo. El sandbox reduce la
  gráfica (con `zoom`, sin deformarla) para que quepa completa en su marco, y nunca la agranda; no la reduce a
  menos del 40 %, así que una gráfica mucho más grande que su marco se desplaza. Cada ejecución
  explícita («Ejecutar», «Intentar de nuevo», «Dibujar la gráfica») empieza en un documento nuevo del sandbox, y un
  documento cuyo dibujo no respondió nunca se reutiliza: el siguiente dibujo va a un iframe nuevo. **Cuarentena del
  sandbox:** en Chrome
  todos los iframes aislados de la página comparten un proceso, así que una gráfica cuyo código nunca termina
  congela las demás gráficas con código (no la app). La app corta esa gráfica a los 8 s y pone el sandbox en
  cuarentena: todas las gráficas con código de la página desmontan su iframe durante 11 s («Reiniciando el entorno
  de gráficas…») para que el navegador pueda terminar el proceso atascado, y luego vuelven solas y dibujan otra
  vez. La gráfica que se cortó espera «Intentar de nuevo» o «Ejecutar» (en el paso nuevo, también el siguiente
  cambio del código). También empieza la cuarentena cuando el
  saludo no llega en 8 s, cuando se abandona un dibujo que llevaba 1.5 s o más sin respuesta, o cuando el iframe
  que reemplaza a uno abandonado no saluda en 2.5 s (`chart/sandbox/sandboxQuarantine.ts`; el plazo se guarda en
  `sessionStorage`, clave `vt-ui:chart-sandbox-quarantine`, porque el proceso atascado sobrevive a una recarga).
  **Copias de terceros:** los archivos de
  `public/chart-sandbox/vendor/` se actualizan solo con `cp` desde `node_modules/*/dist/` (nunca se editan) y
  `sandboxAssets.test.ts` falla si dejan de ser idénticos a la versión instalada. **Bloque base:** se reemplaza
  el archivo completo por la versión nueva del catálogo (conservando su primera línea de comentario); no se edita
  a mano. Tras cualquiera de los dos, regenera `index.html` (ver arriba).
- **Asistente de IA.** `AIPanel.tsx` se queda montado mientras el análisis está abierto (también oculto, minimizado
  o en modo enfoque o presentación); `CanvasApp.tsx` solo decide qué se ve (`open`, `minimized`) y la barra inferior
  muestra un punto cuando hay una respuesta en camino o sin ver. La conversación vive solo en el estado de `AIPanel`:
  **nunca** se guarda en el navegador ni en el servidor, y se pierde al recargar, cerrar sesión o cambiar de
  espacio de trabajo. Guardarla es decisión del dueño del producto (hay computadoras compartidas). «Cerrar» y
  «Minimizar» la conservan; solo «Nueva conversación» la borra.
- **Modelo del asistente y «Configurar asistente».** Cada cuenta conecta su propio modelo: el proveedor, el modelo y la
  clave que guarda solo los usa esa cuenta, y el consumo se cobra en su cuenta del proveedor. Las cuentas de visitante
  no pueden conectar uno. Bajo la cabecera del panel hay una fila con el modelo en uso («modelo · proveedor»; con el
  modelo del servidor, «modelo · proveedor · del servidor»; sin modelo, «Sin modelo conectado»). Para las cuentas que
  pueden conectar su modelo (`canEdit`: todas las que tienen sesión, menos las de visitante) es un botón que abre la
  ventana; para las de visitante es solo texto, con una nota para lector de pantalla. Si la consulta de la configuración
  falla, la fila no se muestra. Los datos vienen de `useAssistantSettings` (`src/hooks/useAssistantSettings.ts`), que
  carga `GET /ai/settings` mediante `fetchAISettings` (`src/lib/aiSettings.ts`) la primera vez que el panel se abre.
  `source` dice de dónde sale el modelo: `"saved"`, el que guardó la propia cuenta; `"env"`, el del `.env` del servidor,
  que una cuenta sin configuración propia solo recibe si el servidor tiene `AI_USE_SERVER_KEY=true`; `"none"`, ninguno.
  Cuando no hay ningún modelo (`source: "none"`), la conversación muestra un aviso: a las cuentas que pueden conectar su
  modelo les ofrece el botón «Configurar asistente» y a las de visitante les explica que no pueden conectar uno propio;
  el cuadro de mensaje sigue activo.
  La ventana es `AISettingsDialog.tsx` (sobre `ModalShell`) y tiene tres secciones numeradas: «1 · Proveedor»
  (Anthropic, OpenAI, Google Gemini, Ollama, LM Studio u «Otro compatible»; el catálogo está en `AI_PROVIDER_OPTIONS`),
  «2 · Conexión» (la dirección del servidor, editable solo en Ollama, LM Studio y «Otro compatible»; la clave de API; y
  «Probar conexión», que pide la lista de modelos al proveedor) y «3 · Modelo» (se elige de la lista o se escribe el
  nombre a mano; en «Opciones avanzadas», el límite de respuesta de 256 a 21333 y el esfuerzo de razonamiento, que solo
  aplica a OpenAI). Cualquier cambio de proveedor, dirección o clave obliga a probar de nuevo antes de guardar, salvo que
  la conexión guardada no haya cambiado. «Quitar la configuración guardada» pide confirmación y borra el proveedor, el
  modelo y la clave de la cuenta; después la cuenta usa el modelo del servidor si este tiene `AI_USE_SERVER_KEY=true`, o
  se queda sin modelo. **La clave se escribe una sola vez y nunca vuelve del servidor:** de una clave guardada solo
  se muestra que existe y sus últimos caracteres (`keyHint`), con «Reemplazar» o «Usar la guardada». Nada de esto se
  guarda en el navegador ni en un almacén: la ventana mantiene su estado local y la configuración se consulta al servidor
  (`fetchAISettings`, `testAIConnection`, `saveAISettings`, `removeAISettings`). Los errores de esas rutas llegan con un
  código que `settingsErrorMessage` convierte en texto; ante cualquier 403 (por ejemplo `visitor_account`, la respuesta a
  una cuenta de visitante que intenta probar, guardar o quitar) la ventana muestra
  `ai.settings.errors.forbidden_account`. **Errores del chat:** el servidor ahora responde con un `code` (`ai_invalid_key`,
  `ai_quota`, `ai_model_not_found`…); `AIPanel.tsx` lo guarda en `AIRequestError` y lo traduce con `chatErrorMessage`
  (`src/lib/aiSettings.ts`), que agrega la pista «Revísalo en «Configurar asistente»» si la cuenta puede conectar su
  modelo o, si es de visitante, aclara que esas cuentas no pueden conectar uno propio; con un código desconocido o
  ausente se conservan los mensajes de antes. `assistantProviderName` da el nombre visible del proveedor. Los textos
  están en `ai.panel` y `ai.settings` de `src/i18n/es/ai.ts`.
- **Ayuda.** El contenido se arma en `src/lib/helpContent.ts` con textos del área `help`; el estado
  (`openHelp`, `closeHelp`) en `src/lib/helpState.ts`; los componentes en `src/components/help/`.

### Preferencias de la interfaz en este dispositivo (`vt-ui:*`)

Algunas preferencias pertenecen al dispositivo y no a la cuenta, y deben sobrevivir al cierre de sesión:
`vt-ui:welcome-dismissed:v1` (la bienvenida ya se cerró; `WELCOME_DISMISSED_KEY` en `WelcomeDialog.tsx`) y
`vt-ui:sidebar-collapsed` (la barra lateral está contraída; `SIDEBAR_STORAGE_KEY` en `CanvasSidebar.tsx`) y
`vt-ui:chart-run:<id del paso>` (una gráfica con código empezó a dibujarse y no terminó; si sigue ahí al volver a
abrir, la gráfica queda en pausa hasta que la persona pida dibujarla; `CHART_RUN_MARKER_PREFIX` en
`chart/sandbox/CodeChartSurface.tsx`).
`vt-ui:chart-sandbox-quarantine` vive en `sessionStorage` (por pestaña, no por dispositivo): el fin de la
cuarentena del sandbox de gráficas (`SANDBOX_QUARANTINE_KEY` en `chart/sandbox/sandboxQuarantine.ts`).

**La regla:** `clearUserStorage` (`src/lib/userStorage.ts`, protegido) borra de `localStorage` y de
`sessionStorage` toda clave que empiece con `vistrace-` o `vizcanvas-` al cerrar sesión o vencer la sesión.
Por eso una preferencia de interfaz que deba conservarse **no** puede llamarse `vistrace-…`: usa el prefijo
`vt-ui:`. Y al revés: todo lo que sea de la persona (análisis, versiones guardadas, tablas) sí debe empezar con
`vistrace-` para que se borre al salir.

## 4. ¿Dónde cambio…?

| Quiero cambiar… | Dónde | Después |
|---|---|---|
| Un **color** de la interfaz | `src/styles/tokens.css` (y úsalo con su utilidad: `text-ink-muted`, `bg-accent-strong`…). Nunca escribas un hex en un componente | `npx vitest run src/styles/tokens.test.ts` comprueba el contraste |
| Un **texto** o un término del glosario | El archivo del área en `src/i18n/es/` (busca el texto actual). Para un término del glosario, cámbialo en todas las claves donde aparezca y en el glosario de `src/i18n/README.md` | `npx vitest run src/i18n` |
| El **aspecto de un tipo de gráfica** | `src/components/nodes/chart/chartTypes/<Familia>.ts` (marcas, trazos, rótulos de ese tipo) | Revisa la gráfica en el navegador, con datos reales |
| El **color de una serie, las tintas, el tamaño de letra o los colores de mapa** de las gráficas | `src/components/nodes/chart/chartTheme.ts` (el color de una sola serie sale de `chartTheme.colors.base`, que `chartUtils.ts` exporta como `BASE_CHART_COLOR`). La paleta categórica y los esquemas secuenciales (`blues`, `greens`…) no están en el tema: los elige Plot o se fijan en `chartTypes/*` | Los colores de marcas deben llegar a 3:1 contra el fondo |
| Un **ícono** de la interfaz o de un tipo de paso | `src/lib/iconography.ts` (`NODE_TYPE_ICONS`, `APP_ICONS`) | Un ícono suelto es decorativo; el botón que lo contiene lleva el nombre |
| Un **ícono de tipo de gráfica** | `src/components/charts/picker/chart-icons-lucide-outline.tsx` | |
| Un **tooltip** | La propiedad `label` del `IconButton`, o envuelve el elemento en `<Tooltip label="…">`. Nunca uses `title=""` en un elemento interactivo | |
| La **disposición** de un panel o de la barra inferior | El componente en `src/components/panels/` o `src/components/canvas/`, y las medidas en `src/styles/canvas-chrome.css`. En `CanvasApp.tsx` solo el JSX, nunca los bloques de persistencia | `npm run check:zones` |
| Un **atajo de teclado** | El comportamiento, en `src/hooks/useCanvasShortcuts.ts`; la lista que se muestra a las personas, en `src/lib/shortcutsCatalog.ts` (es la única fuente: la ayuda la lee). Cambia las dos juntas | Prueba el atajo a mano, fuera de campos de texto |
| El **contenido de la ayuda** | Los textos, en el área `help` de `src/i18n/es/help.ts`; el orden y la estructura, en `src/lib/helpContent.ts` | `npx vitest run src/components/help src/lib/helpContent.test.ts src/lib/shortcutsCatalog.test.ts` |
| Un **control del paso de filtros** (o agregar uno nuevo) | El aspecto, en `src/components/nodes/controls/widgets/`; qué columnas lo admiten, en `src/lib/filterControls/columnKinds.ts`; cómo se guarda, en `encoding.ts`; su texto de solo lectura, en `describe.ts` y `controls/describeText.ts`. Solo puede guardar lo que el ejecutor entiende (`src/engine/executors/controls.ts`, protegido) | `npx vitest run src/lib/filterControls src/components/nodes/controls` y prueba en el navegador con datos reales |
| Un **radio, sombra, capa o medida** | `src/styles/tokens.css` (`--vt-radius-*`, `--vt-shadow-*`, `--vt-z-*`) | |
| Agregar un **tipo de gráfica nuevo** | Revisa [`catalogo_chart.md`](../catalogo_chart.md) (galería de Observable Plot con el ejemplo de cada gráfica); define la entrada en `src/lib/chartCatalog.ts` y sus campos en `chartFields.ts`; implementa el render en la familia correspondiente de `chartTypes/`; agrega su ícono en el selector y sus textos en el área `charts` | `npm run test` y revisión en el navegador |

## 5. Lista de accesibilidad para cada cambio

Antes de abrir un PR, revisa cada punto en la pantalla que tocaste:

1. **Contraste.** Los colores salen solo de los tokens. Texto: 4.5:1 como mínimo (3:1 solo si mide 24 px o
   más, o 18.66 px en negritas). Bordes de controles y gráficos de interfaz: 3:1. Corre el test de tokens.
2. **Foco visible.** Nunca quites un `outline` sin dejar otro visible. Recorre la pantalla con Tab. Lo que
   aparece al pasar el cursor también debe aparecer al enfocar (`group-focus-within:opacity-100`,
   `focus-visible:opacity-100`).
3. **Nombre en cada botón de ícono.** Usa `IconButton label="…"`. Un ícono suelto con significado lleva
   `role="img"` y `aria-label`; los emojis y glifos decorativos, `aria-hidden="true"`.
4. **Teclado.** Todo lo clicable es un `<button type="button">` y se opera con Tab, Enter y Espacio. Los menús
   y diálogos se cierran con Escape y devuelven el foco. Los menús no incluyen "Cancelar" ni "Cerrar".
5. **Estructura.** Landmarks con nombre (`main`, `nav`, `aside`, `section` con `aria-label`), encabezados en
   orden y `<html lang="es-MX">`.
6. **Sin tooltips solo con `title`.** Usa `Tooltip` o `IconButton`: así también aparecen con el teclado.
7. **Español por el catálogo.** Ningún texto visible en inglés ni escrito a mano en el componente. Usa
   los términos del glosario (análisis, paso, gráfica, Fuente de datos…).
8. **Movimiento reducido.** Las animaciones nuevas respetan `prefers-reduced-motion` (`a11y.css` ya
   cubre las transiciones y animaciones CSS; revisa las que haces en JavaScript).

## 6. Validación

| Comando | Qué cubre |
|---|---|
| `npm test` | Pruebas de Vitest: lógica, componentes y el contraste de los tokens |
| `npm run typecheck` | Tipos de TypeScript (incluye que las claves del catálogo existan) |
| `npm run lint` | ESLint con Next y las reglas de accesibilidad `jsx-a11y` (estas últimas como avisos) |
| `npm run test:scripts` | Pruebas de `scripts/` con `node --test`: la revisión de zonas (en un repositorio temporal) y la lectura del puerto de `npm run dev` |
| `npm run check:quick` | `npm test` + `npm run test:scripts` + `npm run typecheck`: para iterar |
| `npm run check` | `check:quick` + `npm run build`: antes de abrir el PR. No incluye lint |
| `npm run check:zones` | Compara tu trabajo contra `origin/development` y falla si tocaste, eliminaste o renombraste una zona protegida, si cambió un bloque de persistencia o si cambió lógica de autenticación |

Notas:

- `npm run build` necesita abrir un puerto local. En entornos restringidos (por ejemplo, un sandbox sin
  permiso para escuchar puertos) falla aunque el código esté bien.
- `npm run lint` termina con código 0 aunque haya avisos. Procura que tu cambio no agregue avisos nuevos.
- `check:zones` usa `origin/development` como base. Si no la tienes, corre `git fetch origin` o indica otra:
  `node scripts/check-zones.mjs <rama>` (también sirve la variable `ZONAS_BASE`).
- La integración continua (`.github/workflows/ci.yml`) corre `npm run check` en cada PR y en los push a
  `main`. Los push a `development` no la disparan, así que corre `npm run check` tú antes de subir.
- **Cada cuenta conecta su propio modelo en «Configurar asistente».** La abre cualquier cuenta con sesión, salvo las de
  visitante; no hace falta ningún rol de administración (para probarla ya no se necesita `cuenta:admin`). El proveedor,
  el modelo y la clave que guarda una cuenta solo los usa esa cuenta, y el consumo se cobra en su cuenta del proveedor.
  Una cuenta sin configuración propia usa el modelo del `.env` del backend solo si este tiene `AI_USE_SERVER_KEY=true`;
  si no, tiene que conectar el suyo.
- **Verificar la ventana de punta a punta, sin llamar a ningún proveedor real:** `dev-local/verificacion-chrome/configurar.mjs`
  la recorre en un Chrome real (fases `propia`, `chat`, `errores`, `otra-cuenta`, `quitar` y `captura`; `admin` y
  `sin-permiso` siguen sirviendo como alias de `propia` y `otra-cuenta`) contra
  `dev-local/verificacion-chrome/proveedor-simulado.mjs`, un servidor falso compatible con OpenAI que se enciende
  aparte con `node proveedor-simulado.mjs`. Necesita el frontend, el backend (con dos cuentas ordinarias: la segunda
  comprueba que no ve ni usa el modelo ni la clave de la primera) y el proveedor simulado en marcha; el backend debe
  permitir direcciones locales a cualquier cuenta (`AI_SETTINGS_ALLOW_PRIVATE_HOSTS=all`; el backend local de `dev-local` ya lo trae así). Imprime un informe JSON y
  termina con código 1 si algo falla.

## 7. Límites conocidos y decisiones pendientes para el dueño

Cosas que se ven en la interfaz pero cuya solución completa está en una zona restringida:

- **Estado exacto del guardado.** La app guarda sola 1.5 s después de cada cambio, pero el resultado real
  del guardado solo se conoce dentro del efecto protegido de `CanvasApp.tsx`. Por eso el indicador describe un
  modo, no un resultado: dice "Guardando cambios…" durante unos segundos después de cada cambio (es aproximado: no sigue la petición al servidor), "Guardado automático
  activado" el resto del tiempo y "Sin conexión: tus cambios no se están guardando" cuando el navegador
  está sin red (textos en `shell.saveStatus` de `src/i18n/es/shell.ts`). Nunca afirma que un cambio llegó al
  servidor. Mostrar "No se pudo guardar" exige cambiar ese efecto o los stores.
- **Varios análisis por cuenta.** Hoy hay un análisis por usuario (y por dataset de Ibero Data). Tener
  varios requiere cambios en el backend (colección `canvasstates`) y en `src/db`.
- **Errores de inicio de sesión y registro.** El servidor responde con códigos (`USER_NOT_FOUND`,
  `WRONG_PASSWORD`, `ACCOUNT_SUSPENDED`…). `LoginPage` los muestra a través de `displayAuthError`
  (`src/lib/authMessages.ts`), un mapeo solo de presentación (los dos primeros se unifican en "Usuario o
  contraseña incorrectos."; los códigos desconocidos se muestran tal cual). `RegisterPage` traduce solo
  tres códigos (usuario repetido, datos inválidos, error al crear) y muestra tal cual cualquier otro mensaje del
  servidor; traducirlos todos requiere tocar su lógica o el backend.
- **Errores del motor en su origen.** Los mensajes en inglés que lanzan `src/engine/**` y `src/db/**` no se
  traducen en su origen; se traducen al mostrarlos con `humanizeError` (`src/lib/errorMessages.ts`). Si
  aparece un mensaje nuevo sin traducir, se agrega ahí.
- **Colores dentro de las reglas protegidas.** El color de las cabeceras de los pasos, de los puertos y el
  borde del paso "en ejecución" viven en `globals.css` (`--node-*`, `--warning`). Cambiarlos requiere
  autorización del dueño.
- **Dependencias.** `@anthropic-ai/sdk` y `copy-webpack-plugin` parecen no usarse; quitarlas requiere
  confirmación.
- **Paso de filtros: lo que el motor todavía no sabe hacer.** Buscar en todas las columnas a la vez; ignorar
  acentos (hoy «mexico» no encuentra «México»); tratar `%` y `_` como texto en vez de comodines; excluir
  valores o filtrar los vacíos; rangos con un solo extremo sin usar un tope artificial; y límites exactos por
  encima de 2^53 en columnas de enteros muy grandes. El ejecutor tampoco escapa las comillas dobles en el
  nombre de una columna, así que esas columnas no se ofrecen para filtrar. Todo eso vive en
  `src/engine/executors/controls.ts` (protegido).
- **Filtros en las vistas de solo lectura.** En el modo presentación y en los enlaces compartidos los filtros
  se muestran como texto («Etiqueta: valor»), no se pueden mover: la vista compartida no tiene motor ni
  tablas.
- **Ejecuciones que se pisan.** El almacén no descarta el resultado de una ejecución vieja cuando ya empezó
  otra. El paso de filtros se protege por su cuenta, pero un paso posterior puede quedarse un instante con
  filas de la ejecución anterior si coinciden dos. La corrección de fondo está en `src/stores/dagStore.ts`.
- **Gráficas con código: lo que el sandbox no impide.** El documento aislado todavía puede sacar las filas que se
  le dieron, ya sea navegando por su cuenta a otra dirección o por canales que la CSP no cubre (WebRTC, la
  resolución de nombres), pero no puede llegar a la sesión ni a otros datos. Si navega, la app lo nota, desmonta
  el iframe y no le da a ese documento el saludo ni datos nuevos hasta que la persona pide dibujar la gráfica otra
  vez («Ejecutar», «Intentar de nuevo» o, en «Crear gráfica desde código», el siguiente cambio del código). En ese
  paso la gráfica se dibuja mientras se escribe, así que un ciclo sin fin escrito a medias también se dibuja: se
  corta a los 8 s y pone el sandbox en cuarentena como cualquier otro. Un ciclo que nunca termina puede congelar la pestaña en un navegador
  que corra el sandbox en el mismo proceso que la app; si pasa mientras
  la gráfica se dibuja, la marca `vt-ui:chart-run:<id>` evita que se repita al recargar; si pasa después de que
  el sandbox respondió (un temporizador) o cuando redibuja tras un cambio de tamaño, la marca no lo cubre. El paso «JavaScript (avanzado)» sigue ejecutando su código en la página (está
  en `src/stores/dagStore.ts`, protegido). Las recetas que necesitan dos tablas o los mapas de ejemplo del
  catálogo (`entidades`, `paises`) todavía no corren. Se revisó en Chrome 156 sin interfaz el 2026-11-21 con el documento anterior (`<script src>`, `script-src 'self'`); con los scripts en línea no se ha repetido. <!-- TODO orquestador: repetir en Chrome y Firefox con los scripts en línea -->
  «Crear gráfica» se comparó punto por punto con el commit `f5aa173` servido aparte: las vistas «Tipo»,
  «Datos», «Opciones», «Código» y el panel oculto salen iguales (como mucho cuatro puntos con una diferencia
  de uno o dos niveles de 255 en una marca del eje) y el modo presentación tiene el mismo marcado y los mismos
  estilos calculados. La nitidez del texto en presentación cambia de una carga a otra en las dos versiones: el
  lienzo lleva `will-change: transform` y el trazado depende del momento en que se ajusta el zoom. «Crear gráfica
  desde código» se crea desde la barra y desde el «+» de un paso, dibuja el código inicial sin pulsar nada y se
  actualiza al dejar de escribir; dibuja d3 que devuelve el elemento o la selección, que dibuja en `contenedor`,
  que agrega a `body` (con un globo absoluto) y en forma de celda de Observable; una receta del catálogo se
  dibuja tal como se pega, con su título, subtítulo y pie; un error de sintaxis deja la gráfica anterior y se
  muestra junto al código; una gráfica más grande que su marco se reduce y `d3.pointer` sigue cayendo donde
  debe; tras recargar sigue siendo un paso de código, y en presentación y en un enlace compartido abierto sin
  sesión se ve solo la gráfica. Los intentos de leer la sesión o de llegar a la red quedan bloqueados. Un ciclo
  sin fin escrito en el editor se cortó a los 9 s sin detener la página, y la gráfica volvió sola unos 11 s
  después de corregirlo. En Chrome el sandbox corre en su
  propio proceso, así que un ciclo sin fin no congela la app; sí congela las demás gráficas con código de la página,
  que comparten ese proceso. La app lo corta a los 8 s y pone el sandbox en cuarentena 11 s para que el navegador
  termine el proceso atascado; después las demás gráficas vuelven solas (la marca `vt-ui:chart-run:<id>` es para
  los navegadores que lo dejan en el mismo proceso que la app). Lo del proceso compartido se midió en Chrome 156.
  En Firefox 144 (también con el documento anterior) se probó solo el sandbox, hablándole con el protocolo desde una página de la app (no la app
  completa): carga, responde el saludo con origen opaco, dibuja una receta del catálogo, d3 que devuelve el
  elemento y una celda de Observable que dibuja en `contenedor`, bloquea los mismos intentos de fuga, informa
  la línea de un error y corre en un proceso aparte. En el WebKit del sistema (el motor de Safari) el documento
  anterior, con `<script src>`, no cargaba ninguno de sus scripts; por eso ahora van en línea. Safari como
  aplicación no se ha probado. <!-- TODO orquestador: probar el sandbox y «Crear gráfica desde código» en Safari --> Un
  navegador incrustado en otra herramienta que bloquee las peticiones de marcos con origen opaco muestra «No se
  pudo cargar el entorno de gráficas».
- **Las gráficas dibujan como máximo 250 filas** del paso anterior (el límite de la vista previa). Con datos
  más grandes conviene agrupar antes de graficar. «Crear gráfica» no lo avisa (está como antes); «Crear gráfica
  desde código» muestra junto al editor cuántas filas recibe el código y cuántas tiene el paso anterior.
- **El paso JavaScript recibe como máximo 250 filas** del paso anterior (las de su vista previa; es un límite
  del motor y cambiarlo requiere autorización del dueño). La interfaz ahora lo avisa cuando hay más filas.
