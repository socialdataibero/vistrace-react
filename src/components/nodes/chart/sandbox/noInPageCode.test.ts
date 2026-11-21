import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Chart code runs only inside the sandbox (public/chart-sandbox/). Nothing under the chart folder may compile code
// in the app's page again.
const CHART_DIR = path.resolve(__dirname, "..");
const FORBIDDEN = [/AsyncFunction/, /new\s+Function\b/, /\beval\s*\(/];

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.(ts|tsx)$/.test(entry.name)) return [];
    return [full];
  });
}

describe("no chart code runs in the page", () => {
  it("finds the chart sources", () => {
    const files = sourceFiles(CHART_DIR).map((file) => path.relative(CHART_DIR, file));
    expect(files).toContain("ChartNode.tsx");
    expect(files).toContain(path.join("sandbox", "CodeChartSurface.tsx"));
  });

  it("no non-test file under src/components/nodes/chart/ uses AsyncFunction, new Function or eval(", () => {
    const offenders = sourceFiles(CHART_DIR).flatMap((file) => {
      const text = fs.readFileSync(file, "utf8");
      return FORBIDDEN.filter((pattern) => pattern.test(text)).map((pattern) => `${path.relative(CHART_DIR, file)}: ${pattern}`);
    });
    expect(offenders).toEqual([]);
  });
});
