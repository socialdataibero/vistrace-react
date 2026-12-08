import { describe, expect, it } from "vitest";
import type { ColumnInfo } from "@/types/nodes";
import { installJsdomStubs } from "../../goldens/jsdomStubs";
import { readChartSettings } from "../../chartSettings";
import { configFor, prepareBoth } from "../equivalence/matrix";
import { generateChartCode } from "../generate";

/**
 * Cost of one generation: at the server cap of 10,000 rows, with the rows already prepared (the callers keep both
 * preparations in memos), `generateChartCode` must take under 25 ms on average over 3 runs, so that opening «Código»
 * never stalls the page. The bound is generous (a few milliseconds is usual); it fails if grouping turns quadratic.
 */
const col = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });
const COLUMNS = [col("cat", "VARCHAR"), col("val", "DOUBLE"), col("grp", "VARCHAR"), col("fecha", "DATE")];
const rowsOf = (n: number, cats: number) =>
  Array.from({ length: n }, (_, i) => ({ cat: `Cat ${i % cats}`, val: (i * 37) % 1001, grp: `G${i % 5}`, fecha: new Date(Date.UTC(2020, 0, 1) + i * 86_400_000).toJSON() }));

const CONFIGS = [
  ["bar", configFor("vertical-bar", { xColumn: "cat", yColumn: "val" })],
  ["bar with order and colour", configFor("vertical-bar", { xColumn: "cat", yColumn: "val", colorColumn: "grp" }, { order: "desc", showValues: true })],
  ["dot comparison with order and colour", configFor("dot-comparison", { xColumn: "cat", yColumn: "val", colorColumn: "grp" }, { order: "desc", showValues: true })],
  ["line with dates", configFor("line-chart", { xColumn: "fecha", yColumn: "val" })],
  ["stacked with order", configFor("stacked-bar", { xColumn: "cat", yColumn: "val", colorColumn: "grp" }, { order: "desc" })],
] as const;

const RUNS = 3;
const LIMIT_MS = 25;

describe("clean code: cost of one generation at 10,000 rows", () => {
  for (const cats of [60, 2]) {
    const rows = prepareBoth(rowsOf(10_000, cats), COLUMNS);
    it.each(CONFIGS.map(([name, config]) => [name, config] as const))(`%s, ${cats} categories`, (_name, config) => {
      const input = { config, columns: COLUMNS, settings: readChartSettings(config), rows };
      const restore = installJsdomStubs({ width: 400, height: 220 });
      try {
        expect(generateChartCode(input).kind).toBe("code"); // warm-up, outside the measure
        const start = performance.now();
        for (let i = 0; i < RUNS; i++) generateChartCode(input);
        const average = (performance.now() - start) / RUNS;
        expect(average).toBeLessThan(LIMIT_MS);
      } finally {
        restore();
      }
    }, 60000);
  }
});
