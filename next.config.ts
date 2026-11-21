import type { NextConfig } from "next";

// Política del documento aislado donde corre el código de las gráficas (public/chart-sandbox/). `sandbox` mantiene
// opaco su origen aunque alguien abra la dirección directamente; el resto corta su acceso a la red. 'unsafe-eval'
// es necesario porque ejecutar el código es su propósito. Los scripts van en línea en index.html (lo genera
// scripts/build-chart-sandbox.mjs) y la política no lleva direcciones para ellos: WebKit (Safari) no hace coincidir
// 'self' con nada bajo un origen opaco sobre http. Sin ninguna dirección permitida no se puede cargar un script
// desde ningún sitio, lo que es más estricto que antes. Sin Cross-Origin-Resource-Policy: con origen opaco,
// `same-origin` bloquearía sus propios recursos. El <meta> de index.html repite estas directivas menos `sandbox` y
// `frame-ancestors` (no se permiten en <meta>).
const chartSandboxCsp = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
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

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: __dirname,
  },
  async headers() {
    return [
      {
        source: "/chart-sandbox/:path*",
        headers: [
          { key: "Content-Security-Policy", value: chartSandboxCsp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
