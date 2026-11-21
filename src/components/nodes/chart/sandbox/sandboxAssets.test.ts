/**
 * Archivos del sandbox de gráficas: copias de las bibliotecas idénticas a las instaladas, el documento sin script
 * en línea y con su CSP, y las cabeceras de next.config.ts. Si se actualiza una biblioteca, vuelve a copiar su
 * archivo de `node_modules/<paquete>/dist/` con `cp`.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../../../next.config";

const ROOT = path.resolve(__dirname, "../../../../..");
const SANDBOX_DIR = path.join(ROOT, "public/chart-sandbox");

const VENDOR = [
  { file: "d3.min.js", pkg: "d3", source: "dist/d3.min.js" },
  { file: "plot.umd.min.js", pkg: "@observablehq/plot", source: "dist/plot.umd.min.js" },
  { file: "d3-sankey.min.js", pkg: "d3-sankey", source: "dist/d3-sankey.min.js" },
  { file: "topojson-client.min.js", pkg: "topojson-client", source: "dist/topojson-client.min.js" },
];

/** La política esperada, directiva por directiva (cabecera HTTP). */
const CSP_HEADER = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval'",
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

  it("carga los seis scripts en orden, sin script en línea", () => {
    const scripts = Array.from(doc.querySelectorAll("script"));
    expect(scripts.map((script) => script.getAttribute("src"))).toEqual([
      "vendor/d3.min.js",
      "vendor/plot.umd.min.js",
      "vendor/d3-sankey.min.js",
      "vendor/topojson-client.min.js",
      "bloque-base.js",
      "runtime.js",
    ]);
    for (const script of scripts) {
      expect(script.textContent).toBe("");
      // Scripts clásicos, en orden: sin type="module", async ni defer.
      expect(script.hasAttribute("type") || script.hasAttribute("async") || script.hasAttribute("defer")).toBe(false);
    }
    const handlers = Array.from(doc.querySelectorAll("*")).flatMap((element) =>
      element.getAttributeNames().filter((name) => name.toLowerCase().startsWith("on")),
    );
    expect(handlers).toEqual([]);
    expect(html).not.toMatch(/javascript:/i);
  });

  it("no tiene direcciones absolutas", () => {
    const urls = Array.from(doc.querySelectorAll("[src], [href]")).map(
      (element) => element.getAttribute("src") ?? element.getAttribute("href") ?? "",
    );
    for (const url of urls) {
      expect(url).not.toMatch(/^(?:[a-z][a-z0-9+.-]*:|\/)/i);
    }
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("tiene <main id=\"grafica\"> vacío y ningún texto propio", () => {
    const main = doc.querySelector("main#grafica");
    expect(main).not.toBeNull();
    expect(main?.childNodes.length).toBe(0);
    expect(doc.body.textContent?.trim()).toBe("");
  });

  it("su CSP <meta> repite la cabecera sin sandbox ni frame-ancestors", () => {
    const metas = doc.querySelectorAll('meta[http-equiv="Content-Security-Policy"]');
    expect(metas).toHaveLength(1);
    const expected = CSP_HEADER.filter((d) => !["sandbox", "frame-ancestors"].includes(directiveName(d)));
    expect(directives(metas[0].getAttribute("content") ?? "")).toEqual(expected);
  });
});

describe("next.config.ts", () => {
  it("conserva reactStrictMode y turbopack", () => {
    expect(nextConfig.reactStrictMode).toBe(true);
    expect(nextConfig.turbopack?.root).toBe(ROOT);
  });

  it("manda las cabeceras del sandbox solo en /chart-sandbox/:path*", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    const [rule] = rules;
    expect(rule.source).toBe("/chart-sandbox/:path*");
    expect(rule.headers.map((header) => header.key).sort()).toEqual(
      ["Content-Security-Policy", "Referrer-Policy", "X-Content-Type-Options"].sort(),
    );
    const value = (key: string) => rule.headers.find((header) => header.key === key)?.value ?? "";
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("Referrer-Policy")).toBe("no-referrer");

    const csp = value("Content-Security-Policy");
    expect(csp).not.toContain("\n");
    expect(directives(csp)).toEqual(CSP_HEADER);
    expect(rule.headers.some((header) => /cross-origin-resource-policy/i.test(header.key))).toBe(false);
  });
});
