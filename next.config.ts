import type { NextConfig } from "next";

// Política del documento aislado donde corre el código de las gráficas (public/chart-sandbox/). `sandbox` mantiene
// opaco su origen aunque alguien abra la dirección directamente; el resto corta su acceso a la red. 'unsafe-eval'
// es necesario porque ejecutar el código es su propósito. Sin Cross-Origin-Resource-Policy: con origen opaco,
// `same-origin` bloquearía sus propios scripts. El <meta> de index.html repite estas directivas menos `sandbox` y
// `frame-ancestors` (no se permiten en <meta>).
const chartSandboxCsp = [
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
