/**
 * Archivos del sandbox de gráficas: copias de las bibliotecas idénticas a las instaladas, el documento con sus
 * scripts en línea y su CSP, y las cabeceras de next.config.ts. Si se actualiza una biblioteca, vuelve a copiar su
 * archivo de `node_modules/<paquete>/dist/` con `cp` y ejecuta `node scripts/build-chart-sandbox.mjs`.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../../../next.config";

const ROOT = path.resolve(__dirname, "../../../../..");
const SANDBOX_DIR = path.join(ROOT, "public/chart-sandbox");

/** Los seis scripts de index.html, en orden: cada uno va en línea con el contenido exacto de su archivo. */
const SCRIPT_FILES = [
  "vendor/d3.min.js",
  "vendor/plot.umd.min.js",
  "vendor/d3-sankey.min.js",
  "vendor/topojson-client.min.js",
  "bloque-base.js",
  "runtime.js",
];

const VENDOR = [
  { file: "d3.min.js", pkg: "d3", source: "dist/d3.min.js" },
  { file: "plot.umd.min.js", pkg: "@observablehq/plot", source: "dist/plot.umd.min.js" },
  { file: "d3-sankey.min.js", pkg: "d3-sankey", source: "dist/d3-sankey.min.js" },
  { file: "topojson-client.min.js", pkg: "topojson-client", source: "dist/topojson-client.min.js" },
];

/** El hash de cada uno de los seis scripts, en orden: lo único que script-src deja correr en línea. */
const SCRIPT_HASHES = SCRIPT_FILES.map(
  (file) => `'sha256-${createHash("sha256").update(fs.readFileSync(path.join(SANDBOX_DIR, file), "utf8"), "utf8").digest("base64")}'`,
);

/**
 * Las directivas de las dos políticas de cabecera de /chart-sandbox/, con un script-src dado. Solo cambia script-src:
 * el documento admite scripts en línea (el <meta> los reduce a los seis de sus hashes); el resto de la carpeta, ninguno.
 */
const sandboxDirectives = (scriptSrc: string) => [
  "sandbox allow-scripts",
  "default-src 'none'",
  `script-src ${scriptSrc}`,
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "child-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
];

/** Cabecera de /chart-sandbox/index.html. */
const CSP_DOCUMENT = sandboxDirectives("'unsafe-inline' 'unsafe-eval'");

/** Cabecera del resto de /chart-sandbox/ (bibliotecas, página de no encontrado): ningún script. */
const CSP_REST = sandboxDirectives("'none'");

/** Cabecera de las páginas de la app. */
const CSP_PAGES = ["frame-src 'self'"];

/** script-src del <meta>: el hash de cada uno de los seis scripts, en orden, y 'unsafe-eval'; nada más. */
const META_SCRIPT_SRC = `script-src ${SCRIPT_HASHES.join(" ")} 'unsafe-eval'`;

/** El <meta> esperado: la política del documento sin sandbox ni frame-ancestors y con los hashes en script-src. */
const CSP_META = CSP_DOCUMENT.filter((d) => !d.startsWith("sandbox ") && !d.startsWith("frame-ancestors ")).map((d) =>
  d.startsWith("script-src ") ? META_SCRIPT_SRC : d,
);

/** Las tres reglas de next.config.ts, en su orden: si dos ponen la misma cabecera en una ruta, Next deja la última. */
const PAGES_SOURCE = "/((?!chart-sandbox(?:/|$)).*)";
const RULE_SOURCES = [PAGES_SOURCE, "/chart-sandbox/:path*", "/chart-sandbox/index.html"];

const directives = (policy: string) =>
  policy
    .split(";")
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter(Boolean);

const directiveName = (directive: string) => directive.split(" ")[0];

describe("copias de las bibliotecas", () => {
  it.each(VENDOR)("$file es idéntica a la de $pkg y su versión coincide", ({ file, pkg, source }) => {
    const copy = fs.readFileSync(path.join(SANDBOX_DIR, "vendor", file));
    const original = fs.readFileSync(path.join(ROOT, "node_modules", pkg, source));
    expect(copy.equals(original)).toBe(true);

    const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", pkg, "package.json"), "utf8"));
    const firstLine = copy.toString("utf8").split("\n")[0];
    expect(firstLine).toMatch(/^\/\/ /);
    expect(firstLine).toContain(`v${version} `);
  });

  it("las licencias de los cuatro paquetes acompañan a las copias", () => {
    const licenses = fs.readFileSync(path.join(SANDBOX_DIR, "vendor/THIRD-PARTY-LICENSES.txt"), "utf8");
    for (const { pkg } of VENDOR) {
      const license = fs.readFileSync(path.join(ROOT, "node_modules", pkg, "LICENSE"), "utf8");
      expect(licenses).toContain(`==== ${pkg} `);
      expect(licenses).toContain(license.trim());
    }
  });

  it("el bloque base es la copia de la casa con su línea de aviso", () => {
    const text = fs.readFileSync(path.join(SANDBOX_DIR, "bloque-base.js"), "utf8");
    const [first, second] = text.split("\n");
    expect(first).toMatch(/^\/\/ .*bloque base.*2026-11-20/);
    expect(second).toBe("// ======================================================================");
    expect(text).toContain("function aplicarTema(modo)");
    expect(text).toContain("function gruposDeColor(presentes, orden)");
  });
});

describe("index.html", () => {
  const html = fs.readFileSync(path.join(SANDBOX_DIR, "index.html"), "utf8");
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("es un documento en español con su codificación", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(doc.documentElement.getAttribute("lang")).toBe("es");
    expect(doc.querySelector("meta[charset]")?.getAttribute("charset")?.toLowerCase()).toBe("utf-8");
  });

  // El marcado fuera de los <script>: d3 y Plot llevan cadenas como http://www.w3.org/... que no cuentan.
  const markup = html.replace(/<script>[\s\S]*?<\/script>/g, "<script></script>");

  it("lleva los seis scripts en línea, en orden, idénticos a sus archivos", () => {
    const scripts = Array.from(doc.querySelectorAll("script"));
    expect(scripts).toHaveLength(SCRIPT_FILES.length);
    scripts.forEach((script, index) => {
      const file = SCRIPT_FILES[index];
      const source = fs.readFileSync(path.join(SANDBOX_DIR, file), "utf8");
      if (script.textContent !== source) {
        throw new Error(`public/chart-sandbox/index.html no coincide con ${file}: ejecuta node scripts/build-chart-sandbox.mjs`);
      }
      // Scripts clásicos, en orden: sin type="module", async, defer ni src.
      expect(script.getAttributeNames()).toEqual([]);
    });
  });

  it("ningún elemento tiene src o href ni atributos on*", () => {
    expect(doc.querySelectorAll("[src], [href]")).toHaveLength(0);
    const handlers = Array.from(doc.querySelectorAll("*")).flatMap((element) =>
      element.getAttributeNames().filter((name) => name.toLowerCase().startsWith("on")),
    );
    expect(handlers).toEqual([]);
  });

  it("el marcado fuera de los scripts no tiene javascript: ni direcciones absolutas", () => {
    expect(markup).not.toMatch(/javascript:/i);
    expect(markup).not.toMatch(/https?:\/\//);
  });

  it("tiene <main id=\"grafica\"> vacío y ningún texto propio", () => {
    const main = doc.querySelector("main#grafica");
    expect(main).not.toBeNull();
    expect(main?.childNodes.length).toBe(0);
    // Fuera de los scripts no hay texto.
    const bodyText = Array.from(doc.body.childNodes)
      .filter((node) => node.nodeName !== "SCRIPT")
      .map((node) => node.textContent ?? "")
      .join("");
    expect(bodyText.trim()).toBe("");
  });

  it("script-src deja correr solo los seis scripts (por su hash), nunca otro script en línea", () => {
    const meta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "";
    const scriptSrc = directives(meta).find((d) => directiveName(d) === "script-src") ?? "";
    // Sin 'unsafe-inline': un marco hijo (srcdoc) o un atributo on* que agregue el código no corre.
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc.split(" ").slice(1)).toEqual([...SCRIPT_HASHES, "'unsafe-eval'"]);
    const enLinea = Array.from(doc.querySelectorAll("script")).map(
      (script) => `'sha256-${createHash("sha256").update(script.textContent ?? "", "utf8").digest("base64")}'`,
    );
    expect(enLinea).toEqual(SCRIPT_HASHES);
  });

  it("su CSP <meta> es la política del documento sin sandbox ni frame-ancestors, con los hashes en script-src", () => {
    const metas = doc.querySelectorAll('meta[http-equiv="Content-Security-Policy"]');
    expect(metas).toHaveLength(1);
    expect(directives(metas[0].getAttribute("content") ?? "")).toEqual(CSP_META);
  });

  // La cabecera del documento admite scripts en línea: solo el <meta> los reduce a los seis. El navegador atiende un
  // <meta> CSP solo dentro de <head>, y rige desde donde aparece: un script anterior a él no pasaría por los hashes.
  it("el <meta> CSP está en <head> y antes de él solo van el doctype, <html>, <head> y <meta charset>", () => {
    const meta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(meta?.parentElement).toBe(doc.head);
    const hijos = Array.from(doc.head.children);
    expect(hijos.slice(0, hijos.indexOf(meta!)).map((element) => element.outerHTML)).toEqual(['<meta charset="utf-8">']);
    // También en el texto, que es lo que lee el navegador.
    const antes = html.slice(0, html.indexOf('http-equiv="Content-Security-Policy"'));
    expect(antes.replace(/\s+/g, " ").trim()).toBe('<!doctype html> <html lang="es"> <head> <meta charset="utf-8" /> <meta');
  });

  it("en el <meta>, lo único que decide qué scripts corren son default-src 'none' y script-src con hashes y 'unsafe-eval'", () => {
    const meta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "";
    const deScripts = directives(meta).filter((d) =>
      ["default-src", "script-src", "script-src-elem", "script-src-attr"].includes(directiveName(d)),
    );
    expect(deScripts).toEqual(["default-src 'none'", META_SCRIPT_SRC]);
    const fuentes = deScripts[1].split(" ").slice(1);
    for (const fuente of fuentes) expect(fuente, fuente).toMatch(/^(?:'sha256-[A-Za-z0-9+/]{43}='|'unsafe-eval')$/);
  });
});

describe("next.config.ts", () => {
  it("conserva reactStrictMode y turbopack", () => {
    expect(nextConfig.reactStrictMode).toBe(true);
    expect(nextConfig.turbopack?.root).toBe(ROOT);
  });

  it("tiene tres reglas de cabeceras, en este orden: páginas, carpeta del sandbox, documento del sandbox", async () => {
    const rules = await nextConfig.headers!();
    expect(rules.map((rule) => rule.source)).toEqual(RULE_SOURCES);
  });

  // Las páginas de la app solo aceptan marcos de su propio origen. frame-src rige toda navegación de un marco
  // anidado, también la que el propio marco inicia: el código de una gráfica no puede navegar su marco (ni seguir un
  // enlace) a otro sitio. No restringe nada más.
  it("las páginas de la app llevan una CSP con solo frame-src 'self'", async () => {
    const [pages] = await nextConfig.headers!();
    expect(pages.headers).toEqual([{ key: "Content-Security-Policy", value: CSP_PAGES.join("; ") }]);
  });

  it.each([
    ["/chart-sandbox/:path*", CSP_REST],
    ["/chart-sandbox/index.html", CSP_DOCUMENT],
  ])("%s lleva su CSP exacta, nosniff y no-referrer", async (source, expected) => {
    const rule = (await nextConfig.headers!()).find((r) => r.source === source)!;
    expect(rule.headers.map((header) => header.key)).toEqual([
      "Content-Security-Policy",
      "X-Content-Type-Options",
      "Referrer-Policy",
    ]);
    const value = (key: string) => rule.headers.find((header) => header.key === key)?.value ?? "";
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("Referrer-Policy")).toBe("no-referrer");
    const csp = value("Content-Security-Policy");
    expect(csp).not.toContain("\n");
    expect(directives(csp)).toEqual(expected);
  });

  /**
   * La CSP que recibe una ruta, como la calcula el servidor de Next: compara cada regla con el emparejador de Next y
   * las opciones del servidor (server/lib/router-utils/filesystem.js: strict, removeUnnamedParams y, sin
   * caseSensitiveRoutes, sin distinguir mayúsculas) y, si varias ponen la misma cabecera, se queda con la de la última.
   */
  async function cspFor(ruta: string) {
    let csp: string | undefined;
    for (const rule of await nextConfig.headers!()) {
      if (getPathMatch(rule.source, { strict: true, removeUnnamedParams: true })(ruta) === false) continue;
      for (const header of rule.headers) if (header.key === "Content-Security-Policy") csp = header.value;
    }
    return csp === undefined ? undefined : directives(csp);
  }

  it.each([
    ...["/", "/a/b", "/chart-sandboxx", "/api/x"].map((ruta) => [ruta, "páginas", CSP_PAGES] as const),
    ...["/chart-sandbox", "/chart-sandbox/vendor/d3.min.js", "/chart-sandbox/no-existe.html", "/chart-sandbox/runtime.js"].map(
      (ruta) => [ruta, "resto de la carpeta", CSP_REST] as const,
    ),
    ["/chart-sandbox/index.html", "documento", CSP_DOCUMENT] as const,
  ])("%s recibe la CSP de %s", async (ruta, _nombre, expected) => {
    expect(await cspFor(ruta)).toEqual(expected);
  });

  // Límite conocido: Next compara las reglas sin distinguir mayúsculas. Una dirección que solo difiere de index.html
  // en mayúsculas recibe la política del documento aunque el servidor la conteste con su página de no encontrado;
  // los scripts en línea de esa página pueden correr. No se encontró forma de que el código de una gráfica ponga código
  // suyo en ella: Next escapa la ruta y la consulta.
  it.each(["/chart-sandbox/INDEX.HTML", "/CHART-SANDBOX/index.html"])("límite: %s recibe la CSP del documento", async (ruta) => {
    expect(await cspFor(ruta)).toEqual(CSP_DOCUMENT);
  });
});
