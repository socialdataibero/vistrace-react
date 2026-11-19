## Resumen

- ¿Qué cambió?
- ¿Por qué hacía falta?

Rama destino: `development`.

## Validación

- [ ] `npm test`
- [ ] `npm run check:quick`
- [ ] `npm run check`
- [ ] Validación adicional de lint o manual cuando corresponda

## Zonas

- [ ] `npm run check:zones` pasa
- [ ] No toqué rutas "no tocar" (motor, stores, persistencia, sesión, Ibero Data, `globals.css`, backend)
- [ ] En `CanvasApp.tsx` solo cambié el JSX y los callbacks de interfaz (los bloques de persistencia siguen idénticos)
- [ ] En `src/components/auth/` solo hice cambios de diseño menor (clases, `aria-*`, landmarks, textos)
- [ ] Si fue necesario tocar una zona protegida, el dueño del producto lo aprobó: ___

## Accesibilidad

- [ ] Los colores salen de los tokens (sin hex nuevos) y `npm test` pasa el test de contraste
- [ ] Foco visible en todo lo interactivo que cambié (probado con Tab)
- [ ] Todo botón de solo ícono tiene nombre accesible (`IconButton` o `aria-label`)
- [ ] Todo se opera con teclado (Tab, Enter, Espacio, Escape); los menús y diálogos devuelven el foco
- [ ] Landmarks y encabezados en orden; sin tooltips solo con `title`
- [ ] Textos en español por el catálogo (`src/i18n/es/`), con los términos del glosario
- [ ] Respeta `prefers-reduced-motion`

## Notas de prueba

- Si cambió el comportamiento, ¿qué prueba se escribió o actualizó primero?
- Si no se agregó una prueba automatizada, ¿por qué no?
- Si cambió la interfaz, ¿qué se validó manualmente? (adjunta capturas de antes y después si aplica)
