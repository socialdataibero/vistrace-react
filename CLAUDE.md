# Instrucciones para sesiones con IA

Frontend de vistrace: Next.js 16, React 19, TypeScript, Tailwind v4, estado con zustand y gráficas con
Observable Plot. El backend (`vistrace-server`) es otro repositorio y no se modifica desde aquí.

Antes de cambiar algo, lee `docs/GUIA-FRONTEND.md`. El mapa de zonas máquina-legible está en `docs/zonas.json`.

## Ramas

Trabaja siempre en `development` o en una rama creada desde ella, nunca en `main`. Verifica con
`git branch --show-current` y confirma que el árbol esté limpio antes de empezar. No hagas commit ni push
sin que te lo pidan.

## Zonas

**No edites nunca** (leerlas y llamar a lo que exportan está bien):

- `src/engine/**`, `src/stores/**`, `src/db/**`
- `src/lib/persistence.ts`, `src/lib/session.ts`, `src/lib/serverApi.ts`, `src/lib/userStorage.ts`,
  `src/lib/legacyStorage.ts`
- `src/lib/iberoHandoff.ts`, `src/lib/iberoCanvas.ts`, `src/lib/iberoPublish.ts`
- `src/app/page.tsx`, `src/hooks/useSessionLifecycle.ts`
- `src/app/globals.css` (el CSS nuevo va en `src/styles/`)
- `src/lib/columnSemantics.ts`, `src/lib/createStore.ts`, `src/lib/canvasLayout.ts`, `src/types/canvas.ts`,
  `src/types/data.ts`, `src/types/nodes.ts`: lo importan los almacenes o el motor; cambiarlo altera su
  comportamiento. Los almacenes, el motor y la capa de datos no pueden importar el catálogo de textos ni
  componentes: los textos se resuelven en la capa de interfaz (lo vigila
  `src/test/restrictedImportGraph.test.ts`).
- el repositorio `vistrace-server`

**Con cuidado:**

- `src/components/canvas/CanvasApp.tsx`: puedes cambiar el JSX, los callbacks de interfaz y agregar hooks o
  efectos nuevos. Los bloques de persistencia (`buildCurrentPersistedState`, `buildRemoteSaveState`,
  `persistCanvasStateNow`, el efecto de autoguardado, `buildHistoryState`, `applyPersistedState`,
  `applyGuestState`, el efecto de hidratación, el de datos de ejemplo y el de `executeAll`) deben quedar
  idénticos byte por byte.
- `src/components/auth/**`: solo diseño menor (clases de color, `aria-*`, landmarks, textos del catálogo).
  Nunca manejadores, `fetch`, token, sesión, validaciones ni flujo de control.

**Zona segura:** las gráficas (`src/components/nodes/chart/**`, `src/components/charts/**` y las utilidades
`chart*`, `aiChartDefaults` y `geospatial` de `src/lib`). En `ChartNode.tsx` cambia solo el render.

Si una tarea parece requerir una ruta protegida, **detente**, busca una alternativa en la capa de interfaz y,
si no la hay, pide la decisión al dueño del producto.

Un cambio en una zona protegida solo se hace con autorización explícita del dueño para archivos y propósito
concretos, va en su propio commit y se anota en `docs/GUIA-FRONTEND.md` («Cambios autorizados en zonas
protegidas»). Antes de editar `src/stores/**` o `src/engine/**`, pide cerrar las pestañas de la app o detén
`npm run dev`: la recarga en caliente recrea los almacenes vacíos y el autoguardado sobrescribe el análisis
que esté abierto.

## Cómo se escribe el código

- **Colores:** solo tokens (`text-ink-muted`, `bg-accent-strong`…, definidos en `src/styles/tokens.css`). Sin
  hex en componentes ni clases de bajo contraste como `text-gray-400`.
- **Textos:** en español (es-MX) y siempre por el catálogo (`t()` y `tp()` de `@/i18n`, archivos en
  `src/i18n/es/`). Usa el glosario: análisis, paso, gráfica, Fuente de datos. No traduzcas ids ni valores
  que el código compara (tipos de paso, `INNER`/`LEFT`, `COUNT`/`SUM`, claves de almacenamiento).
- **Primitivas** de `src/components/ui`: `IconButton` para todo botón de solo ícono (exige `label`), `Tooltip`
  en lugar de `title=""`, `ModalShell`/`Dialog` para ventanas, `ContextMenu` para menús.
- **Accesibilidad:** `<button type="button">` para lo clicable, foco siempre visible, lo que aparece al pasar
  el cursor también aparece con el teclado, menús sin "Cancelar"/"Cerrar".
- Sin dependencias nuevas sin permiso del dueño.

## Validación

Antes de dar un trabajo por terminado: `npm test`, `npm run typecheck`, `npm run lint` (sin errores ni avisos
nuevos), `npm run check:zones` y, para cambios que toquen configuración o compilación, `npm run check`.
`npm run build` necesita abrir un puerto local.
