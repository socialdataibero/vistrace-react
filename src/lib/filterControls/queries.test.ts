import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OPTIONS_LIMIT, buildBoundsSql, buildDistinctCountSql, buildDistinctValuesSql, quoteIdent } from "./queries";

const UPSTREAM = `WITH "_node_a" AS (SELECT * FROM "ventas") SELECT * FROM "_node_a" WHERE "x" = 'it''s'`;

describe("quoteIdent", () => {
  it("wraps in double quotes and doubles inner double quotes", () => {
    expect(quoteIdent("lengua")).toBe('"lengua"');
    expect(quoteIdent("año con espacio")).toBe('"año con espacio"');
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(quoteIdent('"')).toBe('""""');
    expect(quoteIdent("it's")).toBe(`"it's"`);
    expect(quoteIdent("")).toBe('""');
  });
});

describe("auxiliary query builders", () => {
  it("builds the options query exactly, limited to OPTIONS_LIMIT + 1 by default", () => {
    expect(OPTIONS_LIMIT).toBe(500);
    expect(buildDistinctValuesSql(UPSTREAM, "lengua")).toBe(
      `SELECT CAST("lengua" AS VARCHAR) AS v, COUNT(*) AS n FROM (${UPSTREAM}) AS _s WHERE "lengua" IS NOT NULL GROUP BY 1 ORDER BY 1 LIMIT 501`
    );
    expect(buildDistinctValuesSql("SELECT 1 AS c", "c", 9)).toBe(
      `SELECT CAST("c" AS VARCHAR) AS v, COUNT(*) AS n FROM (SELECT 1 AS c) AS _s WHERE "c" IS NOT NULL GROUP BY 1 ORDER BY 1 LIMIT 9`
    );
  });

  it("builds the distinct count and bounds queries exactly", () => {
    expect(buildDistinctCountSql(UPSTREAM, "lengua")).toBe(
      `SELECT COUNT(DISTINCT "lengua") AS total FROM (${UPSTREAM}) AS _s`
    );
    expect(buildBoundsSql(UPSTREAM, "anio")).toBe(
      `SELECT MIN("anio") AS lo, MAX("anio") AS hi, COUNT(DISTINCT "anio") AS d FROM (${UPSTREAM}) AS _s`
    );
  });

  it("quotes identifiers in every builder", () => {
    expect(buildDistinctValuesSql("S", 'a"b')).toBe(
      `SELECT CAST("a""b" AS VARCHAR) AS v, COUNT(*) AS n FROM (S) AS _s WHERE "a""b" IS NOT NULL GROUP BY 1 ORDER BY 1 LIMIT 501`
    );
    expect(buildDistinctCountSql("S", 'x" OR 1=1 --')).toBe(`SELECT COUNT(DISTINCT "x"" OR 1=1 --") AS total FROM (S) AS _s`);
    expect(buildBoundsSql("S", 'q"')).toBe(`SELECT MIN("q""") AS lo, MAX("q""") AS hi, COUNT(DISTINCT "q""") AS d FROM (S) AS _s`);
  });

  it("rejects a limit that is not a positive integer", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => buildDistinctValuesSql("S", "c", bad)).toThrow(RangeError);
    }
  });
});

describe("library boundary", () => {
  it("imports nothing from the app except types from @/types/nodes", () => {
    const dir = path.dirname(new URL(import.meta.url).pathname);
    const sources = fs.readdirSync(dir).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
    expect(sources.sort()).toEqual(["columnKinds.ts", "describe.ts", "encoding.ts", "index.ts", "queries.ts", "types.ts"]);
    for (const file of sources) {
      const text = fs.readFileSync(path.join(dir, file), "utf8");
      const specifiers = [...text.matchAll(/(?:import|export)[^"';]*?from\s+["']([^"']+)["']/g)].map((match) => match[1]);
      for (const specifier of specifiers) {
        expect(specifier === "@/types/nodes" || specifier.startsWith("./"), `${file} imports ${specifier}`).toBe(true);
      }
      const appImports = [...text.matchAll(/import\s+(type\s+)?[^;]*?from\s+["']@\/types\/nodes["']/g)];
      for (const match of appImports) {
        expect(match[1], `${file} must import @/types/nodes as types only`).toBeTruthy();
      }
    }
  });
});
