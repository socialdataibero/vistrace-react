import type { NextConfig } from "next";

// Política de la carpeta donde corre el código de las gráficas (public/chart-sandbox/), con un script-src dado.
// `sandbox` mantiene opaco su origen también cuando se abre la dirección directamente (una ruta con un carácter
// codificado no recibe esta cabecera: ver docs/GUIA-FRONTEND.md, sección 7). El resto corta las peticiones de red
// ordinarias, no todas (ver la misma sección). Los scripts van en línea en index.html (lo genera
// scripts/build-chart-sandbox.mjs) y la política no lleva direcciones para ellos: WebKit (Safari) no hace coincidir
// 'self' con nada bajo un origen opaco sobre http. Sin ninguna dirección permitida no se puede cargar un script desde
// ningún sitio. Sin Cross-Origin-Resource-Policy: con origen opaco, `same-origin` bloquearía sus propios recursos.
const chartSandboxDirectives = (scriptSrc: string) =>
  [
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
  ].join("; ");

// Política del documento (index.html). 'unsafe-eval' es necesario porque ejecutar el código es su propósito. La
// cabecera admite scripts en línea, pero el <meta> de index.html lleva en script-src el hash de cada uno de sus seis
// scripts. El navegador aplica la cabecera y el <meta> a la vez y un script tiene que pasar las dos, así que solo
// corren esos seis: ningún otro script en línea, ni en un marco hijo creado con srcdoc (hereda las dos) ni en un
// atributo on*. Los hashes no van en la cabecera porque Next la fija al arrancar el servidor o al construir la app:
// después de regenerar index.html quedaría con los hashes viejos y el documento no correría. Así, regenerar
// index.html no pide reiniciar ni reconstruir nada. El <meta> repite estas directivas menos `sandbox` y
// `frame-ancestors` (no se permiten en <meta>).
const chartSandboxCsp = chartSandboxDirectives("'unsafe-inline' 'unsafe-eval'");

// Política del resto de la carpeta (las bibliotecas de vendor/, runtime.js, la página de no encontrado de Next):
// ningún script corre. Solo index.html lleva el <meta> que reduce los scripts en línea a los seis de sus hashes; una
// página HTML de esta carpeta sin ese <meta> (por ejemplo, la de no encontrado, a la que el código puede navegar su
// marco) no debe correr los suyos.
const chartSandboxRestCsp = chartSandboxDirectives("'none'");

// Política de las páginas de la app: solo admite marcos de su propio origen. frame-src rige toda navegación de un
// marco anidado, también la que inicia el propio marco, así que el código de una gráfica no puede navegar su marco
// (o seguir un enlace) a otro sitio. En Chrome y WebKit el marco carga una página de error, una segunda carga que
// CodeChartSurface reporta como error del entorno; en Firefox la navegación no ocurre y la gráfica sigue. El
// único iframe de la app es el del sandbox, que es de su mismo origen; la política no lleva otras directivas, así que
// no restringe nada más.
const appPagesCsp = ["frame-src 'self'"].join("; ");

const chartSandboxHeaders = (csp: string) => [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: __dirname,
  },
  // El orden importa: si dos reglas ponen la misma cabecera en una ruta, Next deja la de la última. La de las páginas
  // no alcanza /chart-sandbox/; la del documento va después de la de la carpeta.
  //
  // Límite conocido: Next compara estas reglas sin distinguir mayúsculas. Una dirección que solo difiere de
  // /chart-sandbox/index.html en mayúsculas (por ejemplo /chart-sandbox/INDEX.HTML) recibe la política del documento,
  // y el servidor la contesta con su página de no encontrado: los scripts en línea de esa página pueden correr. No se
  // encontró forma de que el código de una gráfica ponga código suyo en ella: Next escapa la ruta y la consulta.
  async headers() {
    return [
      {
        source: "/((?!chart-sandbox(?:/|$)).*)",
        headers: [{ key: "Content-Security-Policy", value: appPagesCsp }],
      },
      {
        source: "/chart-sandbox/:path*",
        headers: chartSandboxHeaders(chartSandboxRestCsp),
      },
      {
        source: "/chart-sandbox/index.html",
        headers: chartSandboxHeaders(chartSandboxCsp),
      },
    ];
  },
};

export default nextConfig;
