import { describe, expect, it } from "vitest";
import { prependCtes } from "@/engine/withClause";

const upstream = ['"_node_a" AS (SELECT 1 AS x)'];

describe("prependCtes", () => {
  it("returns the query unchanged without upstream nodes", () => {
    expect(prependCtes([], "WITH t AS (SELECT 1) SELECT * FROM t")).toBe("WITH t AS (SELECT 1) SELECT * FROM t");
  });

  it("adds a WITH list to a plain query", () => {
    expect(prependCtes(upstream, 'SELECT * FROM "_node_a"')).toBe('WITH "_node_a" AS (SELECT 1 AS x) SELECT * FROM "_node_a"');
  });

  it("merges the upstream CTEs into the query's own WITH list", () => {
    expect(prependCtes(upstream, '  -- totals\n with t AS (SELECT * FROM "_node_a") SELECT * FROM t'))
      .toBe('WITH "_node_a" AS (SELECT 1 AS x), t AS (SELECT * FROM "_node_a") SELECT * FROM t');
  });

  it("keeps RECURSIVE for the merged list", () => {
    expect(prependCtes(upstream, "WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < 3) SELECT * FROM r"))
      .toBe('WITH RECURSIVE "_node_a" AS (SELECT 1 AS x), r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r WHERE n < 3) SELECT * FROM r');
  });

  it("does not treat a column named like the keyword as a WITH list", () => {
    expect(prependCtes(upstream, "SELECT width FROM t")).toBe('WITH "_node_a" AS (SELECT 1 AS x) SELECT width FROM t');
  });
});
