import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChartConfig, ColumnInfo } from "@/types/nodes";
import { ChartSetupError } from "../chartUtils";
import { prepareRows } from "../sandbox/sandboxProtocol";

// The resolver reads the rows through the page's own helpers; on very large inputs those can overflow the stack
// (`Math.max(...values)`). Here it is made to fail on demand, so the cases stay small and fast.
const resolver = vi.hoisted(() => ({ fail: null as (() => never) | null }));

vi.mock("./clean/resolve", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./clean/resolve")>();
  return {
    ...actual,
    resolveChartProgram: (...args: Parameters<typeof actual.resolveChartProgram>) => {
      if (resolver.fail) resolver.fail();
      return actual.resolveChartProgram(...args);
    },
  };
});

import { generateChartCode } from "./generate";

const columns: ColumnInfo[] = [{ name: "cat", type: "VARCHAR", nullable: true }, { name: "val", type: "DOUBLE", nullable: true }];
const rows = [{ cat: "a", val: 1 }, { cat: "b", val: 2 }];
const input = () => ({
  config: { chartType: "bar", chartCatalogId: "vertical-bar", xColumn: "cat", yColumn: "val" } as ChartConfig,
  columns,
  settings: {},
  rows: { canonical: prepareRows(rows, columns, { temporalText: "canonical" }), lenient: prepareRows(rows, columns) },
});

afterEach(() => {
  resolver.fail = null;
});

describe("generateChartCode never throws", () => {
  it("gives code when nothing fails", () => {
    expect(generateChartCode(input()).kind).toBe("code");
  });

  it.each([
    ["a stack overflow", () => { throw new RangeError("Maximum call stack size exceeded"); }],
    ["any other error", () => { throw new TypeError("x is undefined"); }],
    ["a thrown value that is not an Error", () => { throw "boom"; }],
  ])("%s becomes a failed result", (_name, fail) => {
    resolver.fail = fail as () => never;
    let result: ReturnType<typeof generateChartCode> | undefined;
    expect(() => { result = generateChartCode(input()); }).not.toThrow();
    expect(result).toEqual({ kind: "failed" });
  });

  it("a setup error on the rows keeps its message", () => {
    const error = new ChartSetupError("grid-columns-invalid");
    resolver.fail = () => { throw error; };
    expect(generateChartCode(input())).toEqual({ kind: "setup", message: error.message });
  });
});
