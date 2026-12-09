// Genera public/chart-sandbox/index.html: el documento del sandbox de gráficas con sus seis scripts en línea.
//
// Por qué en línea: WebKit (Safari) no hace coincidir 'self' con nada bajo un origen opaco sobre http, así que la
// política no lleva direcciones para los scripts y cada uno viaja dentro del documento.
//
// El script-src del <meta> lleva el hash de cada uno de los seis (no 'unsafe-inline'): ningún otro script en línea
// corre, ni en un marco hijo que el código de una gráfica cree con srcdoc (heredaría la política) ni en un atributo
// on*. Así ese código no consigue una ventana nueva con los constructores de WebRTC que runtime.js quita. Los hashes
// solo están aquí, junto a los scripts: la cabecera de index.html en next.config.ts admite scripts en línea y no lee
// este documento, y el navegador exige las dos políticas, así que decide este <meta>. Por eso va en <head>, antes de
// cualquier script. Después de regenerar no hay que reiniciar ni reconstruir nada.
//
// Cuándo ejecutarlo (`node scripts/build-chart-sandbox.mjs`): después de copiar una versión nueva de una biblioteca
// a public/chart-sandbox/vendor/, después de reemplazar bloque-base.js y después de cualquier cambio en runtime.js.
// El test sandboxAssets.test.ts falla si index.html no coincide con sus fuentes.
//
// Determinista (sin fechas). Si una fuente contiene `</script`, `<script` o `<!--` no escribe nada y sale con 1:
// esas secuencias romperían un script en línea.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SANDBOX_DIR = path.join(ROOT, "public/chart-sandbox");

/** Los seis scripts, en el orden en que deben ejecutarse. */
export const SOURCES = [
  "vendor/d3.min.js",
  "vendor/plot.umd.min.js",
  "vendor/d3-sankey.min.js",
  "vendor/topojson-client.min.js",
  "bloque-base.js",
  "runtime.js",
];

/** Secuencias que cerrarían o alterarían un <script> en línea. */
export const FORBIDDEN = [/<\/script/i, /<script/i, /<!--/i];

/** El hash de cada fuente, en orden, como fuente de CSP ('sha256-…'). */
export function scriptHashes(sources) {
  return sources.map(({ text }) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`);
}

const head = (scriptSrc) => `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; ${scriptSrc}; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; media-src 'none'; object-src 'none'; child-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'"
    />
    <style>
      html,
      body {
        margin: 0;
        height: 100%;
      }
      body {
        box-sizing: border-box;
        padding: 8px;
        overflow: auto;
      }
      #grafica figure {
        margin: 0;
      }
      #grafica svg {
        max-width: 100%;
        height: auto;
      }
    </style>
  </head>
  <body>
    <main id="grafica"></main>
`;

const TAIL = `  </body>
</html>
`;

/** Devuelve, por cada fuente que contiene una secuencia prohibida, su nombre, la secuencia hallada y su posición. */
export function findForbidden(sources) {
  const found = [];
  for (const { file, text } of sources) {
    for (const pattern of FORBIDDEN) {
      const match = pattern.exec(text);
      if (match) found.push({ file, sequence: match[0], index: match.index });
    }
  }
  return found;
}

/** Arma el documento a partir de [{ file, text }] en orden. Lanza si alguna fuente no cabe en línea. */
export function buildDocument(sources) {
  const bad = findForbidden(sources);
  if (bad.length > 0) {
    throw new Error(
      `No se puede poner en línea (contiene </script, <script o <!--):\n` +
        bad.map(({ file, sequence, index }) => `${file}: «${sequence}» en la posición ${index}`).join("\n"),
    );
  }
  const scriptSrc = `script-src ${scriptHashes(sources).join(" ")} 'unsafe-eval'`;
  return head(scriptSrc) + sources.map(({ text }) => `    <script>${text}</script>\n`).join("") + TAIL;
}

function main() {
  const sources = SOURCES.map((file) => ({ file, text: fs.readFileSync(path.join(SANDBOX_DIR, file), "utf8") }));
  let html;
  try {
    html = buildDocument(sources);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  fs.writeFileSync(path.join(SANDBOX_DIR, "index.html"), html);
  console.log(`public/chart-sandbox/index.html escrito (${Buffer.byteLength(html)} bytes, ${sources.length} scripts en línea)`);
}

// import.meta.url es la ruta real (sin enlaces simbólicos); argv[1] conserva la ruta tal como se escribió.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
