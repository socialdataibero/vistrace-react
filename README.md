# vistrace (frontend)

vistrace es una aplicación web para explorar, transformar y presentar datos de forma visual. Cada análisis
es un lienzo con pasos conectados (fuente de datos, SQL, agrupar y resumir, unir tablas, gráficas…) que se
ejecutan solos. Puedes pedirle ayuda a un asistente de IA, compartir una vista y, si entras desde Ibero Data,
guardar los resultados allá.

Este repositorio es el **frontend** (Next.js, React, TypeScript, Tailwind y Observable Plot).

## Arquitectura

- **Frontend** (este repositorio): la interfaz. No ejecuta SQL en el navegador.
- **Backend** (`vistrace-server`, NestJS): recibe los archivos, ejecuta las consultas con **DuckDB**, y atiende
  la sesión, el guardado de análisis y el asistente de IA.
- **MongoDB**: guarda usuarios, análisis y enlaces compartidos.

## Requisitos

- Node.js 24 (el repositorio incluye `.nvmrc`: `nvm install 24 && nvm use 24`) y npm (viene con Node).
- El repositorio `vistrace-server` (en una carpeta hermana de esta, por ejemplo) con sus dependencias instaladas.
- Una base MongoDB: la de Atlas del equipo o una local (ver abajo).

Funciona en macOS y Linux.

## Correr en local

### 1. MongoDB

Para trabajar sin la base de Atlas, levanta un MongoDB local en el puerto 27017, por ejemplo con Docker:

```bash
docker run -d --name vistrace-mongo -p 27017:27017 mongo:7
```

y apunta el backend a él con la variable `MONGO_URI` (ver el siguiente paso). Las colecciones se crean solas.

### 2. Backend

```bash
cd ../vistrace-server
npm ci
```

Crea `vistrace-server/.env` (está ignorado por git; nunca lo subas) con estas variables:

| Variable | Para qué | ¿Obligatoria? |
|---|---|---|
| `MONGO_URI` | Conexión completa a MongoDB. Local: `mongodb://127.0.0.1:27017/vistrace`. Si está definida, se ignoran las cuatro siguientes | Una de las dos opciones |
| `MONGO_USER`, `MONGO_PASSWORD`, `MONGO_HOST`, `MONGO_DATABASE` | Conexión a Atlas cuando no hay `MONGO_URI` | Solo sin `MONGO_URI` |
| `JWT_KEY` | Clave con la que se firman las sesiones. Para local sirve cualquier texto | Sí |
| `PORT` | Puerto del API. Debe ser `3000` para que coincida con el frontend; sin ella el API escucha en `3001` y el frontend no lo alcanza | Sí (`3000`) |
| `FRONTEND_URL` | Origen permitido por CORS. Para local: `http://localhost:4200` | Recomendada |
| `IBERO_API_URL` | Habilita la entrada desde Ibero Data | No |
| `ANTHROPIC_API_KEY`, `AI_USE_SERVER_KEY` | Modelo del servidor para el asistente de IA. Solo se usa con `AI_USE_SERVER_KEY=true`; sin ella, cada cuenta conecta su propio modelo y su clave en «Configurar asistente». Ver `vistrace-server/src/modules/ai/README.md` | No |

Los valores reales te los da el equipo; no los pegues en el código, en commits ni en el chat. Arranca el
servidor **desde la raíz de `vistrace-server`** (crea las carpetas `data/` y `uploads/` en la carpeta
desde donde lo ejecutes):

```bash
npm run start:dev      # API en http://localhost:3000/api
```

### 3. Frontend

```bash
npm ci
cp .env.example .env.local
npm run dev            # http://localhost:4200
```

Variables de `.env.local` (no hay secretos en el frontend):

| Variable | Para qué |
|---|---|
| `PORT` | Puerto del servidor de desarrollo (`4200`). `npm run dev` la lee de `.env.local` o `.env`; una variable de entorno suelta no funciona |
| `NEXT_PUBLIC_API_URL` | Dirección del API del backend (`http://localhost:3000/api`) |
| `NEXT_PUBLIC_IBERO_DATA_URL` | Dirección de la plataforma Ibero Data. La usan el enlace "Ir a Ibero Data" del menú de la cuenta (solo para quien entró desde Ibero Data) y el enlace del diálogo "Guardar análisis en Ibero Data". Debe apuntar a Ibero Data; su valor por omisión, `http://localhost:4200`, es este mismo frontend |

Para producción: `npm run build` y `npm run start`.

### Primer uso

1. Abre `http://localhost:4200`, elige **Regístrate** y crea una cuenta: nombre, usuario (de 3 a 60 caracteres
   sin `@` ni espacios) y contraseña de 8 o más, que escribes dos veces. La cuenta queda activa de inmediato.
2. Al crearla vuelves a la pantalla de inicio de sesión; entra con **Entrar**.
3. En el panel **Datos**, usa **Cargar datos de ejemplo** o sube un archivo (CSV, TSV, JSON, Parquet,
   GeoJSON o TopoJSON).

Sin `IBERO_API_URL` no funcionan la entrada desde Ibero Data ni "Guardar análisis en Ibero Data", y el
asistente de IA no responde hasta que cada cuenta conecte su modelo y su clave en «Configurar asistente» (o hasta que el
servidor preste el suyo con `AI_USE_SERVER_KEY=true`). Todo lo demás funciona.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm run start` | Compilación y servidor de producción |
| `npm test` | Pruebas (Vitest) |
| `npm run test:watch` / `npm run test:coverage` | Pruebas en modo interactivo / con cobertura |
| `npm run typecheck` | Revisión de tipos |
| `npm run lint` | ESLint, incluidas las reglas de accesibilidad (como avisos) |
| `npm run test:scripts` | Pruebas de los scripts de `scripts/` (revisión de zonas y lectura del puerto) |
| `npm run check:quick` | Pruebas, pruebas de scripts y tipos |
| `npm run check` | `check:quick` + compilación (es lo que corre la integración continua) |
| `npm run check:zones` | Verifica que tus cambios no toquen zonas protegidas |

## Si vas a modificar el frontend

Lee [`docs/GUIA-FRONTEND.md`](docs/GUIA-FRONTEND.md): mapa de zonas (qué se puede y qué no se puede
tocar), cómo está organizado el código, dónde cambiar cada cosa, lista de accesibilidad y flujo de
validación. Trabaja en `development` o en una rama creada desde ella, nunca en `main`. Para colaborar,
consulta también [`CONTRIBUTING.md`](CONTRIBUTING.md).
