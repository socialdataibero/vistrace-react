# Cómo contribuir

Antes de cambiar algo, lee [`docs/GUIA-FRONTEND.md`](docs/GUIA-FRONTEND.md): ahí están el mapa de zonas
(qué se puede y qué no se puede tocar), la organización del código y la lista de accesibilidad.

## Ramas

- Trabaja en `development` o en una rama creada desde ella (`feat/...`, `fix/...`). **Nunca hagas commits
  en `main`.**
- Antes de empezar comprueba `git branch --show-current` y que `git status --short` esté vacío.
- Los PR van hacia `development`. Usa la plantilla de PR: incluye las listas de "Zonas" y "Accesibilidad".
- Commits al estilo del repositorio: `fix: ...`, `feat: ...`, `refactor: ...` (en inglés, en imperativo y en
  minúsculas después del tipo), con viñetas en el cuerpo si hace falta explicar el comportamiento.

## Flujo de validación

Usa la validación más ligera que corresponda al riesgo del cambio.

### Iteración rápida

Mientras sigues cambiando código:

```bash
npm test
```

O deja un archivo en modo observación:

```bash
npm run test:watch -- src/lib/canvasZoom.test.ts
```

### Validación rápida

Antes de entregar un cambio de comportamiento que no afecta la compilación:

```bash
npm run check:quick
```

### Validación completa

Antes de abrir el PR, de mezclar, de publicar o después de tocar la configuración o zonas sensibles a la
compilación:

```bash
npm run check
```

`check` corre pruebas, pruebas de scripts, tipos y compilación (`npm run build`, que necesita abrir un puerto local). La integración
continua ejecuta este mismo comando en cada PR y en los push a `main`.

### Revisión de zonas

Siempre antes de subir:

```bash
npm run check:zones
```

Compara tu trabajo contra `origin/development` y **falla** si cambiaste, eliminaste o renombraste una zona
protegida, si algún bloque de persistencia de `CanvasApp.tsx` dejó de ser idéntico (o aparece duplicado), o si
cambiaste lógica en los componentes de autenticación. **Avisa** si cambiaste `package.json`, el lockfile, los
workflows, `docs/zonas.json` o el propio script. El mapa se lee de la base, así que editar `docs/zonas.json`
no apaga la protección. Si falla, deshaz ese cambio o pide una decisión al dueño del producto.

### Lint

```bash
npm run lint
```

Hoy termina sin errores. Incluye las reglas de accesibilidad `jsx-a11y` como avisos: procura que tu cambio no
agregue avisos nuevos. `lint` no forma parte de `check`.

### Cobertura

Cuando refactorices o quieras ver dónde faltan pruebas:

```bash
npm run test:coverage
```

## Red/Green TDD

Usa TDD rojo/verde para cambios de comportamiento en `src/lib` (las utilidades que no están en la lista de
"no tocar"), los hooks y los componentes. `src/engine`, `src/db`, `src/stores` y los archivos protegidos de
`src/lib` (`persistence`, `session`, `serverApi`, `userStorage`, `legacyStorage`, `ibero*`) son de solo lectura:
un cambio ahí requiere la decisión del dueño del producto (ver la guía).

1. Escribe o actualiza primero una prueba automatizada enfocada.
2. Corre esa prueba y confirma que falla por la razón esperada.
3. Haz el cambio mínimo de producción para que pase.
4. Vuelve a correrla hasta que esté en verde.
5. Corre `npm run check` antes de terminar.
6. Si tu cambio toca archivos con avisos de lint, corre `npm run lint` para esa zona cuando sea práctico.

Si un cambio no se puede automatizar, dilo explícitamente en el PR o en las notas de entrega.

## Elegir el nivel correcto

- Lógica pura, transformaciones de datos, comportamiento del API: prefiere TDD.
- Interacción de interfaz y diseño visual: usa TDD cuando el comportamiento sea fácil de comprobar; si no,
  agrega pruebas de integración o documenta las revisiones manuales (qué pantalla, con teclado y con ratón).
- Cambios pequeños de texto o de estilo: validación más ligera, pero corre las revisiones que correspondan
  antes de mezclar. Los textos van en `src/i18n/es/` y los colores en `src/styles/tokens.css`.
