import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// eslint-config-next ya registra el plugin "jsx-a11y" (solo con 6 reglas). Lo tomamos de ahí para
// activar el conjunto "recommended" completo sin agregar una dependencia.
const jsxA11yPlugin = nextVitals.find((entry) => entry.plugins?.["jsx-a11y"])?.plugins["jsx-a11y"];

// Las reglas de accesibilidad entran como avisos (warn): señalan el problema sin bloquear `npm run lint`.
// Cuando el conteo llegue a cero se pueden subir a "error".
const a11yRulesAsWarnings = Object.fromEntries(
  Object.entries(jsxA11yPlugin?.configs?.recommended?.rules ?? {}).flatMap(([name, setting]) => {
    const [severity, ...options] = Array.isArray(setting) ? setting : [setting];
    if (severity === "off" || severity === 0) return [];
    return [[name, ["warn", ...options]]];
  }),
);

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{jsx,tsx}"],
    ignores: ["**/*.test.tsx"],
    rules: a11yRulesAsWarnings,
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored DuckDB worker bundles.
    "public/duckdb/**",
    // Sandbox de gráficas: bibliotecas de terceros y el bloque base de la casa, copiados tal cual.
    "public/chart-sandbox/vendor/**",
    "public/chart-sandbox/bloque-base.js",
  ]),
]);

export default eslintConfig;
