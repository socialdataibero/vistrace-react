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
| 2026-11-25 | Repositorio `vistrace-server`: `src/modules/duckdb/**`, `src/modules/query/dto/execute-query.dto.ts`, `test/duckdb-memory-service.ts` y `docs/SEGURIDAD-SQL.md` | Cierre de los huecos de seguridad del SQL que encontró la evaluación de ese día. Una consulta solo puede leer tablas de la cuenta o nombres de `WITH` que estén en alcance (antes pasaban rutas de archivo, vistas internas de DuckDB y un `WITH` con el nombre de una tabla ajena); se rechazan doce funciones que revelan rutas o ajustes del servidor; importar una tabla vacía ya no puede ejecutar instrucciones; no se crean tablas con nombres de vistas internas; los nombres de tabla se comparan como lo hace DuckDB (otra cuenta ya no puede reemplazar `ventas` importando `Ventas`); `/query/execute` devuelve como máximo 10 000 filas; el servidor no arranca sin el candado de DuckDB; los errores ya no muestran carpetas del servidor. Un commit por arreglo. No resuelve que una consulta pesada congele el SQL de todas las cuentas. Autorizado por el dueño con «Venga cierra los huecos de seguridad» y, para los tres hallazgos extra de la auditoría, «Sí, también». Detalle: `docs/SEGURIDAD-SQL.md` del backend. En el frontend solo cambió `src/lib/errorMessages.ts`, que muestra tal cual los mensajes nuevos (`5a7042f`) | `d764060` a `917beeb` (en `vistrace-server`) |
| 2026-12-07 | `src/stores/dagStore.ts` (y sus pruebas) | Las consultas de los pasos encadenados se arman como una sola lista `WITH` en lugar de anidarse. Antes cada paso envolvía la consulta completa del anterior y DuckDB 1.4 tardaba unas 3.5 veces más por cada nivel: en la app, una cadena de 12 pasos tardaba 60 s (43 s el último paso) y, como todas las cuentas comparten un DuckDB, dejaba sin SQL a todos mientras tanto; ahora tarda 4 s en total y 25 pasos tardan 5 s. Cada paso recuerda cómo se armó su consulta (fuera del estado del almacén, sin guardarse) y los pasos siguientes declaran cada ancestro una sola vez; lo recordado solo vale mientras su texto sea igual al `result.sql` del paso, así que tras «deshacer», al cargar un análisis o con un paso JavaScript se arma como antes. `result.sql` sigue siendo la consulta completa. Una «Consulta SQL» con entrada que empieza con `WITH`, que antes fallaba siempre, ahora se envuelve en una subconsulta. Autorizado por el dueño con «Sí, autorizo» a la pregunta «¿Autorizas cambiar dagStore.ts para que las cadenas largas de pasos no congelen la app?» | `c677bfc` |
| 2026-12-08 | Repositorio `vistrace-server`: solo `src/modules/ai/**` (código, pruebas, `knowledge/` y `README.md` del módulo) | Para que el asistente pueda crear el paso «Crear gráfica desde código» y cambiar su código en el mismo paso. El módulo agrega a las instrucciones una guía de esas gráficas y un ejemplo de la casa, solo cuando el mensaje habla de gráficas o en la página ya hay una; extiende la herramienta del plan con `variant: "code"` y `replaces`; imprime el estado de dibujo y el código que manda la app; sube el límite de respuesta por defecto de Anthropic de 1400 a 4096 tokens; y una respuesta cortada por ese límite es un error cuando no se puede leer el plan o cuando el proveedor es Anthropic (con otro proveedor, un plan completo se acepta aunque la respuesta se haya cortado). Un mensaje ordinario lleva 406 caracteres más de instrucciones fijas y la misma herramienta de antes. No se tocaron el controlador, la guarda JWT, DuckDB ni otro módulo. Autorizado por el dueño el 2026-12-08 para este propósito. Detalle: sección «Gráficas desde código» de `src/modules/ai/README.md` del backend | `401f0a4`, `63d8c9a`, `9b35cd2` (en `vistrace-server`) |
| 2026-12-10 | `src/app/globals.css` **sin editarlo**: sus reglas `.chart-type-btn`, `.chart-type-btn:hover` y `.chart-type-btn.selected` quedan sobrescritas desde `src/styles/a11y.css` | Aspecto «gris hasta elegir» de las fichas de la pestaña «Tipo» de «Crear gráfica»: blanca con borde gris y el ícono y el nombre en gris sin tocar; con el puntero o el foco de teclado el ícono pasa a color; la elegida lleva tinte claro, borde de color y nombre en negritas. Solo cambian colores y el grosor de letra de la elegida; tamaño, relleno, borde de 1.5px, radio y separación siguen saliendo de `globals.css`, y la ficha que no se puede elegir conserva sus reglas. Las negritas ensanchan el nombre: con la cuadrícula de 243 px (barras de desplazamiento superpuestas) ninguna fila cambia, pero con 236 px o menos (una barra clásica de 7 px o más) «Caja y bigotes» y, con 234 px o menos, «Mapa de calor» pasan a dos renglones al elegirlas y su fila crece de 46 a 57.5 px. Decisión del dueño del 2026-12-10, que eligió este aspecto sabiendo que significa sobrescribir esas reglas desde otra hoja. Detalle en «Íconos y fichas de tipo de gráfica» (§3) | `04b007c` |
| 2026-12-12 | `src/app/globals.css` **sin editarlo**: sus reglas `.canvas-frame`, `.port:hover`, `.preview-chip`, `.category-chip`, `.mini-sparkline .bar`, `.col-type-*` y las variables `--accent`, `--accent-hover` y `--accent-light` quedan sobrescritas desde `src/styles/a11y.css` (sección 5), solo con `data-vt-theme="mono"` | Tema en escala de grises (M1–M3, M12, M14, M16–M19, M21; ver «Tema en escala de grises», §3). Ninguna regla toca lo elegido ni lo que avisa: el contorno del paso elegido, el marco elegido y el recuadro de selección no se redefinen. Autorizado por el dueño el 2026-12-12 («Sí, solo los grises») | `9d4a7ca` |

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
| `tokens.css` | **Único lugar para colores**, radios, sombras, capas (z-index) y medidas. Define variables `--vt-*` y las expone como utilidades de Tailwind (`text-ink-muted`, `bg-accent-strong`, `border-border-strong`, `bg-surface`…). Al final trae los valores del tema en escala de grises (`:root[data-vt-theme="mono"]`) |
| `a11y.css` | Anillo de foco global, burbuja de los tooltips (`.vt-tooltip`), movimiento reducido, correcciones de contraste de reglas heredadas, el aspecto de las fichas de tipo de gráfica (sobrescribe `.chart-type-btn` de `globals.css` por decisión del dueño del 2026-12-10) y, en su sección 5, las reglas del tema en escala de grises que pisan estilos de `globals.css` |
| `canvas-chrome.css` | Disposición del marco de la app: barra lateral, barra inferior (incluido su desvanecido al desplazarse, `.toolbar-scroll`) y reglas responsivas |
| `index.css` | Entrada que ordena los anteriores |

**No agregues una hoja nueva con `@import`:** en `next dev`, Turbopack no entrega un archivo CSS recién importado
hasta que se borra la carpeta `.next`, ni aunque se reinicie. Pon las reglas nuevas en la hoja de esta tabla que les
corresponda (por eso el desvanecido de la barra inferior vive en `canvas-chrome.css`).

No redefinas en `tokens.css` las variables antiguas de `globals.css` (`--accent`, `--node-*`, `--port-color`,
`--canvas-*`, `--warning`, `--edge-color`): las usan reglas protegidas.

### Tema en escala de grises (`data-vt-theme="mono"`)

Pedido del dueño: «está muy colorido todo»; la interfaz sin matices, en blanco, negro y grises, como la barra
inferior (tarjetas blancas, íconos y etiquetas gris pizarra, bordes finos). Desde el 2026-12-12, «Sí, solo los grises».

**Qué hace.** Con `data-vt-theme="mono"` en `<html>`, lo que **no está elegido** pasa a la escala pizarra: el acento
verde azulado (botones de acción como «Ejecutar» y «Guardar», enlaces, fondos suaves, el globo del usuario, el campo
enfocado de entrar y del perfil, el indicador de carga), la insignia de color de cada tipo de paso y sus puertos, las
etiquetas teñidas (rol de columna, fuerza de una sugerencia, marcas de Ibero), la tarjeta de geometría, los enlaces
con color propio («Ejecutar» del código, «+ Agregar resumen»), el color del asistente (✦, el punto de la barra), la
conexión que se arrastra, los marcos del lienzo, las fichas y letras de las vistas previas y las barritas de la
minigráfica. También las casillas marcadas (`accent-accent-strong`: casilla casi negra con la marca blanca; decisión
del dueño del 2026-12-12: «las casillas marcadas también en gris»). Los botones de opción (los redondos) conservan su color.

**Qué conserva su color:**

- **Lo elegido.** La página actual, la pestaña elegida de un paso (`Usar filtros`/`Configurar`, `Tipo`/`Datos`/
  `Opciones`/`Código`, las de la ayuda), el mosaico elegido del tipo de gráfica, los botones de alternar o
  segmentados en estado elegido (`IconButton` con `pressed`, la sugerencia de unión elegida, el proveedor elegido
  del asistente), la herramienta activa de los controles de zoom y el botón encendido de la barra inferior, la
  conexión elegida, el contorno del paso elegido, el marco elegido y la columna ordenada.
  Sin relleno gris ni píldora oscura.
- **Lo que avisa.** Error (rojo), aviso y «ejecutando» (ámbar), éxito (verde y los avisos de «cuenta creada» y
  «guardado»), información, «Cerrar sesión» en rojo y el anillo azul del foco con teclado.
- **Lo que se dibuja dentro de una gráfica**, el logo y el degradado de las pantallas de entrada y las pantallas de
  `src/app/page.tsx`.

**Cómo está hecho.** Un token por función, nunca un color nuevo en el componente:

- `--vt-accent-*`, `--vt-tag-*`, `--vt-geo-*`, `--vt-link-*`, `--vt-ai-ink`, `--vt-edge-draft` y las insignias de
  paso (`--vt-step-<tipo>`, que lee `getNodeHeaderColor` en `src/lib/nodeColors.ts`) son lo que el tema pasa a gris.
  Sus valores por defecto repiten **exactamente** el color de la clase de Tailwind que reemplazaron (el OKLCH de
  `node_modules/tailwindcss/theme.css`, no un hex aproximado), así que con el tema apagado no cambia ni una unidad
  (`tokens.test.ts` compara cada valor con la paleta).
- `--vt-chosen-ink`, `--vt-chosen-strong`, `--vt-chosen-strong-hover` y `--vt-chosen-soft` valen lo mismo que el
  acento, pero **el tema nunca los redefine**. **Lo elegido usa `chosen-*` (`bg-chosen-soft`, `text-chosen-ink`,
  `accent-chosen-strong`…); todo lo demás usa `accent-*`.** Si una pieza nueva muestra «esto es lo que elegiste», va
  con `chosen-*`; si es un botón de acción, un enlace o un adorno, con `accent-*`.
- Los valores del tema están al final de `tokens.css` (`:root[data-vt-theme="mono"]`) y las reglas que pisan estilos
  de `globals.css`, en la sección 5 de `a11y.css`. No hay hoja nueva ni `@import` nuevo (Turbopack no recoge un CSS
  importado nuevo sin borrar `.next`). Todo actúa solo con el atributo.
- `theme-mono.test.ts` comprueba que todo valor del tema es de la escala pizarra, el contraste WCAG, que el tema no
  redefine nada de `chosen-*`, de los estados ni de las fichas de tipo, y que cada regla de `a11y.css` está bajo el
  atributo y no nombra `.selected` en positivo.

**Viene encendido y se apaga en «Estilo».** El tema empieza **encendido** (`DEFAULT_UI_THEME = "mono"` en
`src/lib/uiTheme.ts`). Para apagarlo: botón «Estilo» de la barra inferior → «Apariencia» → quitar la marca de
«Escala de grises». La elección se guarda en el dispositivo (`vt-ui:theme`: `"mono"` o `"color"`; las demás pestañas
la siguen). Para que **toda la app** arranque en color basta cambiar esa constante a `"color"`. Sin destello: el
servidor escribe el atributo del valor por defecto y un script en `<head>` (`UI_THEME_BOOT_SCRIPT`) pone la elección
guardada antes del primer pintado; `<html>` lleva `suppressHydrationWarning` solo por ese atributo.

**Reglas que pisan estilos protegidos** (sección 5 de `a11y.css`; el dueño las aceptó con «Sí, solo los grises»; cada
una actúa solo con el tema encendido y se quita sola si se rechaza):

| # | Qué pasa a gris | Si se quita, se queda |
|---|---|---|
| M1 | `--accent` → `#475569`: puntos de «pensando» del asistente y barras de la minigráfica al pasar el ratón | verde azulado |
| M2 | `--accent-hover` → `#1e293b`: texto al pasar el ratón por la barra de acciones del paso (y borde de la ficha de gráfica que no se puede elegir) | verde azulado |
| M3 | `--accent-light` → `#f1f5f9`: fondo al pasar el ratón por esa barra | tinte verde azulado |
| M12 | `.canvas-frame:not(.selected)`: borde de los marcos del lienzo | índigo |
| M14 | `.port:hover`: halo al pasar el ratón por un puerto de conexión | azul |
| M16 | `.preview-chip`: fichas de las vistas previas de tablas | verde azulado |
| M17 | `.category-chip`: fichas de categoría de las vistas previas | tinte verde azulado |
| M18 | `.mini-sparkline .bar`: barritas de la minigráfica de cada encabezado de columna | verde azulado |
| M21 | `.mini-sparkline .bar:hover`: devuelve el cambio de fondo al pasar el ratón por las barritas (M18 se lo quitaba por especificidad); usa `--accent` (M1) | verde azulado |
| M19 | `.col-type-*`: letras de tipo de columna (#, T, fecha, sí/no) y, con `filter: grayscale(1)`, el calendario de las fechas | azul, verde, violeta, ámbar y un calendario rojo |

M21 no es del piloto: se agregó el 2026-12-12 para M18. No existen M4, M5, M13 y M15 del piloto: ponían en gris el borde y el anillo del paso elegido, el marco elegido y el
recuadro para elegir varios pasos arrastrando, y eso es justo lo que conserva el color. M20 (la barra de acciones
del paso, por otro selector) sobraba: la cubren M2 y M3.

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

`Tooltip` tiene dos modos. Con `mode="label"` (el de siempre) el texto del globo nombra al hijo, pero solo si el hijo
no tiene nombre propio (`aria-label`, `aria-labelledby` o texto): si lo tiene, el globo solo se ve y el nombre no
cambia. Con `mode="description"` el texto se enlaza con `aria-describedby`; sirve solo cuando el hijo ya tiene su
nombre y el globo es un extra. `disabled` lo apaga (por ejemplo, la franja «Viendo versión» solo lo enciende cuando
el texto está cortado). Un botón de solo ícono usa `IconButton` y su globo dice el nombre del botón; una explicación
larga no va en el globo sino como descripción accesible, con `aria-describedby` hacia un texto oculto (así quedó
«Agregar página» en `PagesPanel.tsx`, con un `<span hidden>`).

### Marco, pasos y gráficas

- **Marco de la app.** `CanvasApp.tsx` arma la pantalla. La barra lateral (`CanvasSidebar.tsx`) contiene el
  título (`TitleCard`), las páginas (`PagesPanel.tsx`) y los datos (`DataPanel.tsx`). La barra inferior es
  `Toolbar.tsx`; el zoom, `ZoomControls.tsx`; el lienzo, `InfiniteCanvas.tsx`. Las medidas del marco viven en
  `canvas-chrome.css` (`--vt-sidebar-w`, `--vt-zoom-w`); la barra lateral no debe pasar de 320 px.
  - **Barra inferior que no cabe.** En ventanas angostas la barra se desplaza de lado. `Toolbar.tsx` marca su
    contenedor (`.toolbar-scroll`) con `data-more-start` y `data-more-end` según el lado que todavía oculta botones
    (lo recalcula al desplazarse, con un `ResizeObserver` y al cambiar el tamaño de la ventana) y quita la marca al
    llegar al extremo; además pone en `--toolbar-hidden-start` y `--toolbar-hidden-end` los píxeles que oculta cada
    lado y no marca un lado que oculta 24 px o menos (solo el relleno del borde y una astilla de botón).
    `canvas-chrome.css` desvanece ese borde con `mask-image`, con el ancho de lo oculto hasta un máximo de 28 px
    (`--toolbar-fade`), para no apagar un último botón casi entero, y usa
    `scroll-padding-inline` del mismo ancho para que el botón que recibe el foco con las flechas no quede bajo la
    franja. Como Chromium solo desplaza al enfocar si el botón está del todo fuera de la vista, `Toolbar.tsx` llama
    además `scrollIntoView({ inline: "nearest", block: "nearest" })` al botón que llega con las flechas o con Tab
    (con un clic no, para no mover la barra bajo el puntero); sin `behavior`, sigue el `scroll-behavior` de la hoja,
    instantáneo con `prefers-reduced-motion`. Una máscara no se anima, así que no hay movimiento que apagar.
  - **Franja «Viendo versión»** (`ViewingStrip` en `TitleCard.tsx`). Cuando el nombre de la versión no cabe y sale
    cortado con «…», la franja toma el foco (`tabIndex` 0) y muestra un `Tooltip` con el texto completo; si cabe, no
    es enfocable ni tiene globo. La confirmación de abrir una versión (`shell.versions.openMessage`) pone la fecha
    entre paréntesis («(guardada el {date})») para que nunca termine en dos puntos seguidos tras «a.m.» o «p.m.».
  - **Menú «…» de una página** (`PagesPanel.tsx`). Está fijo en la ventana, así que al desplazarse la lista de
    páginas (`handleListScroll`) se cierra; el foco vuelve al botón «…» que lo abrió solo si se había perdido o
    estaba dentro del menú.
  - **Lista de páginas y el primer Tab** (`PagesPanel.tsx`). No uses `scrollIntoView` en las listas del panel
    lateral: Chromium toma el elemento desplazado como punto de partida de Tab y el primer Tab cae en la fila de
    la página («Más acciones…») en vez de en «Ir al lienzo». La lista mueve su propio `scrollTop` para dejar a la
    vista la página actual. El nombre de una copia pasa por `displayPageName` (`canvasPages.ts`), así que
    duplicar la primera página da «Página 1 (copia)» y no «Page 1 (copia)».
  - **Pasos que agrega el lienzo.** Las teclas F y C, el «+» de un paso y el clic derecho del fondo llegan a
    `handleCanvasAddNode` de `CanvasApp.tsx`, que envuelve `handleAddNode` y anuncia «Se agregó el paso…» con el
    mismo `announceStepAdded` que la barra, sin mover la selección ni el foco. Todo camino nuevo para agregar
    pasos debe anunciar igual. La excepción es «Agregar fuente de datos» de la tarjeta «Esta página está vacía»
    (`handleAddSourceStep`): llama a `handleAddNode` directo, no anuncia y mueve el foco al paso nuevo.
  - **Presentación y vista compartida.** Una presentación o una vista compartida sin marco ni pasos vinculados se
    abre encuadrada en su página entera (`InfiniteCanvas.tsx`, `framedPageRef`): una vez por cambio de página, y
    como el lienzo comparte un solo encuadre entre páginas, al volver a una página se vuelve a encuadrar. Con
    `mode=present` (y no en una vista compartida, donde no hay a dónde salir) `CanvasApp.tsx` pone el botón
    «Salir de la presentación» (`shell.app.presentationExit`); `presentationExitUrl`
    (`useCanvasPresentation.ts`) quita `mode`, `frame` y `nodes` de la dirección y recarga. En presentación el
    cuerpo de una fuente (`PresentationNodeBody.tsx`) llena el alto disponible y enseña hasta 20 filas.
  - **Compartir y versiones guardadas.** Los fallos de «Compartir página» pasan por `humanizeShareError`
    (`errorMessages.ts`), no por `humanizeError`: si el error cae en el texto genérico de pasos usa
    `shell.share.failedMessage` (habla del enlace); conexión, sesión y servidor conservan su texto. El estado de una
    versión guardada se juzga «ilegible» con `parsePersistedAppState`, el mismo analizador con que `CanvasApp` la
    abre, no con la presencia de `canvas.id`; una versión ilegible abre directo «La versión no se puede abrir»
    (sigue en el grupo «De otros análisis» porque no se sabe de quién es).
  - **Nombres de tabla en el panel «Datos»** (`TableName` en `DataPanel.tsx`). El nombre se recorta al final, pero
    el sufijo que el servidor agrega a un nombre repetido (`_1`, `_2`…, de 1 a 3 dígitos, `NAME_SUFFIX`) queda
    fijo y visible, así que `estados_1` y `estados_2` siempre se distinguen. No hay umbral de letras: se recorta
    solo lo que no cabe. Cada fila lleva un `Tooltip` (modo `label`) con el nombre entero, con el cursor y con el
    foco; el nombre accesible de la fila sigue siendo «{tabla} [Geo] {N} cols.» (el nombre va completo en un
    `VisuallyHidden`).
  - **Avisos de subida en el panel «Datos».** Una tanda de archivos muestra un solo diálogo que junta todos sus
    problemas (demasiado grande, formato no admitido y subidas fallidas; `joinProblems`), con el título «Algunos
    archivos no se pudieron subir» cuando hay más de uno. El límite del servidor (30 archivos por minuto, HTTP 429)
    se reconoce por el texto del error (`isRateLimited`: empieza con «Error 429», o contiene «Too Many Requests» o
    «ThrottlerException»); el aviso nombra los archivos que faltaron (los primeros 5 y «y N más») y pide esperar un
    minuto (`sidebar.data.errors.rateLimited`).
  - **Subida en tanda en el panel «Datos»** (`uploadBatch` en `DataPanel.tsx`). Los archivos elegidos o soltados
    de una vez se suben a la par con `loadDataFile` y, cuando terminan todos, las tablas que sí subieron entran al
    almacén de datos en **un solo cambio** de la lista (en el orden en que se eligieron), seguido de una sola
    petición de sugerencias de mapa (`refreshMapFlows`). No se usa `uploadFile` del almacén para la tanda porque
    cambia la lista dos veces por archivo, y cada cambio de la lista vuelve a ejecutar todos los pasos del
    análisis (ver la sección 7): con 23 archivos eran 46 ejecuciones completas a la vez. Por eso las tablas de una
    tanda aparecen juntas al final, no una por una. «Cargar datos de ejemplo» sigue usando `uploadFile`.
    Diagnóstico completo (fuera del repositorio): `dev-local/cambios-2026-12-11/subida-masiva/DIAGNOSTICO.md`.
- **Pasos.** Cada tipo de paso es un componente en `src/components/nodes/` sobre `shared/NodeShell.tsx`.
  Nombre, ícono y descripción de cada tipo salen de `src/lib/nodeConfig.ts`, `src/lib/iconography.ts` y el
  área `nodeTypes` del catálogo. Los globos de los pasos usan `Tooltip`, nunca `title`: los puertos y el nombre del
  paso en `NodeShell.tsx`, y los encabezados de columna y los chips de valores frecuentes en `TablePreview.tsx` (el
  chip muestra sus primeros 14 caracteres y el lector de pantalla lee el valor completo con su cuenta). Los puertos
  son solo de ratón y llevan `aria-hidden` (con teclado se conecta desde «Conectar con…» del menú del paso; ver
  «Teclado en el lienzo»). Los globos de los puertos y del nombre se apagan mientras haya un botón
  presionado en cualquier parte de la ventana (`usePointerHeld` en `shared/usePointerHeld.ts`), para no tapar el
  destino de una conexión ni estorbar el arrastre.
  - **Menú del «+» de un paso** (`NodeShell.tsx`). Mide su alto y su `top` no pasa de la altura de la ventana menos
    ese alto (se sube lo necesario cuando el paso está abajo); tiene `maxHeight` y desplazamiento propio
    (`overflow-y: auto`), así que con una ventana baja todos sus elementos se alcanzan con el ratón.
  - **«Unir tablas»** (`JoinNode.tsx`). Cada entrada se busca dentro del selector del almacén
    (`getUpstreamNodeIds(node.id)[i]`), no con `upstreamIds` del render anterior: `useStore` cambia el selector en un
    efecto y uno armado con ids viejos seguiría leyendo la tabla reemplazada. Así, al reemplazar una entrada, el
    selector de columna y las sugerencias cambian de inmediato.
- **Mensajes de error** (`humanizeError` en `src/lib/errorMessages.ts`, textos en el área `errors`). Cada regla
  convierte un mensaje técnico en título, detalle y pista en español. `HumanError` trae dos textos técnicos: `raw`,
  el original tal como llegó, que es lo que copia «Copiar detalles» (`NodeErrorNotice.tsx`), y `technical`, lo que
  muestra la caja «Detalles técnicos». Para los mensajes fijos conocidos del motor y del servidor (las reglas
  envueltas con `fixed()`: falta de entradas o de resultados arriba, tabla, consulta o código vacíos, la variable
  `input`, el resultado del paso JavaScript, ciclos, paréntesis sin cerrar, una sola instrucción, solo lectura y
  «X requires a numeric column») `technical` es el mensaje en español, con título y detalle en renglones aparte,
  seguido de «(original: …)»; para cualquier otro es el original. Un mensaje fijo nuevo del motor se agrega como
  regla `fixed(simple(...))` con su texto en el área `errors`. `ErrorContext` acepta `sql`, la consulta de un paso
  SQL (la llena `useJoinErrorContext`, que también da las columnas de una unión). Con ella, el error «Only read-only
  queries» nombra una primera palabra que no reconoce («No se reconoce la primera palabra de la consulta»,
  `errors.unknownStart`) y propone SELECT, WITH u otra palabra de lectura si se le parece. Conservan «Solo se
  permiten consultas de lectura» las órdenes de escritura (también con una letra de menos, como «DELET»), las
  palabras de DuckDB que leen pero el servidor no admite (VALUES, PIVOT, TABLE, EXECUTE, ANALYZE…; están en
  `SQL_WRITE_STARTS`), las palabras de una letra y las que llevan pegado un acento o un dígito; sin `sql` se ve el
  mensaje de siempre. La palabra se muestra tal como la escribió la persona; solo las sugerencias van en
  mayúsculas. Un paso SQL con entrada llega al servidor envuelto en `WITH "_node_…" AS (…)`, así que la
  primera palabra mal escrita vuelve como «syntax error at or near "X"»: si X es la primera palabra que escribió la
  persona, el aviso es el mismo que sin entrada (`firstWordSyntaxRule`); un error de sintaxis en otra parte conserva
  «La consulta SQL tiene un error de escritura»; si ese X es un id interno del paso (`_node_…`), el detalle lo nombra
  «input», que es lo que la persona escribió (el resto de los `_node_…` de un mensaje se reemplazan por «el paso
  anterior»). Con entrada, DELETE, INSERT y UPDATE vuelven como «Only SELECT
  statements can be serialized to json!» y DROP, CREATE, ALTER… como error de sintaxis en esa palabra: los dos dicen
  «Solo se permiten consultas de lectura». El servidor rechaza una consulta que no puede leer como «Consulta no
  permitida: …» con el texto del analizador en inglés: «syntax error at end of input» o una comilla sin cerrar dicen
  que la consulta está incompleta (revisar paréntesis y comillas), «at or near "X"» nombra dónde y otro mensaje del
  analizador es «La consulta SQL tiene un error de escritura»; «una sola sentencia SQL por consulta» pide escribir
  una sola consulta. La pista «Usa solo tablas de tu cuenta» queda para el resto de «Consulta no permitida», que
  nombra una tabla, un esquema o una función que la cuenta no puede usar. El mensaje de fechas (`errors.date`) solo sale si el «Invalid Input Error»
  habla de una fecha, una hora o un tipo; un archivo JSON, CSV o Parquet que el servidor no pudo leer al subirlo dice
  «No se pudo leer el archivo como {formato}» (`errors.fileRead`). Para juntar título, detalle y pista en un solo
  texto (un aviso, un anuncio) se usa `joinSentences`, que pone punto al final de cada parte que no lo tenga.
- **Dónde cae un paso nuevo (`src/lib/canvasPlacement.ts`).** Una sola regla para todas las formas de agregar
  pasos, a mano o con el asistente: el flujo sigue creciendo a la derecha desde el paso del que partes, y un flujo
  nuevo empieza debajo del primero sin encimarse. Nada de lo que ya está se mueve.
  - **La regla.** Un paso con entrada va `DOWNSTREAM_NODE_GAP_X` (96) a la derecha de su entrada, con el borde de
    arriba alineado con ella (con dos entradas, a la derecha de la que llega más lejos y alineado con la entrada 0).
    Si ese lugar está ocupado, baja por su columna hasta el primer hueco libre: queda `PLACEMENT_CLEARANCE` (48)
    debajo del paso que lo estorbaba; nunca sube ni se corre de lado. Por eso un paso puede bajar mucho en una
    columna llena, y la rama de un flujo puede caer en el renglón de otro flujo que empezó antes (se decidió así; ver
    §7). Un paso sin entrada empieza un flujo nuevo `NEW_FLOW_GAP_Y` (160) debajo de todo lo que hay en la página
    (pasos y marcos), en el margen izquierdo de la página (la `x` del paso que está más a la izquierda). En una
    página sin pasos ni marcos va donde siempre ha ido el primer paso (`buildFirstNodeVerticalPosition`: `x` 360,
    centrado en la altura de la ventana). Dos pasos cuentan como encimados si quedan a menos de 48 en los dos ejes.
    Las posiciones siempre son enteras y no hay nada al azar. Funciones: `placeStep` (un paso), `placeBlock` (varios a
    la vez) y `collectPlacementPage` (lee los pasos y marcos de la página actual, medidos en ese momento).
  - **Alturas mínimas por tipo (`PLACEMENT_HEIGHT_FLOOR`).** Un paso recién creado es bajo (sin filas o cargando) y
    crece cuando muestra datos; si se contara su altura de ese momento, el siguiente paso de la columna quedaría
    tapado. Por eso cada tipo cuenta con una altura mínima: la mayor entre su altura del catálogo y la que alcanza con
    datos. Fuente de datos 436, Consulta SQL 547, Unir tablas 683, Ver tabla 377, Agrupar y resumir 792, Quitar
    duplicados 655, Filtro interactivo 476, Crear gráfica (las dos) 420, JavaScript 563. Se midieron el 2026-12-09
    en la app corriendo, con `dev-local/verificacion-chrome/alturas.mjs` (una herramienta fuera del repositorio):
    tamaño por omisión, 8 filas de vista previa, zoom 100 %. Hay que volver a medirlas cuando cambie el diseño de
    un paso. Valen para el paso nuevo y para cada paso de la página que nadie redimensionó; un paso redimensionado a
    mano cuenta con su tamaño guardado. Si el paso en pantalla mide más que eso, cuenta lo que mide.
  - **Marcos.** Cuentan para un flujo nuevo (empieza debajo del marco más bajo, también en una página cuyo único
    contenido es un marco) y para un bloque de varios pasos (solo si se encimaría con el marco: puede quedar
    pegado a él). Un paso suelto junto a su entrada no los mira: el hijo de un paso enmarcado se queda junto a él,
    aunque caiga dentro del rectángulo del marco. Colocar un paso nunca cambia los marcos ni sus miembros.
  - **Cada forma de agregar, en una línea:**
    - «+» de un paso y su menú: a la derecha del paso, conectado a él 50 ms después; una «Fuente de datos» no tiene
      entrada, así que empieza un flujo nuevo sin conexión.
    - Menú del paso («Crear gráfica», «Ver tabla»): igual que el «+».
    - **Barra inferior:** si hay un paso elegido en esta página y el tipo nuevo acepta entrada, hace lo mismo que el
      «+» de ese paso (a su derecha, conectado 50 ms después) y lo anuncia con `toolbar.stepAddedConnected` («Se
      agregó el paso «…», conectado a «…», y quedó seleccionado.»); si no, empieza un flujo nuevo y anuncia
      `toolbar.stepAdded`. El paso nuevo queda elegido, así que pulsar botones de la barra uno tras otro arma una
      cadena conectada; para empezar otro flujo, haz clic en el lienzo vacío antes.
    - «Agregar» y «Abrir … como paso de fuente de datos» del panel de datos: flujo nuevo debajo.
    - «Agregar fuente de datos» del lienzo vacío: la posición del primer paso, o debajo del marco si la página solo
      tiene un marco.
    - Tecla «A» (y Mayús+F10 sin nada elegido) y las letras f, s, t, g, j, c, d: el centro de la vista, y si está
      ocupado, baja por esa columna al primer hueco.
    - Clic derecho en el fondo → «Agregar paso de análisis»: el punto exacto del clic, aunque caiga sobre un paso.
    - «Crear mapa» del panel de datos: sus cuatro pasos como un bloque que empieza un flujo nuevo debajo.
    - El asistente: ver su paso 3, más abajo.
    - Duplicar y pegar no usan esta regla (`findAvailableNodePosition`, como antes); abrir una versión, deshacer,
      importar o duplicar una página devuelven las posiciones guardadas.
  - **Bloques** (un plan del asistente, «Crear mapa»). Los pasos se acomodan entre sí con la misma regla y se colocan
    como un bloque, sin partirlo. Si cuelga de un paso de la página, se pone donde la regla pondría su primer paso
    conectado; si ahí se encima con algo, baja entero a la primera franja libre debajo, 160 por debajo de lo más bajo
    que hay en su ancho. Si no cuelga de nada, empieza un flujo nuevo.
  - En `CanvasApp.tsx` la regla entra por `handleAddNode`, `handleAddToolbarNode`, `handleToolbarAddStep` y
    `handleAddFromNode`; en `InfiniteCanvas.tsx`, por `handleAddDownstreamFrom` y `handleAddNodeAtFreePoint`.
- **Datos para subir a mano (carpeta `datos/` del proyecto).** La app ya no ofrece un catálogo de datos: las
  veintitrés tablas que tenía (21 `.csv` y 2 `.geojson`) viven fuera del repositorio, en la carpeta `datos/` del
  proyecto, con un `LEEME.md` que dice qué trae cada una, y se suben a mano desde el panel «Datos» (botón «Subir
  archivo» o arrastrando). La tabla `estados` sale de `estados.geojson` y `paises` de `paises.geojson`; el
  servidor nombra cada tabla con el nombre del archivo (si ya existe, la nueva recibe `_1`, `_2`…).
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
  conexión». Por teclado (el `<svg>` es `aria-hidden` y las conexiones no son paradas de Tab, a propósito: irían
  todas antes del primer paso), cada conexión se alcanza desde cualquiera de sus dos pasos: el menú del paso (clic
  derecho o Mayús+F10) trae «Quitar conexión desde «origen»» por cada entrada y «Quitar conexión hacia «destino»» por
  cada salida (con «, entrada N» si el destino tiene dos entradas), y «Conectar con…» para crear una (ver «Teclado en
  el lienzo»). No son interactivas en modo
  presentación, con la mano o Espacio, mientras se dibuja una conexión nueva ni mientras se arrastra o cambia de
  tamaño un paso o un marco. Tras quitar una, una región `role="status"` del lienzo lo anuncia. Ctrl/⌘ + Z la
  recupera por el historial del lienzo (`dag.edges` va en cada instantánea).
  <!-- TODO orquestador: comprobar en un navegador real el clic sobre el trazo bajo zoom, el resaltado y que Ctrl/⌘ + Z devuelve la conexión -->
  `removeEdge` no actualiza `inputIds` del paso (`addEdge` sí); es del almacén (protegido) y queda así.
- **Teclado en el lienzo (U12): conectar, cambiar tamaño y seleccionar varios pasos.** Los gestos de ratón que no
  tenían camino de teclado ya lo tienen. Todo vive en la capa de interfaz y llama a lo que ya existía (`addEdge` y
  `removeEdge` del almacén, `onNodeResize` de `CanvasApp`, `setNodeSelection` de `useCanvasSelection`); cada acción
  se anuncia en la región `role="status"` de `InfiniteCanvas`. Las teclas están en `useCanvasShortcuts.ts` y, para la
  ayuda, en `shortcutsCatalog.ts` (ficha de tecla `Arrows` → «Flechas»).
  - **Conectar.** El menú de un paso trae «Conectar con…» (solo con un paso, no con una selección, y solo si hay algún
    destino). Al elegirlo, el mismo menú cambia de vista (`view: "connect"` en `NodeContextMenuState`) y lista los
    destinos posibles (`src/lib/connectTargets.ts`): los demás pasos de la página que aceptan entrada, sin los que
    cerrarían un ciclo ni la entrada que ya recibe de este paso. «Unir tablas» sale una vez por entrada («entrada 1
    (tabla izquierda)», «entrada 2 (tabla derecha)») y una entrada ocupada avisa «reemplaza la conexión desde «…»» (el
    almacén la reemplaza, igual que al soltar con el ratón). Una «Fuente de datos» nunca es destino.
    `CanvasMenusOverlay` monta cada vista como un menú distinto (`key` por vista): si solo cambiaran los elementos,
    `ContextMenu` devolvería el foco al paso y la lista quedaría abierta sin foco. Mientras Intro está abajo, en el
    menú del paso solo cuenta la primera pulsación (`CanvasMenusOverlay.tsx`): mantener Intro sobre «Conectar con…»
    abre la lista sin elegir destino. El menú del paso tiene alto máximo y se recoloca para caber en la ventana, como
    el de «Agregar paso»; como él, no deja pasar al lienzo la pulsación del ratón fuera de sus elementos (título,
    barra de desplazamiento), que con la mano lo cerraría y movería el lienzo.
  - **Cambiar el tamaño.** Alt + Mayús + flechas sobre el paso enfocado (o el único seleccionado, con el foco en el
    lienzo): ← → cambian el ancho y ↑ ↓ el alto, de 20 en 20 (un cuadro de la cuadrícula), con la esquina de arriba a
    la izquierda fija. Mínimos: ancho 300 (640 en gráficas), que es el mayor entre el mínimo del tipo y el `min-width`
    de `.data-node` en `globals.css` (el arrastre con ratón conserva 260), y el alto base del tipo
    (`getBaseCanvasNodeHeight`), no el 140 del arrastre, para que el efecto de `CanvasApp` que restaura alturas no
    tenga que corregir. Un ancho guardado menor a 300 (lo puede dejar el arrastre) cuenta como 300, que es lo que se
    ve. Si el paso ya es más chico que el mínimo de su tipo, el aviso dice el tamaño que tiene. No hay máximo, igual
    que con el ratón. El anuncio espera 400 ms para decir solo el tamaño final. Función pura: `resizeNodeBy` en
    `src/lib/canvasResize.ts`; el tamaño de partida y el aviso, en `resizeStepBy` de `InfiniteCanvas.tsx`.
  - **Seleccionar varios.** Mayús + Espacio sobre un paso enfocado lo marca o lo desmarca; Ctrl/⌘ + A selecciona
    todos los pasos de la página (solo con el foco en el lienzo). El foco de teclado sigue seleccionando al paso al
    que llega, salvo cuando la selección es la que se armó con esas teclas: `useCanvasSelection` recuerda sus ids.
    Mientras la selección siga siendo la armada con Mayús + Espacio o Ctrl/⌘ + A, Tab solo mueve el foco, y Supr y
    las flechas actúan sobre esa selección aunque el foco esté en un paso que no está en ella (para actuar sobre un
    paso suelto, Esc primero). Ctrl/⌘ + C y Ctrl/⌘ + D actúan siempre sobre la selección, la haya armado el teclado o
    el ratón (con Mayús + clic el foco puede quedar en un paso recién sacado de ella); solo si no hay ninguna, sobre el
    paso enfocado. Si Supr borra pasos y el paso enfocado no está entre ellos (o el foco está en el lienzo, como
    después de Ctrl/⌘ + A), el foco no se mueve y la región viva dice cuántos se eliminaron («Se eliminaron 2 pasos
    seleccionados.», `canvas.selection.deleted`; lo hace `handleDeleteNodes`). Mayús + F10 y Alt + Mayús + flechas
    actúan sobre el paso enfocado, y borrar ese paso desde su menú no suelta la selección: el foco pasa al paso
    siguiente sin seleccionarlo. Cualquier otro cambio que deje otra selección (clic, recuadro, Esc, borrar un paso
    seleccionado, agregar, pegar) la olvida y regresa la regla de siempre. Un clic y Esc la sueltan siempre; los demás
    caminos los decide `useCanvasSelection.ts` comparando los pasos, así que un recuadro que deja justo los mismos
    pasos no la olvida. La raíz de un paso seleccionado lleva la descripción accesible «Seleccionado»
    (`nodes.shell.selected`, por `aria-describedby`); su nombre accesible no cambia. Sobre un paso enfocado, Mayús +
    Espacio ya no enciende la mano temporal; Espacio solo, sí. La ayuda («Atajos y gestos») dice esta regla en el
    gesto «Seleccionar varios pasos».
- **Paso de filtros («Filtro interactivo», tipo `controls`).** El cuerpo es `ControlsNode.tsx` con dos vistas:
  «Usar filtros» (`controls/FilterBar.tsx`, la barra) y «Configurar» (`controls/FilterEditor.tsx`). Cada
  control está en `controls/widgets/`. Lo que se guarda y el SQL que resulta se deciden en
  `src/lib/filterControls/` (biblioteca pura, sin React ni catálogo; sus pruebas pasan cada valor por el
  ejecutor real). Las opciones de las listas y los límites de los rangos salen de consultas de solo lectura
  sobre el resultado del paso anterior (`controls/useColumnProfile.ts`); los cambios se aplican una vez por
  gesto y de uno en uno (`controls/useFilterExecution.ts`). Los campos extra de cada control (`label`,
  `widget`, `allLabel`, `suffix`, `onValue`, `caseInsensitive`) viajan dentro del objeto guardado; el tipo
  está en `src/lib/filterControls/types.ts`, no en `src/types`.
  Un campo `type=number` o `type=date` a medias («40e», «-», día y mes sin año) llega con valor vacío y
  `validity.badInput`; no se confunde con borrar (`NumberFilter`, `RangeFilter` y `DateRangeFilter`). Se avisa
  («El número está sin terminar…», `issues.unfinishedNumber` y `unfinishedDate`), no queda nada pendiente (ni
  temporizador ni confirmación al desmontar), el otro lado de un rango espera a que ambos estén terminados y queda el
  último filtro aplicado: borrar el año de una fecha ya no ensancha el rango. El aviso se baja si el valor guardado
  cambia desde fuera (deshacer, «Quitar filtros»).
- **Gráficas.** `ChartNode.tsx` dibuja con Observable Plot. Los 19 tipos directos (`DIRECT_CHART_IDS` en
  `chartSettings.ts`) se dibujan con `chart/program/`: `generateChartProgram` arma un programa y `renderDirectChart`
  lo interpreta en la página. El aspecto de esos tipos se cambia en `program/emit/*`, no en `chartTypes/*`. Los
  demás tipos siguen en `chartTypes/*.ts`
  (`BarCharts`, `LineAreaCharts`, `ScatterCharts`, `DistribCharts`, `SpecialCharts`) y las utilidades
  comunes en `chartUtils.ts`. `chartTheme.ts` (en la misma carpeta) reúne el color de las marcas sin serie, las tintas, los tamaños de letra y
  los rellenos de mapa. Los esquemas de color que Plot elige solo (`blues`, `greens`, `PiYG` y la paleta
  categórica de las demás gráficas) **no** están ahí: siguen como literales o en `chartTypes/*`. Su
  `categoricalDefault` se usa para el mapa de árbol y para elegir la letra legible sobre cada rectángulo. El catálogo de tipos está en `src/lib/chartCatalog.ts`.
- **Íconos y fichas de tipo de gráfica (pestaña «Tipo» de «Crear gráfica»).** Cada tipo del catálogo
  (`iconName` en `src/lib/chartCatalog.ts`) tiene su propio ícono en `src/components/charts/picker/chart-icons-filled.tsx`:
  dibujos rellenos en dos tonos de un mismo color, copiados tal cual de los aprobados por el dueño (uno por tipo; el
  comentario de cada componente dice de qué archivo). Los dibujos solo pintan con `var(--vt-chart-icon-strong)` y
  `var(--vt-chart-icon-soft)`; nunca llevan un color propio. La ficha decide los colores: `src/styles/a11y.css` le
  da al ícono los grises `--vt-chart-icon-idle-strong`/`-idle-soft` mientras nadie la toca (y en la ficha que no se
  puede elegir), y los deja en color con el puntero, el foco de teclado o elegida. Variables que la hoja de un
  proyecto puede cambiar (en `tokens.css`): `--vt-chart-icon-strong` (tono fuerte, por defecto `--vt-accent-strong`),
  `--vt-chart-icon-soft` (`#5aaea3`), `--vt-chart-icon-idle-strong` (`#64748b`), `--vt-chart-icon-idle-soft`
  (`#94a3b8`), `--vt-chart-tile-border` (`#e2e8f0`, borde de la ficha sin tocar) y `--vt-chart-tile-selected-bg`
  (`#f0fdfa`, tinte de la elegida); además usa `--vt-surface`, `--vt-ink-subtle`, `--vt-ink-secondary`,
  `--vt-accent-strong` y `--vt-accent-ink`. Ese aspecto («gris hasta elegir») sobrescribe los colores de las reglas
  `.chart-type-btn` de `globals.css` (protegido, sin editarlo) por decisión del dueño del 2026-12-10; la geometría
  de la ficha sigue saliendo de `globals.css`, salvo que el nombre en negritas de la elegida puede pasar a dos
  renglones y alargar su fila si la cuadrícula mide 236 px o menos (ver el registro de zonas). `src/styles/chartTypeTile.test.ts` fija las variables y las reglas,
  y `chart-icons-filled.test.tsx` que cada tipo tenga su ícono, que los dibujos solo usen esas dos variables y que
  cada tipo dibuje exactamente su archivo aprobado de `src/components/charts/picker/__fixtures__/aprobados/<id>.svg`
  (y ningún otro ícono lo haga). Si el dueño aprueba un dibujo nuevo, cambia el componente y ese archivo juntos.
- **«Crear gráfica» es el paso del catálogo** (pestañas «Tipo», «Datos», «Opciones» con Título, Pie y «Ajustes de la
  gráfica», y «Código»). Su pestaña «Código» usa la tarjeta (ahora la dibuja `chart/ChartCodeCard.tsx`,
  que comparte con «Crear gráfica desde código»; el marcado no cambia), pero el código ya no corre en la
  página: una gráfica con `customEnabled` y código guardado la dibuja el sandbox (ver abajo) en el editor y en
  presentación. «Ejecutar» (o Ctrl/⌘ + Intro) con el texto cambiado guarda el código, activa el modo código y dibuja en un sandbox
  limpio (con el modo código apagado y el texto sin tocar no hace nada); nunca convierte el código en una gráfica del catálogo. Elegir un tipo en «Tipo» apaga el modo código sin
  borrar el código; cambiar tipo, columnas o textos nunca reescribe `customCode`.
- **«Ajustes de la gráfica» (`chart/ChartSettingsFields.tsx`, en «Opciones», entre «Pie de la gráfica» y «← Datos»).**
  Solo aparecen con el modo código apagado, con un tipo directo listo para dibujar y si al tipo le aplica al menos
  uno; los demás tipos y el modo código siguen con «Título» y «Pie» solamente. Los ajustes son cinco, cada uno un
  `<select>` nativo (el último, una casilla) cuya primera opción es «Automático»: «Etiquetas del eje X»
  (horizontales, en diagonal, verticales), «Orden» (de mayor a menor, de menor a mayor), el valor de cada barra,
  punto o celda (suma, promedio, mediana, mínimo, máximo), «Cuadrícula» (mostrar, ocultar) y «Mostrar los valores».
  Qué tipo recibe cada uno lo decide `applicableSettings` en `chartSettings.ts` (la tabla está en la prueba
  `chartSettings.test.ts`): etiquetas en barras verticales, agrupadas y apiladas, comparación de puntos, caja,
  panel y mapa de calor; orden en barras verticales, horizontales y apiladas y en comparación de puntos; valor
  en las barras, la comparación de puntos y el mapa de calor (este solo con columna de valor); cuadrícula en todos
  menos la cuadrícula cartográfica; mostrar valores en barras sin color, agrupadas, comparación de puntos y
  cuadrícula cartográfica (esta lo trae encendido). **«Automático» deja el aspecto de siempre**, incluidas sus
  rarezas (cifras abreviadas en ejes de categorías, orden de las barras apiladas…), y **no se escribe nada
  hasta que la persona cambia un ajuste**: nunca al montar ni al abrir el paso. Cada cambio es un solo parche
  `updateChartConfig({ chartSettings })`; al volver todo a automático (o al valor de siempre) la clave se borra.
  `chartSettings` es una lista blanca (`readChartSettings` descarta lo desconocido), sobrevive a guardar, copiar
  y compartir, y sobrevive a cambiar de tipo: un ajuste que el nuevo tipo no usa se ignora y se oculta, pero no se borra.
- **Pestaña «Código»: el código exacto de la gráfica (`chart/ChartCodePanel.tsx`).** Con el modo código apagado
  muestra, para los 19 tipos directos, el código limpio de la gráfica con las columnas, los ajustes y las filas del
  momento. **Es una sola expresión `Plot.plot({…})`**, el estándar aprobado: `generateChartCode` toma el programa
  (`generateChartProgram`), evalúa cada ajuste automático con las funciones de la página sobre las filas y lo escribe
  como texto (`clean/`). **Orden de las claves del objeto**, cada una solo si aplica: `width`, `height` (escritas como
  `width,` y `height,`, sin `Math.max`), `margin` o los cuatro márgenes, `style` (`{ fontSize: "10px" }`), `grid`,
  `fx`, `x`, `y`, `color` y `marks`; sin `title`, `subtitle` ni `caption`, porque el nodo dibuja su título y su pie
  fuera de la gráfica. Dentro de cada una, el orden de siempre de `emit/*.ts`; las marcas van en el orden de siempre
  (la principal, las etiquetas, el tip y la línea base). **Los valores están a la vista:** el nombre de cada columna es
  una cadena (`x: "producto"`), los márgenes, el giro y la leyenda son números o booleanos, y lo que es el valor por
  defecto de Plot o no tiene efecto no se imprime. No quedan funciones auxiliares ni llamadas a ellas: cada una se
  volvió un literal, una clave ausente o una expresión corta elegida al generar (formato de números o fechas, `orden`,
  etiquetas del eje en función de `width`). **A lo más dos líneas `const` antes de `Plot.plot`**, con estos nombres y en
  este orden: `filas` (la conversión de fechas o la de categorías a texto), `puntos` (los puntos de la comparación de
  puntos), `celdas` (las celdas del cartograma, solo cuando no se limita a renombrar columnas) y `orden` (el orden
  `d3.groupSort` de la categoría). Sin ninguna es una sola expresión. **El texto se genera con las filas y nunca
  depende del tamaño:** si con las filas del momento las etiquetas del eje X no caben todas a 340 px, su espaciado se
  imprime como una línea `ticks` que depende de `width` y de las categorías que llegan; si caben todas, no se imprime
  ninguna línea `ticks` y Plot pone una etiqueta por categoría. Así el mismo texto vale de 340 px en adelante y no
  cambia al redimensionar. Los datos nunca aparecen en el código. Si la configuración no es válida con esas filas (por
  ejemplo, un cartograma cuya columna de valor no trae números), la pestaña muestra el mensaje de la página en lugar
  del código; sin filas todavía, el cartograma muestra su texto genérico. **Generar el texto nunca rompe el paso:**
  `generateChartCode` no lanza errores; si algo falla al generar (que no sea el mensaje de la página), la pestaña
  muestra «No se pudo generar el código de esta gráfica con estos datos.» (`charts.code.generationFailed`) y la gráfica
  se sigue dibujando. **El texto solo se genera mientras «Código» está abierta** y el paso no está en presentación: con
  la pestaña cerrada no se llama a `generateChartCode` ni se prepara la segunda copia de las filas. Al abrir la
  pestaña el editor ya trae el texto, nunca aparece vacío primero. **El borrador sigue a los datos y a los ajustes
  mientras nadie lo edite:** si el texto es el que se generó (o está en blanco), un cambio de ajuste, columna, tipo o
  de filas lo reemplaza por el código nuevo; un cambio de tamaño nunca lo toca y un borrador editado nunca se
  reemplaza en silencio. Un borrador editado sobrevive a cerrar y abrir la pestaña; uno sin tocar muestra al volver el
  texto de ese momento. Al cambiar de modo, o cuando `customCode` cambia desde fuera (deshacer, rehacer), el borrador
  se vuelve la base. Nada de esto escribe en la configuración: montar el paso, abrir o cerrar la pestaña y refrescar
  los datos nunca llaman a `updateNodeConfig`. **«Ejecutar» (o Ctrl/⌘ + Intro)
  con el modo código apagado y el texto idéntico al generado no hace nada:** no escribe en la configuración, la gráfica
  sigue siendo la del catálogo y sigue a los datos, al tamaño y a los ajustes. Si el texto difiere en un solo carácter,
  guarda `customCode`, activa el modo código y dibuja en el sandbox; con el modo código encendido «Ejecutar» siempre
  guarda. El botón se ve y se activa igual en todos los casos. Si hay código guardado distinto del borrador, aparece
  «Recuperar el código guardado»: pone el código guardado en el editor, **no escribe nada** (hay que pulsar
  «Ejecutar») y pasa el foco al editor. Mientras el modo código está encendido los ajustes están ocultos y la pestaña
  muestra el código guardado (que ya no se regenera). **El editor no parte las líneas** (`wrap="off"`): cada línea
  queda entera y las largas se desplazan a lo ancho con la barra delgada de la app (`subtle-scrollbar`); la altura
  sigue al texto (nunca menos de 260 px) y le suma el grosor de esa barra, para que no tape la última línea. El
  impresor escribe a 80 columnas y, si una línea pasaría de 120 caracteres, la parte solo en los puntos que marca
  `specialise.ts` (las dos ramas de un ternario, antes de `.format` o `.filter(` de una cadena, los elementos de
  `orden` y las propiedades de `puntos`); fuera de esos puntos no la toca, así que alguna línea queda entre 121 y 161
  caracteres. Si el paso no está listo muestra el mensaje de «faltan columnas»; sin marcas, «no hay marcas».
  **Código guardado con la forma larga antigua:** no se convierte (ver «Fechas y rarezas aceptadas»).
- **Fechas y rarezas aceptadas.** El catálogo usa los datos tal como los manda el servidor: solo el texto exacto de
  `Date.toJSON()` en una columna DATE o TIMESTAMP pasa a `Date`, y no se toca ninguna columna numérica
  (`prepareRows(filas, columnas, { temporalText: "canonical" })`); cualquier otro texto, número o `bigint` se queda
  como llegó, que es lo que dibujaba el catálogo antes. Esa es la página y no cambió. **El código limpio está escrito
  para las filas que recibe todo código en el marco** («lenient»: fechas ISO como `Date` y números como número), y sus
  cifras (márgenes, giro, formatos) se calculan con las filas de la página («canonical»), así que son las que dibujó el
  catálogo. Las líneas de datos (la conversión de fechas) se deciden con las filas «lenient». Por eso el mismo texto es
  exacto tras «Ejecutar» y al pegarlo en «Crear gráfica desde código», sin marca alguna. «Crear gráfica desde código»
  recibe siempre la conversión de siempre (su contrato de datos). **Código guardado con la forma larga antigua:** no se
  convierte; sigue siendo texto guardado, con sus auxiliares, y el marco lo corre igual. Si termina con
  `comoEnCrearGrafica` (lo generó el catálogo) recibe los datos como la página («canonical»); cualquier otro código
  recibe la conversión de siempre (`temporalTextForSavedCode`, que solo existe para esto). Con el modo código apagado, la
  pestaña muestra el texto limpio nuevo, y «Recuperar el código guardado» trae de vuelta el largo.
  **Diferencias aceptadas del código limpio en el marco** (solo se ven ahí; la página no cambia y los goldens no se
  regraban por ellas):
  - **E1, tamaño de la leyenda.** Una leyenda de muestras de color sale con la leyenda estándar de Plot (etiquetas de
    10 px en lugar de 9, cuadros de 15 px en lugar de 10), porque las reglas compactas las inserta
    `comoEnCrearGrafica` y Plot no tiene opción para ellas. Afecta a 136 de los 356 casos de la matriz.
  - **E2, papel y tinta.** En el marco la gráfica va sobre el papel del marco (`#fafaf9`) y su color de texto, no sobre
    blanco con `#1a1a2e`. Todo código y todas las recetas de la casa ya se ven así. El papel y la tinta los pone el
    marco en su propio documento, no en la gráfica, así que la suite compara el estilo de la raíz de la gráfica tal
    como sale (un estilo equivocado en el código se ve como diferencia) y no toca `public/chart-sandbox/**`.
  - **E3, filas que no son como las del servidor.** Si una columna que usa la gráfica guarda números escritos como texto
    (UNION, ENUM, un paso de JavaScript), o texto de fecha que no es de `Date.toJSON()` y se usa como categoría, el marco
    la lee como números o fechas y la página la dibuja como llegó. Son 14 de los 43 casos con forma de paso de
    JavaScript; sus ids están listados como diferencias esperadas en la prueba, así que una diferencia nueva la hace
    fallar.
  - **E4, marcos menores de 340 × 220: no ocurre en la app.** La página nunca dibuja por debajo de 340 × 220 y el texto
    imprime `width,` y `height,` sin `Math.max`, así que en un marco más chico dibujaría con el tamaño del marco. Pero un
    paso de gráfica mide al menos 640 × 420 (`MIN_NODE_WIDTH.chart` en `InfiniteCanvas.tsx`,
    `getBaseCanvasNodeHeight("chart")` en `canvasLayout.ts`), así que el código recibe como mínimo 338 × 342 (medido en
    Chrome con la fase `codigo` de `graficas.mjs`). Las pruebas por debajo del mínimo quedan como registro del
    comportamiento.
  - **E5, el texto editado conserva sus cifras.** Cuando el texto se edita o se pega en otro lado ya es de la persona. Se
    quedan como se generaron los márgenes, el giro, la elección de formato de números o fechas, la leyenda, la escala
    logarítmica, la escala de color del cartograma, el espaciado de las etiquetas por texto, la forma de las líneas de
    datos (qué filtros se imprimen y la forma de convertir fechas) y si hay o no línea `ticks`. Siguen solas a los
    datos el orden de las categorías y los datos. Qué etiquetas del eje X se aclaran sigue a los datos y al ancho solo
    cuando el texto tiene línea `ticks`: un texto generado cuando todas las etiquetas cabían no la tiene y, si después
    llegan muchas más categorías, las dibuja todas (como los márgenes y el giro, se queda como se generó). Las dos
    conversiones de fechas siempre llevan guarda, para que un vacío que llegue después no rompa la gráfica.
  - Además, **«Ejecutar» sin cambiar el texto no hace nada** (ver «Pestaña «Código»»), así que estas cifras fijas solo
    aplican al texto editado o pegado.

  Rarezas aceptadas, cada una fijada por una prueba en `goldens/jsStepShapes.test.tsx`: los tipos temporales (y el mapa
  de calor) siguen pidiendo etiquetas del eje X espaciadas sea cual sea el tipo de la columna: DATE o TIMESTAMP con
  texto que no es de `Date.toJSON()`, o un tipo que parece numérico (UNION, ENUM, escrito a mano) con texto; con
  números o fechas reales no hacen nada. Y cuando su X también es el color o el eje Y, la leyenda, el margen y las
  etiquetas de Y se deciden con el texto que llegó, no con las fechas. Una
  comparación de puntos sin puntos titula su leyenda «grupo»; un objeto `Date` (o un número) en una columna tipada DATE o
  TIMESTAMP, en cualquier papel (categoría, color, etiqueta, grupo…), se dibuja como texto `Date.toJSON()` en lugar de
  como fecha, y esa columna activa el aviso «date-column-categories» (no se puede distinguir de una fecha hecha a partir
  del texto del servidor, y el servidor tipa los `Date` de un paso de JavaScript como VARCHAR, no como DATE ni TIMESTAMP,
  así que solo una columna tipada a mano lo produce; con mezclas de `Date`, texto o fechas inválidas el dibujo puede
  cambiar o dejar de fallar como fallaba); y una leyenda de muestras de color en un enjambre cuya columna
  de color tiene un tipo que parece numérico pero guarda texto o booleanos recibe también las reglas compactas de la
  leyenda en la página (solo cambia ese `<style>`), porque la última línea del código de la página siempre las agrega.
- **Los 7 tipos que calculan antes de dibujar** (cascada, waffle, mapa de árbol, sankey, coropleta mundial, mapa
  de puntos y mapa de picos), más `pie`, `arc-map` y la rama por defecto, **no se convierten en código**: su
  pestaña «Código» muestra el aviso «Este tipo de gráfica todavía no se puede convertir en código.» y la pista de
  agregar un paso «Crear gráfica desde código»; no hay editor. Siguen dibujándose con `chartTypes/*` y no tienen
  «Ajustes de la gráfica».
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
  el editor, que crece con el contenido); debajo, solo cuando aplican y en este orden, el aviso de filas recortadas, el
  de error de sintaxis (con «Cerca de la línea N del código.» cuando el marco no da la línea: `chart/syntaxErrorLine.ts`
  analiza el texto con la gramática de `@codemirror/lang-javascript`, que se carga solo ante un error de sintaxis), la
  lista «Notas sobre el código» y el recuadro de avisos de Plot (antes iba encima de la gráfica y le quitaba alto al
  marco, que volvía a correr el código). La lista junta hasta tres notas (`MAX_HEADER_NOTES`), ordenadas por
  `orderCodeStepNotes` (`chart/codeHeader.ts`; el estándar está en `docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md`): un nombre
  del paso declarado en el código (regla 3, `checkCodeText`), medidas inválidas en el dibujo (apagada:
  `SHOW_INVALID_MEASURES_NOTE`), columnas de «Filas» que no llegan, código dentro de un comentario `//` (regla 4),
  tipos que no coinciden, columnas leídas que faltan en «Filas» y, al final, una gráfica reducida a menos del 75 %
  (`frameNotes`, con el dato `reduccion` del marco). Nunca detienen el dibujo. Cuando hay notas o avisos, un renglón
  delgado arriba de la tarjeta dice cuántos («2 notas», a la izquierda; el recuadro de avisos cuenta como una) y ese
  botón baja la columna hasta la lista, o hasta el recuadro si no hay notas. El código sin encabezado (sin el renglón
  «// Filas:») no muestra ninguna nota mientras `SHOW_MISSING_FILAS_NOTE` (en `chart/codeHeader.ts`) sea `false`.
  En ese mismo renglón, a la derecha, el enlace «Estructura del código» (`chart/CodeStructureHelp.tsx`; se quita con
  `SHOW_CODE_STRUCTURE_HELP = false`) abre una ayuda de una pantalla; la pestaña «Código» de «Crear gráfica» no lo
  tiene. Sin notas y sin la ayuda, el renglón no aparece. La tarjeta es la misma de la pestaña «Código», sin nada
  agregado en su título. No tiene botón para ocultarla ni lista de columnas. A la derecha va la gráfica. **Se actualiza al escribir:** 700 ms después de la última tecla
  (`CODE_STEP_LIVE_DELAY_MS`) guarda el borrador (`customCode`, una sola escritura, nunca `variant`) y el sandbox
  redibuja en el mismo documento; si la gráfica estaba detenida (en pausa, tiempo agotado o entorno), además pide
  un sandbox limpio. «Ejecutar» y Ctrl/⌘ + Intro guardan al momento y siempre piden un sandbox limpio; salir del
  editor o cerrar el paso guarda lo pendiente. Sin código guardado muestra
  como inicio dos renglones de encabezado del estándar (`// Forma: Columnas` y `// Filas:` con las columnas y los
  tipos del paso anterior; `buildCodeStepStarterWithHeader`) y debajo, sin cambios, el código limpio de una barra
  vertical hecha con las filas del paso anterior (`buildCodeStepStarter(columnas, filas)` prepara las dos versiones de
  las filas y llama a `generateChartCode` con las filas y un encabezado de dos líneas de comentario, «Gráfica con
  Observable Plot o con d3.» y «Usa datos, width y height.»; elige columnas como una barra nueva del catálogo y devuelve
  `""` si el resultado no es código, también si la generación falla). Es una sola expresión `Plot.plot({…})` con
  márgenes, giro y formatos calculados con esas filas; sin filas usa las columnas del paso anterior con márgenes y
  formatos genéricos. Los nombres de respaldo solo cubren la columna que falta: `categoria` para X cuando no hay
  columnas (sin paso anterior o un paso sin columnas), y `valor` para Y cuando no hay otra columna además de la de X,
  así que un paso anterior con una sola columna la usa en X y recibe `valor` en Y. El borrador sigue
  al inicio mientras no haya nada guardado y no lo hayas editado; en cuanto se guarda algo, el inicio deja de usarse y
  ya no se calcula (con código guardado no se llama a `buildCodeStepStarter`). **El paso espera las filas del paso
  anterior** (`codeChartInputState`: `none`, `ready`, `loading`, `missing`, `error`, leído solo del paso inmediato):
  mientras ese paso corre sin resultado, no ha corrido (también si falló uno de más arriba) o falló, no manda nada
  nuevo al marco. El marco se queda montado con las filas de la última vez que el paso anterior estuvo listo (no se
  recarga en cada filtro, una gráfica detenida no vuelve a correr sola); a los 1.5 s (`INPUT_NOTICE_DELAY_MS`), en el
  acto si falló o si todavía no había vista, sale en el lugar de «sin datos» una caja con `role="status"`: «Esperando
  las filas del paso anterior…», «El paso anterior todavía no tiene filas…» o «El paso anterior falló…» (en
  presentación, «Sin datos» con un texto que no pide ejecutar). La caja que salió por un fallo no se va mientras el
  paso anterior vuelve a correr: cambia al texto de espera, sin dejar ver antes el dibujo viejo. La vista queda debajo con `invisible`, nunca con
  `display: none` (el marco mediría 0 × 0 y volvería a dibujar). Bajo la caja no se muestran el error de sintaxis, los
  avisos ni las notas del marco; las notas del código sí. Con el paso anterior listo y cero filas, y con código
  guardado, dibuja con `datos = []` (la regla 1 del estándar pide que el código lo aguante); sin paso anterior también,
  por si el código trae sus propios datos; sin código guardado y sin filas muestra «Conecta este paso…» en lugar de
  la gráfica.
  No hay claves de almacenamiento nuevas: usa las mismas `vt-ui:chart-run:<id>` y `vt-ui:chart-sandbox-quarantine`.
- **Autollenado, margen inferior y avisos en las gráficas.** Las columnas que el autollenado elige deben estar en la
  lista del selector de su campo: `keepSelectableDefaults` (`chartFields.ts`) las quita del autollenado y
  `ChartNode.tsx` lo aplica solo a campos vacíos (lo ya puesto, por ejemplo por el asistente, no se toca); si la única
  columna disponible no sirve al selector, el campo queda vacío («Elegir…»). El margen inferior por etiquetas largas
  nunca pasa de la mitad de la altura del gráfico (`getMarginBottomForLabels(labels, giro, plotHeight)`; sin altura,
  el tope fijo `MAX_MARGIN_BOTTOM` = 400), para que el área de trazado no sea negativa. Límite conocido: la ruta
  directa del código inicial (`margenParaEtiquetas` en `program/helpers/intrinsics.ts`) no conoce la altura y solo
  usa el tope de 400, así que con textos larguísimos en X (la receta «calendario») el código inicial de «Crear
  gráfica desde código» todavía puede dibujar `rect` de alto negativo (comprobado en la app: 12 errores en la
  consola del marco, con alto −78 en lugar de −6110). El paso de código usa su propio aviso genérico para un aviso
  técnico de Plot (`charts.warnings.otherCode`: «Revisa en el código las columnas que usa», sin la pestaña «Datos»,
  que ese paso no tiene; `describePlotWarnings(..., fromCode)`). Al salir del editor del paso de código con un
  cambio todavía pendiente (`handleBlur`) se reinicia el dibujo si estaba detenido (ciclo sin fin), como lo hace el
  temporizador de escribir.
- **Vista compartida de una gráfica con código (`chart/CodeChartView.tsx`).** La usan la pestaña «Código» y el paso
  nuevo: la superficie del sandbox, los estados «Dibujando…», «Reiniciando…», la pausa con «Dibujar la gráfica», los
  errores (en el editor, el mensaje del motor y la línea, o «Cerca de la línea N» en un error de sintaxis sin línea;
  en presentación, solo el título) e «Intentar de nuevo».
  La gráfica anterior sigue a la vista mientras se dibuja la siguiente (`hasDrawing` del estado de
  `CodeChartSurface`). En el paso nuevo, un error de sintaxis deja el dibujo y se muestra junto al editor.
- **Gráficas con código: el sandbox.** El código nunca se ejecuta en la página de la app. Lo
  corre un documento aparte, `public/chart-sandbox/` (`index.html`, `runtime.js`, el bloque base de la casa
  `bloque-base.js` y las copias de `vendor/`), dentro de `<iframe sandbox="allow-scripts">`
  (`chart/sandbox/CodeChartSurface.tsx`). El iframe lleva **solo** `allow-scripts`: sin `allow-same-origin` el
  documento tiene un origen opaco y no puede leer el almacenamiento (donde vive la sesión), las cookies ni el DOM
  de la app; sin `allow-forms`, `allow-popups`, `allow-modals` ni `allow-top-navigation*` tampoco abre ventanas ni
  mueve la página. **Cómo se cierra.** El marco tiene su propia CSP: sin peticiones de red ordinarias (`fetch`,
  imágenes, hojas de estilo y scripts de otros sitios), sin formularios, sin workers y sin marcos por dirección.
  Las páginas de la app llevan una CSP con solo `frame-src 'self'`: solo admiten marcos de su propio origen, así que
  el marco no puede navegar (ni seguir un enlace) a otro sitio. El runtime borra `RTCPeerConnection`,
  `webkitRTCPeerConnection` y `RTCDataChannel` antes de correr cualquier código de una gráfica. El `<meta>` de
  `index.html` lleva en `script-src` el hash `sha256` de sus seis scripts y `'unsafe-eval'`, sin direcciones ni
  `'unsafe-inline'`. Así, en ese documento no corre ningún otro script en línea, tampoco en un marco hijo creado con
  `srcdoc` (hereda la política). Ese hijo solo puede correr copias de los mismos seis, y su runtime vuelve a borrar
  WebRTC. La cabecera de `next.config.ts` admite scripts en línea solo para `index.html`, y el `<meta>` los reduce a
  esos seis: el navegador aplica las dos políticas a la vez. El resto de la carpeta (las bibliotecas, una página de
  no encontrado) no corre ningún script. Hay una excepción, por mayúsculas: ver «Gráficas con código: lo que el
  sandbox no impide» en la sección 7. Los hashes no van en la cabecera, así que después de regenerar `index.html` no
  hay que reiniciar nada. No es una barrera completa: la misma nota de la sección 7 dice qué sale todavía.

  **Si el código intenta navegar a otro sitio:** en Chrome el marco termina en una página de error y el paso
  muestra el error del entorno con «Intentar de nuevo». En WebKit el marco también carga una página de error, así
  que, por el código, el paso muestra lo mismo (no se vio en la app). En Firefox la navegación simplemente no ocurre
  y la gráfica sigue a la vista.

  **Para quien escribe código de gráficas:** los atributos `on…` en línea, las direcciones `javascript:` y el texto
  de un `<script>` dentro de la gráfica no corren, y la app no avisa (solo la consola del marco). Usa
  `addEventListener` o `.on()` de d3.

  **Los seis scripts viajan en línea dentro de `index.html`:** WebKit (Safari) no hace coincidir `'self'` con nada
  bajo un origen opaco sobre http, así que con direcciones no carga ningún script. Sin direcciones tampoco puede
  cargarse un script de ningún sitio. `index.html` **se genera, no se edita**: ejecuta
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
  menos del 40 %, así que una gráfica mucho más grande que su marco se desplaza. Antes de medir fija el ancho de
  `#grafica` al ancho del marco y lo deja mientras está reducida (el texto no se reacomoda: el lado que sobra queda
  vacío), y si después de reducir el documento todavía se desplaza baja el factor en proporción, a lo más dos veces.
  La respuesta «dibujada» lleva dos números: `reduccion` (el factor aplicado, de 0.4 a 1) y `medidasInvalidas` (los
  elementos SVG con una medida `NaN`, `Infinity` o un ancho, alto o radio negativo, contados en los primeros 5,000
  elementos, hasta 1,000). La página los acepta solo en ese rango (`parseSandboxMessage`), los muestra como texto y
  nunca los pasa al informe del asistente. Cada ejecución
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
- **Gráficas: módulos y red de seguridad.** `chart/chartSettings.ts` (ajustes: tipos, lista blanca,
  `applicableSettings`, `withSetting`, `resolveSettings`). `chart/program/`: `ast.ts` y `build.ts` (el árbol del
  programa), `fieldNames.ts` (los nombres de las columnas), `generate.ts` (`generateChartProgram`, que arma el
  programa, y `generateChartCode`, que da el texto limpio), `emit/{common,bars,series,points,grids}.ts` (las marcas de
  cada tipo; aquí se cambia el aspecto), `interpret.ts` (lo corre en la página con una lista cerrada de funciones de
  Plot, `Math.max` y las auxiliares; nunca analiza texto), `renderDirectChart.ts` (la ruta de la página) y
  `helpers/` (`catalog.ts`, solo la lista de nombres `HELPER_NAMES`, e `intrinsics.ts`, las auxiliares en TypeScript
  que usa la página; ninguna llega al texto impreso). **El texto limpio vive en `chart/program/clean/`:**
  `cleanAst.ts` (el árbol del texto y sus constructores, con los puntos donde una línea larga puede partirse),
  `resolve.ts` (`resolveChartProgram`: toma el programa y evalúa cada ajuste automático con las mismas funciones de
  la página sobre las filas, sin tamaño), `specialise.ts` (las expresiones cortas que reemplazan a cada auxiliar:
  formatos, fechas, orden, puntos, celdas, etiquetas del eje), `tidy.ts` (reglas que quitan los valores por defecto de
  Plot y las claves sin efecto, como `strokeWidth: 1` en las marcas que no tienen grosor propio, y fijan el orden de
  las claves de `Plot.plot` y de los ejes `fx`, `x` e `y`) y `printClean.ts` (lo escribe como texto a 80 columnas y parte las líneas de
  más de 120 en los puntos marcados). `generateChartCode` es `resolveChartProgram` → `tidyChart` → `printCleanChart`,
  dentro de un `try`: el mensaje de la página da `setup` y cualquier otro error da `failed`. El programa ya no lleva
  encabezado ni comentarios por sección, y no queda ningún texto `charts.codegen.*` en el catálogo. **Se borraron** el
  impresor largo (`print.ts` y su prueba), el JavaScript de las auxiliares (`helpers/sources.ts`), la prueba que
  comparaba las dos versiones de cada auxiliar (`helpers/parity.test.ts`) y `program/examples.test.ts`; **se quedan**
  `temporalTextForSavedCode` y el código largo para las gráficas guardadas con el código antiguo (ver «Pestaña
  «Código»»). Ningún archivo que no sea prueba bajo `chart/` puede contener `eval`, `new Function` ni
  `AsyncFunction` (lo revisa `sandbox/noInPageCode.test.ts`); solo las pruebas compilan texto, por ejemplo
  `clean/specialise.test.ts`, que compila cada expresión impresa para compararla con la función que reemplaza.
  **Red de seguridad, para que ningún tipo cambie de aspecto sin querer:** (1) los *goldens*, el marcado de cada
  tipo grabado con el dibujo anterior (`chart/goldens/`, `__goldens__/<tipo>.json`; la prueba `catalogGoldens.test.tsx`
  compara y nunca escribe). El texto limpio no cambia lo que dibuja la página: la página sigue dibujando con el
  programa, así que el código de «Código» nunca obliga a regrabarlos. Volver a grabarlos solo se hace con `VT_RECORD_GOLDENS=1` y **con la aprobación del dueño o de
  quien coordina el cambio**, revisando el diff (por ejemplo, tras actualizar Plot); nunca para que una prueba pase.
  (2) La suite de equivalencia (`program/equivalence/*.equivalence.test.ts`): corre el **texto limpio** por el
  `runtime.js` real, con las filas de «Crear gráfica desde código», y lo compara con la ruta de la página (también con
  cada ajuste). Antes de comparar, `normalizeCleanPair` (`goldens/normalizeMarkup.ts`) quita del lado de la página el
  `<style>` de la leyenda compacta (E1, `stripCompactLegend`) y de los dos lados `background: transparent`, que no
  dibuja nada (`stripSvgBackground`); el estilo de la raíz se compara tal como sale (ver E2 en «Fechas y rarezas
  aceptadas»). Pide el mismo texto a 340, 400 y 900 px, dibuja el caso de 60 etiquetas a 340, 400, 600, 900 y 1600 px
  y el de 60 etiquetas largas con vacíos (con y sin orden) a esos anchos y al ancho justo ±1. Incluye casos extra
  (orden con empates y vacíos, fechas como categoría, cartogramas cuya columna de valor se llama como un color o con
  celdas de exactamente 1000 y 10, filas sin la clave de la categoría, una columna DATE llamada `__proto__`, color con
  promedio y orden, y los 43 casos de pasos de JavaScript con los 14 de E3 como diferencias esperadas), la matriz de
  estrés (`stress.equivalence.test.ts`: datos con vacíos, nombres de columna raros, 60 categorías largas, fechas de 1
  a 4000 días; cada configuración también sin filas) y los datos que llegan después de generar el texto, entre ellos
  más categorías que las que se aclaraban al generar. (3) Textos exactos (`clean/examples.test.ts`, con `toBe`): el
  ejemplo de aceptación, un caso por tipo y los casos extra, entre ellos el inicio de «Crear gráfica desde código» con
  filas y sin paso anterior. (4) Forma y contenido prohibido (`clean/forbidden.test.ts`, con `cleanFormProblems` de
  `matrix.ts`): ningún texto lleva `function`, `return`, `=> {`, `background`, `Math.max(` ni el nombre de una
  auxiliar como palabra del código (se lee sin el interior de las cadenas, porque una columna puede llamarse así);
  hay una sola `Plot.plot(`, antes de ella solo hasta dos líneas `const filas|puntos|celdas|orden`, después nada, y
  comentarios solo arriba. Además ninguna línea pasa de 160 caracteres; la única excepción que admite la prueba es
  una línea de 161, siempre la misma y a lo más 12 veces, en textos de la matriz de estrés sin filas (la etiqueta de
  un porcentaje, cuyo formato no tiene dónde partirse). (5) Paridad de valores
  (`clean/specialise.test.ts`): cada expresión impresa (formatos, textos de celda, orden, etiquetas del eje, fechas)
  se compila y se compara con la función que reemplaza. (6) Código antiguo
  (`program/equivalence/legacy.equivalence.test.ts`): 22 textos largos guardados en `__fixtures__/legacy/` se dibujan
  en el marco y deben seguir siendo exactos, sin excepciones. (7) Pestaña y paso
  (`chart/ChartNode.test.tsx`, `chart/CodeChartStep.test.tsx`): el texto solo se genera con «Código» abierta y sin
  código guardado en el paso nuevo, un error al generar muestra el mensaje y no rompe el paso, el editor nunca se ve
  vacío al abrir, y nada escribe en la configuración sin una acción de la persona. (8)
  `dev-local/verificacion-chrome/graficas.mjs`, en un Chrome real sobre 24 pasos «Crear gráfica» de 760 × 520:
  `capturar` y `comparar` comparan la imagen y el marcado de cada gráfica entre dos versiones de la app; la fase
  `codigo` revisa la forma del texto de «Código» y que el editor no parta las líneas, comprueba que «Ejecutar» con el
  texto sin tocar no hace nada, agrega un salto de línea, pulsa «Ejecutar» y compara el marco con el marcado del
  catálogo con solo las diferencias aceptadas (E1, `background: transparent`, y en la raíz solo `color` y
  `background`); una vez mide el tamaño mínimo del paso. La fase `paso-codigo` revisa el inicio de «Crear gráfica
  desde código». Usa un Chrome sin interfaz porque el navegador integrado no carga los iframes aislados del sandbox;
  necesita el frontend y el backend locales en marcha.
  Las gráficas son zona segura: no hay entrada en la tabla de zonas protegidas.
- **Asistente de IA.** `AIPanel.tsx` se queda montado mientras el análisis está abierto (también oculto, minimizado
  o en modo enfoque o presentación); `CanvasApp.tsx` solo decide qué se ve (`open`, `minimized`) y la barra inferior
  muestra un punto cuando hay una respuesta en camino o sin ver, o una propuesta que espera permiso. La conversación vive solo en el estado de `AIPanel`:
  **nunca** se guarda en el navegador ni en el servidor, y se pierde al recargar, cerrar sesión o cambiar de
  espacio de trabajo. Guardarla es decisión del dueño del producto (hay computadoras compartidas). «Cerrar» y
  «Minimizar» la conservan; solo «Nueva conversación» la borra.
- **Permiso antes de actuar.** Cuando el asistente contesta con pasos (o con un cambio de código de una gráfica), el
  panel **no aplica nada**: dentro del mensaje del asistente aparece una tarjeta con un renglón por cambio («Agregar
  el paso «Agrupar y resumir», conectado a «ventas».», «Cambiar el código de la gráfica «Ventas por mes».»), el
  código de cada paso con código dentro de un `<details>` nativo **cerrado al llegar** (su `<summary>` dice «Ver el
  código del paso «Consulta SQL»»; al abrirlo, el código completo en una caja con desplazamiento; SQL, JavaScript,
  gráfica desde código; nunca se ejecuta ahí ni se lee como HTML), un aviso en el paso «JavaScript (avanzado)» (corre
  su código en el navegador con la sesión abierta) que queda siempre a la vista, fuera del `<details>`, y dos botones, «Permitir» y «Rechazar». Una tarjeta por respuesta, nunca dos esperando. Cómo funciona:
  - **El estado vive en el mensaje** (`proposal` en `ChatMessage` de `AIPanel.tsx`): `waiting`, `applying`, `allowed`,
    `rejected`, `dismissed` (la persona mandó otro mensaje), `outdated` (el lienzo cambió y ya no se puede aplicar tal
    cual) o `failed`. Nada en almacenes, en el navegador ni en `CanvasApp.tsx`. Ocultar o minimizar el panel no la toca.
  - **Qué dice la tarjeta y qué se comprueba** sale de `src/lib/aiProposal.ts`: `describeProposal` arma los renglones
    y una foto de lo que nombran (página del envío, pasos existentes, quién ocupaba cada entrada, código y entrada de
    cada gráfica a cambiar, tablas, fuente automática), y `checkProposal` la compara con el lienzo al pulsar
    «Permitir». Si ya no está la página, un paso, la gráfica, la tabla, si la gráfica dejó de ser desde código, o cambió una conexión o el código de la
    gráfica, o volvió (con Ctrl/⌘ + Z) un paso del plan que se había borrado mientras el asistente contestaba y que la
    tarjeta no nombra (`absentSteps`), la tarjeta pasa a «No se aplicó…» y no se aplica nada. Si solo cambió la página actual o la fuente a la
    que se conectarían los pasos nuevos, la propuesta sigue esperando y dice qué hacer («vuelve a esa página»,
    «selecciona «ventas» en el lienzo»).
  - **«Permitir»** llama a `onApplyPlan` con el mismo plan y por el mismo camino de siempre
    (`useAIPlanOrchestration`), con las notas de siempre debajo de la respuesta; se deshace con Ctrl/⌘ + Z como antes.
    Mientras aplica, el estado es «trabajando» y no se puede enviar. **«Rechazar»** no cambia nada. En los dos casos la
    tarjeta queda como un renglón discreto y el foco va al cuadro de mensaje.
  - **Lo que se ve y lo que se manda nunca afirma un cambio no hecho.** Mientras la propuesta espera (y mientras
    aplica) la burbuja dice primero «Todavía no cambié nada en tu análisis. Esto es lo que propongo:» (`notYet`),
    después el texto del asistente, después la lista con su encabezado («Si lo permites, haré este cambio:») y los
    botones. Si se rechaza, se descarta o ya no se puede aplicar, dice primero «Esto fue lo que propuse:»
    (`wasProposed`), después el texto del asistente y al final el renglón de siempre («Rechazaste…»). Permitida, queda
    como antes (texto, notas y «Permitiste…»), sin renglón fijo; fallida, también como antes. El texto del asistente
    nunca va solo, porque suele estar escrito como si el cambio ya estuviera hecho («Agregué…»). Si el normalizador
    quitó parte del plan, ese texto no se muestra mientras la propuesta no se aplica (la lista dice lo que se
    propone). Al historial que se manda, la respuesta del modelo solo vuelve cuando el plan se aplicó. Una propuesta rechazada, descartada, que ya no
    se podía aplicar o que falló viaja en el historial como un texto fijo («Propuse estos cambios en el análisis: …
    La persona los rechazó; no se cambió nada.», `ai.panel.proposal.history`), con la misma forma de petición
    (`role` y `content`). Si el normalizador quitó parte del plan (`unsupportedStep`, `replaceNotFound`,
    `replaceNeedsNewChart`, `replaceNoCode`), la primera línea tras «Permitir» es un resumen que sí es cierto
    (`summaryCreated` o `summaryReplaced`); si quitó todos los pasos, se ve `summaryNone`.
  - **Estado y anuncios.** `AIAssistantStatus` tiene `"waiting"`: la barra inferior describe el botón del asistente
    con «El asistente espera tu permiso para cambiar tu análisis.» y la barra minimizada dice «Espera tu permiso» (la
    barra minimizada pone el título y, debajo, el estado —«Pensando…», «Espera tu permiso», «Respuesta nueva»— en
    dos renglones, con un alto mínimo fijo de 37 px para que no salte al aparecer el estado). La
    llegada se anuncia con el anunciador del panel (`ai.panel.proposal.arrived` o `arrivedHidden`); el foco no se
    mueve a la tarjeta. Con teclado: Tab pasa por cada «Ver el código…» y, si está abierto, por su caja (que se
    desplaza con teclado); luego «Permitir» y «Rechazar»; Intro o Espacio los activan. No hay «permitir siempre» ni atajos.
- **Avisos veraces del plan.** Los avisos del asistente deben ser ciertos: toda omisión que `normalizeAIGraphPlan`
  hace en silencio (una conexión hacia un paso que no existe, un paso no soportado) deja una nota del catálogo en
  `warnings` (`ai.plan.edgeMissingSteps` se agrega una sola vez por plan, `noteEdgeMissingSteps` en `aiGraph.ts`) y,
  si el texto del modelo afirma más de lo aplicado, la nota debe estar en `overclaims` (`aiProposal.ts`), para que el
  primer renglón use el resumen factual y no «Agregué una consulta conectada». Las notas sobre «pasos existentes»
  (`ai.plan.unclearSource`) solo salen si la página tenía pasos antes del plan (`existingNodesOnPage` en
  `useAIPlanOrchestration.ts`).
- **El asistente y «Crear gráfica desde código».** El asistente puede poner ese paso y cambiar el código de uno que ya
  está, en el mismo paso, y debajo de su respuesta dice si la gráfica se dibujó. Cómo funciona, en el orden en que
  pasa:
  1. **Cómo llega en el plan** (`src/lib/aiGraph.ts`, `normalizeAIGraphPlan`). Un nodo del plan es una gráfica desde
     código cuando su configuración trae `variant: "code"` o `chartVariant: "code"`, o trae `customCode`. La
     configuración que sale es siempre `CODE_CHART_CONFIG` más, si los hay, `customCode` (se acepta también `code`;
     se le quitan las líneas en blanco del principio y del final, el resto queda como venía) y `title`. Sin código
     útil el paso se crea con su código inicial y avisa `codeChartNoCode`. Sobre el código el normalizador **solo
     avisa, nunca lo corrige**: más de 20 000 caracteres (`codeChartLong`), un `T.serie` leído sin `??` ni `||` detrás
     (`codeChartBareSerie`) y asignaciones a la paleta `T`, métodos que la cambian en su lugar o `Object.assign(T…`
     (`codeChartAssignsPalette`). Esas búsquedas ignoran comentarios, cadenas, plantillas y expresiones regulares.
     Un paso de consulta SQL que propone el asistente se limpia al final: se quitan los `;`, los espacios y los
     comentarios `--` del final (el paso envuelve la consulta en una subconsulta); si la consulta termina dentro de una
     cadena o de un comentario `/* */` no se toca, y si queda vacía se usa `SELECT * FROM input`.
  2. **Reemplazos.** Un nodo con `replaces` no crea un paso: cambia el código de una gráfica desde código que ya
     existe. `replaces` se resuelve contra el contexto de la petición, solo contra gráficas desde código, por su `ref`
     o su `nodeId` y sin importar mayúsculas (nada de coincidencias aproximadas). Si no se encuentra, o si dos nodos
     apuntan a la misma gráfica, el segundo se agrega como gráfica nueva y avisa `replaceNotFound`. Un reemplazo sin
     código se descarta entero (`replaceNoCode`). Si una conexión del plan termina EN un paso que otro nodo del plan reemplaza, ese reemplazo se cancela entero:
     el nodo de reemplazo se descarta, los nodos nuevos que solo servían para alimentar ese paso (todas sus conexiones
     de salida terminaban en él, directa o por otros nodos descartados) se descartan con sus conexiones, y se agrega
     un solo aviso `replaceNeedsNewChart` («…no cambié nada. Pídele que la haga como gráfica nueva.»). Una conexión que
     sale de un paso reemplazado hacia un nodo nuevo se conserva, como cualquier conexión desde un paso existente.
     El resumen del plan dice «Propuse un cambio al código de la gráfica.» cuando solo hubo reemplazos.
  3. **Qué hace el orquestador** (`src/hooks/useAIPlanOrchestration.ts`), solo cuando la persona pulsa «Permitir» en la
     tarjeta (ver «Permiso antes de actuar»), en este orden: crea los pasos nuevos
     (sin los reemplazos), los coloca con la regla de `canvasPlacement.ts` (`placeBlock`, ver «Dónde cae un paso
     nuevo») y los conecta (incluida la conexión automática al paso elegido); aplica cada
     reemplazo con `updateNodeConfig(id, { customCode, customEnabled: true, title? })` y pide con
     `requestCodeChartRerun` un sandbox limpio (el paso lo hace solo si su gráfica estaba detenida; si no, se redibuja
     por el cambio de código); corre `executeAll`; **da el foco** al paso que el plan marca (o al último) y lo muestra
     con `onRevealNode`, sin esperar los dibujos; completa los valores de las gráficas del catálogo; junta los pasos
     que fallaron; y por último espera el dibujo de cada gráfica desde código que recibió código, todas a la vez. Un
     reemplazo cuyo destino ya no existe, no es de esta página, no es gráfica desde código o llegó sin código se omite
     y avisa `replaceSkipped`. Si una gráfica no dibujó por un fallo que el código puede arreglar, **ese paso toma el
     foco**, para que la persona lo vea y el siguiente mensaje lleve su código (ver «Qué viaja al proveedor»).
  4. **Las notas** que se ven bajo la respuesta (`ai.plan` en `src/i18n/es/ai.ts`), en el orden en que se generan:
     - Del normalizador: `codeChartNoCode`, `codeChartLong`, `codeChartBareSerie`, `codeChartAssignsPalette`,
       `replaceNotFound`, `replaceNoCode`, `replaceNeedsNewChart` (lo que significan está arriba).
     - `replaceSkipped`: el reemplazo no se aplicó, el código quedó como estaba.
     - `codeChartReplaced`: «Cambié el código en el mismo paso. Para deshacerlo, haz clic en el lienzo y pulsa
       Ctrl+Z (⌘Z en Mac)», con la combinación según la plataforma. Es un solo `updateNodeConfig`, así que deshacer
       lo revierte; ver los límites abajo.
     - El veredicto del dibujo, una nota por gráfica con código, en el orden del plan: `codeChartDrawn` («La gráfica
       se dibujó»); `codeChartFailed` («La gráfica no se dibujó…» con el título del error, el mensaje del motor entre
       «», con los valores de las filas tapados y de hasta 300 caracteres, y la línea; invita a escribir «arréglala»);
       `codeChartFrameFailed` (lo mismo sin la invitación, para los errores `environment` y `data`, que reescribir el
       código no arregla); `codeChartPending` (no terminó de dibujarse en el plazo; hay que mirar el paso);
       `codeChartNoData` (el paso anterior no dio resultados, así que ni se espera el dibujo); `codeChartNotShown` (el
       paso no está a la vista: plegado o fuera del marco de la presentación).
  5. **Por qué la respuesta puede tardar unos segundos más.** El veredicto sale de
     `waitForCodeChartVerdict` (`chart/sandbox/codeChartReports.ts`). `CodeChartStep` avisa cada cambio de estado de su
     dibujo con `reportCodeChartState`, junto con el código con que se dibujó, y al desmontarse lo olvida. Un aviso
     cuenta cuando es de ese mismo código, es «dibujada» o «error» y sigue siendo el último durante 400 ms (si el
     paso anterior sigue ejecutándose, vuelve a esperar 400 ms cada vez hasta que termine o venzan los 9 s). Los plazos: **9 s en total**, el mismo para todas las
     gráficas del plan, y **1.5 s** si el paso no ha avisado nada (no está montado): entonces la nota es
     `codeChartNotShown`. Al vencer los 9 s, `codeChartPending`. Los avisos viven solo en memoria, por paso: no se
     guardan, no sobreviven a recargar y no pasan por ningún almacén.
- **Qué viaja al proveedor.** Con cada mensaje, la app manda al servidor (que lo reenvía al proveedor que eligió la
  cuenta) esto, y nada más: la conversación (con las notas del asistente; una propuesta que no se aplicó va como el
  texto fijo de `ai.panel.proposal.history`, nunca como la respuesta del modelo); los nombres de las tablas y de sus
  columnas con su tipo; el número de pasos; y, de cada paso de la página, su `ref`, tipo, estado, un resumen de una
  línea y los nombres de hasta 10 columnas de su resultado. **No viajan las filas de los datos.** Lo que se agrega
  cuando en la página hay gráficas desde código (`src/lib/aiCodeChartContext.ts`, armado en `AIPanel.tsx` al enviar)
  es el estado de dibujo de cada una y el código de una sola (abajo); ese código lleva lo que la persona o el modelo
  escribieron en él, incluidos los datos que haya pegado ahí:
  - En cada gráfica desde código: `kind: "code-chart"` y `drawState`, una línea: `drawn`, `drawn with warnings: …`
    (el primer aviso, hasta 200 caracteres; las dos con ` (no previous step: datos is empty)` cuando el paso no tiene
    paso anterior), `pending` (sin aviso, o el aviso es de otro código que el guardado), `pending: waiting for the
    rows of the previous step`, `pending: the previous step has no rows yet (…)`, `not drawn: the previous step
    failed` o `error <tipo>: <mensaje> (line N)` con el mensaje de hasta 300 caracteres. Mientras el paso anterior no
    está listo, el paso informa solo esa espera (`phase: "input"`): ningún redibujo del marco llega al asistente, así
    que «drawn» quiere decir dibujada con las filas reales. Los mensajes del motor pueden citar un
    valor de una fila, así que `maskEngineMessage` cambia por «…» toda parte que no esté en el código de la gráfica ni
    en el vocabulario del motor, y todo número. Una palabra con un dígito siempre se tapa, aunque el código la tenga,
    y si un fragmento entre comillas (`'…'`, `"…"` o `` `…` ``) contiene una palabra tapada, el fragmento entero entre
    las comillas pasa a «…». Los errores del marco usan un texto fijo.
  - Su resumen es `code chart: <título>` o, sin título, su primera línea de código, de hasta 80 caracteres.
  - **El código guardado de una sola gráfica**, hasta 6 000 caracteres; si se corta, termina con
    `// … cut: <n> more characters`. Cuál: la que está seleccionada si es gráfica con código; si no, la última que
    falló al dibujar; si no, la última de la página. Por eso la gráfica que falló toma el foco (arriba).
  - Del paso que alimenta una gráfica desde código, hasta 40 nombres de columna en lugar de 10.
  
  Un mensaje ordinario, sin gráficas desde código en la página, no lleva nada nuevo de la página: los mismos datos
  de antes. Lo que cambió en el servidor es el texto fijo de instrucciones (406 caracteres más, la misma herramienta)
  y, cuando se habla de gráficas, una guía (ver «¿Dónde cambio…?»); eso no son datos de la persona. `AIPanel` sabe qué paso está seleccionado sin volver a
  dibujarse: un componente que no pinta nada (`SelectedStepTracker`) se suscribe a la selección y la deja en una
  referencia que se lee al enviar; el panel sigue sin suscribirse a ella. El aviso de privacidad de «Configurar
  asistente» (`ai.settings.privacy`) ya menciona el código de la gráfica.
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
  (`openHelp`, `closeHelp`) en `src/lib/helpState.ts`; los componentes en `src/components/help/`. La ayuda también
  explica el asistente: el sexto de «Primeros pasos» (`STEP_IDS`), el bloque «Con el asistente» de «Tipos de paso»
  (`getAssistantConcepts`: la tarjeta de permiso y el aviso del paso JavaScript), la sección «En el asistente» de
  «Atajos» y tres de las diez preguntas frecuentes (`FAQ_IDS`). El panel de estilo va en «Para ordenar tu trabajo»
  (`getExtraConcepts`), no en «Con el asistente», y se describe como todavía sin controles. Las teclas del cuadro de
  mensaje del asistente (Intro envía, Mayús + Intro agrega una línea) viven en `ASSISTANT_SHORTCUTS` de
  `src/lib/shortcutsCatalog.ts`, junto a las demás; las maneja `handleKeyDown` de `AIPanel.tsx`, y ninguna prueba une
  las dos, así que se cambian juntas. `src/lib/helpContent.test.ts` comprueba que la ayuda cite con su texto exacto
  los botones del asistente y de «Configurar asistente» (`ai.panel.proposal.allow` y `reject`, `ai.settings.test` y
  `save`, `toolbar.aiAssistant`, `toolbar.stylePanel`) y «Cargar datos de ejemplo», y falla si menciona un catálogo
  de datos o «Sube o elige». Cuando cambien esos botones, el permiso o el panel de estilo, hay que actualizar la
  ayuda.

### Correcciones de la tanda 2 (2026-12-12)

**Gráficas y código.** Las utilidades de gráfica tratan un valor vacío (null, undefined, texto vacío) como «sin
número», nunca como 0 (`toFiniteNumber`); sus gemelos impresos en `program/clean/specialise.ts` deben decir lo mismo.
Las columnas de años (year/año/anio/yr, enteros de 1000 a 2999) se escriben enteras (`isYearAxis`); el eje de años se
decide por el nombre de la columna y por que los valores sean enteros entre 1000 y 2999, así que una columna como
«años de experiencia» con esos valores también se escribe sin separador de miles. Las pruebas de equivalencia de página
se regeneran con `VT_RECORD_GOLDENS=1 npx vitest run src/components/nodes/chart/goldens`; las del código largo
congelado (`__fixtures__/legacy`) no se regeneran. El margen inferior por etiquetas largas sigue sin depender del alto
en el código impreso (P-16 abierto). Los rótulos de eje que el código largo escribe a mano («Frecuencia» del
histograma, «Conteo» de la leyenda del mapa de calor) viven en `charts.axisLabels` del catálogo; no se escriben en
`emit/`; el código largo guardado antes conserva el inglés y la prueba legacy lo tolera. Los nombres de texto del eje Y
de las barras horizontales se adelgazan según el alto del cuadro, como los del eje X según el ancho. La etiqueta del
Cartograma se autollena solo cuando la gráfica no tiene aún Cuadrícula X, Y ni Color; el asistente pide
`offerOptionalLabel` a `inferChartConfigDefaults` para ofrecer etiquetas opcionales a gráficas recién creadas, y la
pantalla de la gráfica no, porque ahí un vacío puede ser «Ninguna». Con más de 8 grupos de texto en «Grupo», la leyenda
en línea se suprime por diseño (también en el Mapa de árbol).

**Lienzo y pasos.** El menú «⋮» de un paso nombra la selección cuando hay varios pasos seleccionados
(`inMultiSelection`). Un paso contraído suelta su altura guardada y se dibuja como su cabecera (`data-collapsed` en
`NodeShell`): con Alt+Mayús+↑↓ no hay altura que cambiar y no se anuncia ninguna. El tamaño con el ratón no baja de lo
que se dibuja (ancho 300, alto base del tipo). El «+» está fuera del tirador ne. El foco que el menú devuelve al paso
no deselecciona el marco recién creado: la excepción es solo para ese paso y su primer foco, y la siguiente tecla o
clic la termina (no depende de un reloj). Mayús + clic en la cabecera alterna el paso en la selección (el mousedown no
la toca). «Copiar enlace…» solo avisa («Se copió el enlace.») si hay portapapeles (`navigator.clipboard`). Abierto:
P-12 (menú del lienzo por la derecha, no reproducible en jsdom).

**Teclado e historial.** El historial (`useCanvasHistory`) toma fotos del estado cada 180 ms. Tras restaurar una foto
(Ctrl/⌘+Z), lo que la app reajuste por sí sola en los 150 ms siguientes, por ejemplo un marco que se reencuadra a sus
pasos, reemplaza la entrada actual y no se agrega. `setNodeSelection` no filtra por pasos visibles (los pasos creados en
el mismo instante aún no lo son): lo que no está a la vista se descarta al leer `selectedNodeIds`. Los pasos agregados
desde el lienzo quedan seleccionados y se anuncian como los de la barra inferior. Soltar una conexión que cerraría un
círculo se anuncia con `canvas.connect.cycle`. `findAvailableNodePosition` recibe también los marcos de la página
(`frames`) y, cuando no hay hueco cerca, el fallback baja por debajo de pasos y marcos.

**Textos y accesibilidad.** Cuando una vista previa con desplazamiento no tiene nada enfocable dentro (por ejemplo
`TablePreview` sin `onSort`, en presentación), el área de desplazamiento lleva `tabIndex=0`, `role="region"` y un nombre
del catálogo, y solo entra en el orden de Tab si realmente desborda. Los puntos de corte de Tailwind `max-[Npx]` son
«menor que N»; el aviso del ancho compacto del dock de zoom se escribe igual en CSS y Tailwind: `(width < 1100px)` y
`max-[1100px]`. El aviso de un paso o de la pantalla de acceso que viene del servidor se muestra siempre con
`displayAuthError` (acceso, registro) o `humanizeError` (pasos); las reglas de `errorMessages.ts` que reconocen un texto
fijo van envueltas en `fixed(...)` para que los detalles técnicos salgan en español con el original entre paréntesis.
Las pruebas de textos de error comparan con español literal, no con el mismo catálogo. Abierto: Esc en el menú de la
cuenta (`src/components/auth/UserMenu.tsx`) sigue sin cerrar el menú (flujo de auth, del dueño).

### Preferencias de la interfaz en este dispositivo (`vt-ui:*`)

Algunas preferencias pertenecen al dispositivo y no a la cuenta, y deben sobrevivir al cierre de sesión:
`vt-ui:welcome-dismissed:v1` (la bienvenida ya se cerró; `WELCOME_DISMISSED_KEY` en `WelcomeDialog.tsx`) y
`vt-ui:sidebar-collapsed` (la barra lateral está contraída; `SIDEBAR_STORAGE_KEY` en `CanvasSidebar.tsx`) y
`vt-ui:chart-run:<id del paso>` (una gráfica con código empezó a dibujarse y no terminó; si sigue ahí al volver a
abrir, la gráfica queda en pausa hasta que la persona pida dibujarla; `CHART_RUN_MARKER_PREFIX` en
`chart/sandbox/CodeChartSurface.tsx`).
`vt-ui:theme` (`"mono"` | `"color"`: la escala de grises o el aspecto de antes; `UI_THEME_STORAGE_KEY` en
`src/lib/uiTheme.ts`; sin valor guardado manda `DEFAULT_UI_THEME`, que es `"mono"`).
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
| Un **color** de la interfaz | `src/styles/tokens.css` (y úsalo con su utilidad: `text-ink-muted`, `bg-accent-strong`…). Nunca escribas un hex en un componente. Lo que muestra «esto es lo elegido» usa `chosen-*`, no `accent-*` (ver «Tema en escala de grises», §3) | `npx vitest run src/styles/tokens.test.ts src/styles/theme-mono.test.ts` comprueba el contraste y el tema gris |
| Un **color del tema en escala de grises** o una regla que lo pisa | Los valores, al final de `src/styles/tokens.css` (`:root[data-vt-theme="mono"]`); las reglas de `globals.css` que hay que pisar, en la sección 5 de `src/styles/a11y.css`. El valor por defecto del tema, `DEFAULT_UI_THEME` en `src/lib/uiTheme.ts` | `npx vitest run src/styles/theme-mono.test.ts src/lib/uiTheme.test.ts` |
| Un **texto** o un término del glosario | El archivo del área en `src/i18n/es/` (busca el texto actual). Para un término del glosario, cámbialo en todas las claves donde aparezca y en el glosario de `src/i18n/README.md` | `npx vitest run src/i18n` |
| El **aspecto de un tipo de gráfica** | `src/components/nodes/chart/program/emit/*` para los 19 tipos directos; `chartTypes/<Familia>.ts` para el resto | Revisa la gráfica en el navegador, con datos reales |
| El **color de una serie, las tintas, el tamaño de letra o los colores de mapa** de las gráficas | `src/components/nodes/chart/chartTheme.ts` (el color de una sola serie sale de `chartTheme.colors.base`, que `chartUtils.ts` exporta como `BASE_CHART_COLOR`). La paleta categórica y los esquemas secuenciales (`blues`, `greens`…) no están en el tema: los elige Plot o se fijan en `chartTypes/*` | Los colores de marcas deben llegar a 3:1 contra el fondo |
| Un **ícono** de la interfaz o de un tipo de paso | `src/lib/iconography.ts` (`NODE_TYPE_ICONS`, `APP_ICONS`) | Un ícono suelto es decorativo; el botón que lo contiene lleva el nombre |
| Un **ícono de tipo de gráfica** | El dibujo en `src/components/charts/picker/chart-icons-filled.tsx` (solo con `var(--vt-chart-icon-strong)` y `var(--vt-chart-icon-soft)`); sus colores y los de la ficha, en las variables `--vt-chart-icon-*` y `--vt-chart-tile-*` de `src/styles/tokens.css` | `npx vitest run src/components/charts src/styles` |
| Un **tooltip** | La propiedad `label` del `IconButton`, o envuelve el elemento en `<Tooltip label="…">`. Nunca uses `title=""` en un elemento interactivo | |
| La **disposición** de un panel o de la barra inferior | El componente en `src/components/panels/` o `src/components/canvas/`, y las medidas en `src/styles/canvas-chrome.css`. En `CanvasApp.tsx` solo el JSX, nunca los bloques de persistencia | `npm run check:zones` |
| Un **atajo de teclado** | El comportamiento, en `src/hooks/useCanvasShortcuts.ts`; la lista que se muestra a las personas, en `src/lib/shortcutsCatalog.ts` (es la única fuente: la ayuda la lee). Cambia las dos juntas. Las teclas del cuadro de mensaje del asistente: `handleKeyDown` de `AIPanel.tsx` y `ASSISTANT_SHORTCUTS` | Prueba el atajo a mano, fuera de campos de texto |
| Un **mensaje de error** que se ve en inglés o poco claro | Una regla en `src/lib/errorMessages.ts` y su texto en `src/i18n/es/errors.ts`; si es un mensaje fijo del motor o del servidor, envuelve la regla con `fixed()` para que «Detalles técnicos» también salga en español. Ver «Mensajes de error» en §3 | `npx vitest run src/lib/errorMessages.test.ts src/components/nodes/shared` |
| El **contenido de la ayuda** | Los textos, en el área `help` de `src/i18n/es/help.ts`; el orden y la estructura, en `src/lib/helpContent.ts` | `npx vitest run src/components/help src/lib/helpContent.test.ts src/lib/shortcutsCatalog.test.ts` |
| Un **control del paso de filtros** (o agregar uno nuevo) | El aspecto, en `src/components/nodes/controls/widgets/`; qué columnas lo admiten, en `src/lib/filterControls/columnKinds.ts`; cómo se guarda, en `encoding.ts`; su texto de solo lectura, en `describe.ts` y `controls/describeText.ts`. Solo puede guardar lo que el ejecutor entiende (`src/engine/executors/controls.ts`, protegido) | `npx vitest run src/lib/filterControls src/components/nodes/controls` y prueba en el navegador con datos reales |
| Lo que el asistente **sabe de las gráficas desde código** (la guía, el ejemplo de la casa, cuándo se activa) | En el servidor, no en el frontend: `src/modules/ai/knowledge/` de `vistrace-server` (`chart-mode.ts` decide cuándo se activa, por palabras; `recipes/` guarda las recetas; el texto de la guía y de la herramienta están en el módulo). Es zona del dueño del backend: solo se cambia con su autorización, y el frontend solo arma el plan y el contexto (`src/lib/aiGraph.ts`, `src/lib/aiCodeChartContext.ts`) | `npx jest` en el backend; en el frontend, `npx vitest run src/lib/aiGraph.test.ts src/lib/aiCodeChartContext.test.ts src/hooks/useAIPlanOrchestration.test.ts` |
| **Dónde cae un paso nuevo** (la separación, las alturas mínimas por tipo, cómo baja por la columna) | `src/lib/canvasPlacement.ts` (`placeStep`, `placeBlock`, `PLACEMENT_HEIGHT_FLOOR`); el asistente la usa a través de `src/lib/aiPlanLayout.ts`. Ver «Dónde cae un paso nuevo» en §3 | `npx vitest run src/lib/canvasPlacement.flow.test.ts src/lib/aiPlanLayout.test.ts src/components/canvas` |
| Un **radio, sombra, capa o medida** | `src/styles/tokens.css` (`--vt-radius-*`, `--vt-shadow-*`, `--vt-z-*`) | |
| Agregar un **tipo de gráfica nuevo** | Revisa [`catalogo_chart.md`](../catalogo_chart.md) (galería de Observable Plot con el ejemplo de cada gráfica); define la entrada en `src/lib/chartCatalog.ts` y sus campos en `chartFields.ts`; implementa el render en la familia correspondiente de `chartTypes/`; agrega su ícono en `chart-icons-filled.tsx` (solo con las dos variables `--vt-chart-icon-*`) y sus textos en el área `charts` | `npm run test` y revisión en el navegador |

## 5. Lista de accesibilidad para cada cambio

Antes de abrir un PR, revisa cada punto en la pantalla que tocaste:

1. **Contraste.** Los colores salen solo de los tokens. Texto: 4.5:1 como mínimo (3:1 solo si mide 24 px o
   más, o 18.66 px en negritas). Bordes de controles y gráficos de interfaz: 3:1. Corre el test de tokens. El
   texto de ejemplo (`placeholder`) también cuenta: todo `<input>` o `<textarea>` que lo tenga lleva
   `placeholder:text-ink-subtle` (5.9:1 sobre blanco). `src/components/placeholderContrast.test.ts` recorre todo
   `src/components` y lo exige, así que un campo nuevo queda vigilado sin tocar la prueba.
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
  aparece un mensaje nuevo sin traducir, se agrega ahí. La caja «Detalles técnicos» sale en español (con el original
  entre paréntesis) solo para los mensajes fijos conocidos (`fixed()`); siguen en inglés los de DuckDB (Binder,
  Conversion, Catalog…), los errores del código que escribe la persona en un paso JavaScript (`TypeError`…), los
  «Error 500» y demás respuestas HTTP sin texto propio, y los mensajes en inglés de otros módulos del servidor.
  «Copiar detalles» copia siempre el original en inglés.
- **Globos con el dedo y con el teclado.** `Tooltip` ignora los toques (`pointerType` `touch`), así que en una
  pantalla táctil ningún globo se abre con el dedo: tampoco los que muestran un nombre completo (la franja «Viendo
  versión», las tablas del panel «Datos», los encabezados de columna). Cambiarlo toca el componente compartido. Los
  encabezados de columna de la vista previa de un paso no reciben el foco, así que su globo no sale con el teclado;
  el nombre completo sí llega al lector de pantalla en el botón «Ordenar por {columna}» cuando la columna se puede
  ordenar.
- **Teclado en el lienzo: lo que quedó fuera a propósito.** Conectar dos pasos, quitar una conexión, cambiar el
  tamaño de un paso y seleccionar varios ya se pueden con teclado (ver «Teclado en el lienzo» en §3), pero el punto
  U12 del registro de usabilidad no queda cerrado del todo:
  - Los marcos no reciben foco: se pueden crear con teclado, pero moverlos, cambiarles el nombre, borrarlos o copiar
    su enlace pide ratón.
  - Las conexiones no reciben foco con Tab: se quitan y se crean desde el menú de sus pasos. No hay «Conectar
    desde…» (elegir el origen estando en el destino): se conecta siempre desde el paso de origen.
  - En la lista de destinos de «Conectar con…», ← no regresa a las acciones del paso (Esc y Tab cierran el menú).
  - Ctrl/⌘ + A seguido de Supr o Retroceso borra todos los pasos de la página (se deshace con Ctrl/⌘ + Z); conservar
    o no Ctrl/⌘ + A lo decide el dueño. Para quitarlo: su rama en `useCanvasShortcuts.ts` (y `selectAllSteps` en
    `InfiniteCanvas.tsx`), su renglón en `shortcutsCatalog.ts` y su texto `canvas.shortcuts.selectAll`, la frase «Ctrl
    o ⌘ + A selecciona todos los pasos de la página» de la ayuda (gesto «Seleccionar varios pasos» en
    `src/i18n/es/canvas.ts`) y sus pruebas en `useCanvasShortcuts.test.tsx`, `shortcutsCatalog.test.ts` e
    `InfiniteCanvas.keyboard.test.tsx`.
  - Después de duplicar o pegar no queda nada seleccionado (los pasos nuevos todavía no existen cuando se pide
    seleccionarlos), así que un segundo Ctrl/⌘ + D duplica el paso enfocado aunque se hubiera sacado de la selección
    con Mayús + clic. Supr y Retroceso no ignoran la tecla mantenida: con pasos marcados y el foco en otro paso,
    mantener Supr borra los marcados y después el enfocado. Las dos cosas se deshacen con Ctrl/⌘ + Z; cambiarlas lo
    decide el dueño.
  - Con una selección armada, el menú de un paso que no está en ella muestra «Duplicar paso Ctrl+D», pero esa tecla
    duplica la selección. Un doble clic sobre «Conectar con…» con ocho destinos o más puede elegir un destino con el
    segundo clic. Ninguna prueba fija que el menú del paso vuelva a su posición al cambiar de vista.
  - El almacén (`addEdge`, protegido) no revisa cuántas entradas tiene el destino, así que acepta una conexión hacia
    una «Fuente de datos»: el menú de teclado no la ofrece, pero el arrastre con el ratón no lo impide.
  - Nada de esto se ha visto en un navegador real (solo en jsdom). Falta ver en Chrome: Intro mantenido sobre
    «Conectar con…»; Alt + Mayús + flechas en Chrome, Firefox y Safari, y el ancho mínimo de 300 con su aviso; que
    el lector de pantalla diga «Seleccionado» al llegar con Tab a un paso marcado y lea los avisos de la región viva;
    Mayús + clic para sacar un paso y luego Ctrl/⌘ + D; el menú del paso cerca del borde inferior; y que el anillo de
    foco y el borde de selección se distingan.
- **Cada cambio de la lista de tablas vuelve a ejecutar todos los pasos, y las ejecuciones no se esperan entre
  sí.** El efecto protegido de `CanvasApp.tsx` llama a `executeAll` cada vez que cambia la lista de tablas del
  almacén de datos (también cuando solo cambian las sugerencias de mapa), y `executeAll` (`src/stores/dagStore.ts`)
  no espera a la ejecución anterior ni la cancela. Varias ejecuciones completas a la vez se pisan entre sí, gastan
  el límite de 300 consultas por minuto del servidor y, si son decenas, React corta con «Maximum update depth
  exceeded» (cuenta más de 50 pintados seguidos que dejan trabajo pendiente). El panel «Datos» lo evita para las
  subidas cambiando la lista una sola vez por tanda; quitar la causa (que `executeAll` espere a la ejecución en
  curso y repita una sola vez) exige cambiar el almacén.
- **El aviso del límite de subidas depende del texto del error.** El panel «Datos» reconoce el 429 del servidor
  (30 archivos por minuto) por el texto («Error 429», «Too Many Requests» o «ThrottlerException»); si el servidor
  cambia su mensaje, se ve el aviso genérico de subida fallida.
- **Nombres de tabla largos sin sufijo.** El panel «Datos» solo mantiene a la vista el sufijo `_1`…`_999` del
  servidor; un nombre largo sin él se recorta al final, así que `indicadores_2020` e `indicadores_2021` pueden verse
  iguales en una barra angosta. El nombre completo está en el globo y en el lector de pantalla.
- **Colocación de pasos: lo que quedó para después.** Dos piezas se dejaron fuera a propósito y esperan la
  decisión del dueño:
  - **Un botón «Ordenar».** La regla solo coloca lo nuevo y nunca mueve lo que ya está. No cubre un paso que crece
    más allá de su altura mínima (un filtro con varios controles, un mensaje de error, una agrupación con muchas
    medidas), un paso redimensionado a mano más chico que su contenido, ni lo que ya estaba encimado antes. Tampoco
    evita que una rama baje mucho por una columna llena o que caiga en el renglón de otro flujo que empezó antes
    (con dos fuentes creadas primero, el segundo hijo de la primera queda junto a la segunda; se mantuvo así y lo
    fija una prueba en `canvasPlacement.flow.test.ts`). Reacomodar un flujo entero a pedido resolvería eso.
  - **Mostrar los pasos del asistente al lado de su panel.** Al aplicar un plan, la vista se mueve hasta el paso que
    el plan marca, pero el área que se considera visible no descuenta el panel del asistente, así que el paso puede
    quedar detrás de él. Arreglarlo pide tocar `requestReveal` de `CanvasApp.tsx` y `useCanvasViewport.ts`, y no se
    hizo.
- **Colores dentro de las reglas protegidas.** El color de las cabeceras de los pasos, de los puertos y el
  borde del paso "en ejecución" viven en `globals.css` (`--node-*`, `--warning`). Cambiarlos requiere
  autorización del dueño.
- **Dependencias.** `@anthropic-ai/sdk` y `copy-webpack-plugin` parecen no usarse; quitarlas requiere
  confirmación.
- **Geometría de los estados.** `estados.geojson` (en la carpeta `datos/`) viene de la plantilla de la casa, que no
  declara su fuente ni su licencia: hay que decidir su origen antes de un despliegue público (la de los países sí
  lo declara: world-atlas, licencia ISC). De las veintiuna restantes, diecinueve son datos de muestra sintéticos y dos (`diagrama_pobreza`, `fuentes_rasgos`) son tablas de concepto. Los
  nombres de tabla son globales en el servidor: la segunda cuenta que sube `estados` recibe `estados_1`.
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
- **Gráficas con código: lo que el sandbox no impide.** Contra quien escribe el código de una gráfica, el marco
  protege la sesión y los demás datos de la cuenta, pero no las filas que recibe esa gráfica. Quedan cuatro vías
  que la CSP no cubre, y todas las pone el propio código:

  | vía | qué sale | Chrome | Firefox | WebKit | ¿la quita apagar «Precargar páginas» en Chrome? |
  |---|---|---|---|---|---|
  | `<link rel="prerender">` | la dirección completa (se midió hasta 64 KB) | sí | no | no | no |
  | navegación bloqueada | el nombre del sitio, por DNS y en claro en el saludo TLS al servidor de destino; varios nombres por dibujo | sí | no | no | sí |
  | `<link rel="preconnect">` | el nombre del sitio | sí | sí | sí (medido con una dirección IP) | sí |
  | `<link rel="dns-prefetch">` | el nombre del sitio, por DNS | sí | no se midió | no se midió | no se midió |

  La protección depende además de estas condiciones. Ninguna dirección del origen de la app debe contestar con
  HTML cuyo contenido elija otra persona: el código navegaría su marco ahí y los scripts de esa página sacarían las
  filas, en los tres motores. Según el código y `.env.example`, el origen de la app sirve una página y archivos
  fijos, y la API contesta JSON desde otro origen. El despliegue real no se comprobó: quien despliega debe comprobar
  qué más sirve el servidor de producción (otra app, una página por defecto del proxy) y si la API comparte el
  origen. Navegar al propio origen sí se permite, así que una ruta o una consulta que elija el código puede quedar en
  los registros de los servidores del dueño. Si delante hay un CDN o un proxy de otra empresa que guarda registros,
  eso es una salida. El documento del marco también se puede abrir sin la política de su cabecera, con una dirección
  que lleva un carácter codificado (`/chart-sandbox%2Findex.html`). Ahí siguen valiendo el `<meta>` (sin red
  ordinaria y solo los seis scripts) y la comprobación del runtime: solo acepta código de su ventana padre y solo si
  su propio origen es opaco. Por esa dirección otro sitio puede enmarcar el documento y correr código en él, pero sin
  datos de nadie y sin red ordinaria. Next compara las reglas de cabeceras sin distinguir mayúsculas: una dirección
  como `/chart-sandbox/INDEX.HTML` recibe la política del documento, pero el servidor contesta con su página de no
  encontrado, y los scripts en línea de esa página pueden correr, en una ventana que todavía tiene WebRTC. El código
  de una gráfica puede navegar su marco ahí. No se encontró forma de que ponga código suyo en esa página: Next escapa
  la ruta y la consulta. Se midió el 2026-12-08 con Chrome 135 y 148, Firefox 161 y el WebKit del sistema (el motor
  de Safari); dns-prefetch solo en Chrome 135, y el límite de mayúsculas solo en el servidor, sin navegador. Safari
  como aplicación no se probó.
  Cuando el marco termina en una página de error, la app lo nota, desmonta
  el iframe y no le da a ese documento el saludo ni datos nuevos hasta que la persona pide dibujar la gráfica otra
  vez («Ejecutar», «Intentar de nuevo» o, en «Crear gráfica desde código», el siguiente cambio del código). En ese
  paso la gráfica se dibuja mientras se escribe, así que un ciclo sin fin escrito a medias también se dibuja: se
  corta a los 8 s y pone el sandbox en cuarentena como cualquier otro. Un ciclo que nunca termina puede congelar la pestaña en un navegador
  que corra el sandbox en el mismo proceso que la app; si pasa mientras
  la gráfica se dibuja, la marca `vt-ui:chart-run:<id>` evita que se repita al recargar; si pasa después de que
  el sandbox respondió (un temporizador) o cuando redibuja tras un cambio de tamaño, la marca no lo cubre. El paso «JavaScript (avanzado)» sigue ejecutando su código en la página (está
  en `src/stores/dagStore.ts`, protegido). Las recetas que necesitan dos tablas reciben las filas ya cruzadas con
  «Unir tablas» antes del paso, y los mapas toman la geometría de las tablas `estados` y `paises`, que se suben a mano desde
  `datos/estados.geojson` y `datos/paises.geojson` (`docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md` dice cómo). Se revisó en Chrome 156 sin interfaz el 2026-11-21 con el documento anterior (`<script src>`, `script-src 'self'`). El 2026-12-08 las 88 recetas del catálogo de la casa se dibujaron en Chrome 135 con el documento de ese día, igual a este salvo un comentario de `runtime.js` (la cabecera de esa corrida también llevaba los hashes). El 2026-12-09, con este `index.html` y estas cabeceras, se dibujaron en Chrome 135 otras 117 recetas escritas con el estándar, cada una con las tablas que hoy están en `datos/`: todas quedaron «dibujada» y ninguna dejó en la consola del marco un aviso de script, manejador o dirección bloqueados. Con las cabeceras de este cambio, Plot y d3 dibujaron en Chrome 135 y 148, Firefox 161 y el WebKit del sistema.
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
- **El asistente y las gráficas desde código: lo que todavía no hace.** (1) **El veredicto necesita el paso montado.**
  Solo un paso que está en pantalla avisa si dibujó; uno plegado o fuera del marco de la presentación da
  `codeChartNotShown` tras 1.5 s, y uno que no termina en 9 s da `codeChartPending`: en los dos casos la gráfica puede
  haber salido bien o mal. (2) **Una sola gráfica con código por petición:** la app manda el código de una (la
  seleccionada, la última que falló o la última), así que el asistente no ve el de las demás y no puede compararlas;
  las demás llevan solo su estado de dibujo. (3) **La activación es por palabras:** el servidor agrega la guía solo
  si los dos últimos mensajes de la persona traen ciertas palabras (o ya hay una gráfica con código en la página),
  y esas palabras incluyen algunas corrientes; una petición de gráfica con otras palabras recibe solo las reglas de
  siempre. (4) **Deshacer un cambio de código con Ctrl/⌘ + Z solo funciona con el foco fuera de los campos de texto:**
  al contestar el asistente el foco queda en su cuadro de mensaje, donde el atajo no actúa sobre el lienzo; la nota
  `codeChartReplaced` pide hacer clic en el lienzo primero, y el atajo sigue sin servir con el cursor en un editor de
  código. (5) El asistente solo cambia el **código** de una gráfica existente, no sus datos ni sus conexiones, y no
  lee los datos: no puede comprobar que lo que dibuja sea correcto, solo que dibuje. (6) Los avisos del dibujo
  viven en memoria: tras recargar, la gráfica cuenta como `pending` hasta que se dibuje otra vez.
- **Permiso antes de actuar: lo que todavía no hace.** (1) **A veces pide un clic.** Si cambió la página o la fuente
  a la que se conectarían los pasos nuevos, «Permitir» no aplica y dice qué hacer; si aparece una fuente donde la
  tarjeta no nombró ninguna (por ejemplo, porque se seleccionó un paso), la propuesta queda como «No se aplicó».
  (2) **Las notas del normalizador** (`codeChartLong`, `replaceNotFound`…) no van en la tarjeta: se ven tras
  «Permitir», debajo de la respuesta, como antes. (3) **Un error a mitad de la aplicación no se revierte solo:** si
  `onApplyPlan` falla después de crear pasos, quedan; la tarjeta lo dice y sugiere Ctrl/⌘ + Z. Una conexión que
  `addEdge` rechaza (por ejemplo, un ciclo) tampoco se puede prever: el plan queda permitido con la nota
  `cannotConnect`. (4) **La conexión automática depende de qué pasos terminaron de ejecutarse.** La tarjeta la
  predice con los estados de la llegada y se vuelve a comprobar al permitir; si el plan conecta un paso nuevo a uno
  existente, ese paso se vuelve a ejecutar dentro del orquestador y la automática puede elegir otra fuente (sale la
  nota `autoConnected` de siempre). (5) **El modelo no sabe que debe esperar permiso:** su respuesta sigue diciendo
  «Agregué…», por eso se muestra siempre bajo un renglón fijo que dice que todavía no se cambió nada; cambiar sus
  instrucciones es del servidor. (6) El código de la tarjeta no se lee solo al llegar: está en un desplegable
  cerrado; el aviso del paso JavaScript sí se lee. (7) Dos pasos nuevos del mismo tipo se nombran
  igual en los renglones; solo las cajas de código se numeran.
- **Gráficas desde código: lo que las revisiones no ven y lo que espera al dueño.** (1) La revisión de columnas no
  avisa cuando el código lee una columna que no existe ni cuando una columna de «Filas» no se lee (se probó: una nota
  así saldría en 119 de las 127 recetas aprobadas del barrido), y no revisa lecturas en un código de más de 60,000
  caracteres. (2) La regla 3 revisa arriba 29 nombres del paso y, dentro de funciones y como parámetros, solo 22: deja
  pasar `ancho`, `alto`, `columnas`, `punto`, `data`, `width` y `height` anidados (nombres naturales de una celda y del
  código de Observable y d3); el estándar los prohíbe todos. Tampoco ve: asignar sin declarar
  (`width = Math.max(width, 560)`), los parámetros de un método abreviado (`{ dibujar(datos) {…} }`), `catch (data)`,
  un parámetro con valor por omisión que lleva paréntesis (`(d, alto = Math.max(1, 2)) =>`, porque `ARROW_LIST` y
  `FUNCTION_LIST` piden `[^()]*`) ni una declaración después de una expresión regular con `//` en el mismo renglón.
  (3) La regla 4 no reconoce expresiones regulares literales: un `//` dentro de una podría contarse como comentario
  (solo da nota si además el resto del renglón parece pares `clave: valor` y termina en `,`); por eso la nota dice
  «si lo es» y no lo da por hecho. Por esa misma condición
  no marca un comentario que se traga otra declaración (`const a = 1, // uno b = 2,` deja `b` sin declarar y, si
  el código la usa, el dibujo falla con «b is not defined»): busca solo pares `clave: valor`, como pide el contrato, para no dar nota bajo
  comentarios de prosa. (4) La nota de
  reducción depende del tamaño del paso, no solo del código: en un paso nuevo (760 × 420) sale también bajo recetas
  aprobadas que ya descuentan sus textos; por eso dice un hecho y no culpa al código. (5) La nota de medidas inválidas
  está apagada (`SHOW_INVALID_MEASURES_NOTE = false`) hasta contarla en Chrome real con las recetas aprobadas; el
  marco manda el dato igual. (6) Una vista compartida guardada con el paso anterior en `running` y sin resultado se
  queda en «Esperando las filas del paso anterior…» (sin `executeAll` ese estado no termina). (7) Del servidor
  (zona «No tocar»), esperan decisión del dueño: los nombres de tabla únicos en todo el servidor (sufijos `_5` por
  tablas de otras cuentas, y una carrera al elegir el nombre: `duckdb.service.ts` `resolveTableName`) y el límite de
  300 peticiones por minuto por IP (`app.module.ts`); y las frases de la guía del asistente
  (`src/modules/ai/knowledge/code-chart-guide.ts`) y de sus recetas de la casa que contradicen las reglas 1, 2, 3, 5,
  7 y 8 y no conocen los `drawState` nuevos. El detalle (líneas, opciones y riesgos) está en
  `dev-local/cambios-2026-12-10/estandar/construccion.md`, fuera de este repositorio.
- **Las gráficas dibujan como máximo 250 filas** del paso anterior (el límite de la vista previa). Con datos
  más grandes conviene agrupar antes de graficar. «Crear gráfica» no lo avisa (está como antes); «Crear gráfica
  desde código» muestra junto al editor cuántas filas recibe el código y cuántas tiene el paso anterior.
- **El paso JavaScript recibe como máximo 250 filas** del paso anterior (las de su vista previa; es un límite
  del motor y cambiarlo requiere autorización del dueño). La interfaz ahora lo avisa cuando hay más filas.
- **Pendientes de la corrección de fallos del 2026-12-11.** F-07 (nulos) y F-08 (años «2K») se resolvieron en la
  tanda 2 (ver arriba) y F-21 («Failed to fetch») también. Sigue abierto F-17: el menú de la cuenta y «Mi perfil» no
  cierran con Esc ni retienen el foco; necesita tocar manejadores de `src/components/auth` (permiso del dueño).
