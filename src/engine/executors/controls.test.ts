import { describe, expect, it } from "vitest";
import { executeControls } from "./controls";
import type { DAGNode, ExecutionContext } from "../types";
import type { ControlDefinition, QueryResult } from "@/types/nodes";

const EMPTY_RESULT: QueryResult = { columns: [], rows: [], totalRows: 0, sql: "" };

function makeContext(upstreamIds: string[] = ["up"]): ExecutionContext {
  return {
    executeQuery: async () => EMPTY_RESULT,
    getNodeResult: () => null,
    getNodeConfig: () => undefined,
    getNodeType: () => undefined,
    getUpstreamNodes: () => upstreamIds,
  };
}

type ControlInput = Omit<ControlDefinition, "id"> & { caseInsensitive?: unknown };

function makeNode(controls: ControlInput[]): DAGNode {
  return {
    id: "controls-1",
    type: "controls",
    config: { controls: controls.map((control, index) => ({ id: `c${index}`, ...control })) as ControlDefinition[] },
    inputIds: [],
    result: null,
    status: "idle",
    pageId: "page-1",
  };
}

async function run(controls: ControlInput[]): Promise<string> {
  return executeControls(makeNode(controls), makeContext());
}

const BASE = 'SELECT * FROM "_node_up"';

describe("executeControls: today's behaviour", () => {
  it("selects everything from the upstream when there are no controls", async () => {
    expect(await run([])).toBe(BASE);
    const node: DAGNode = { ...makeNode([]), config: {} as DAGNode["config"] };
    expect(await executeControls(node, makeContext())).toBe(BASE);
  });

  it("skips controls whose value is undefined, null or an empty string", async () => {
    expect(
      await run([
        { type: "dropdown", column: "a" },
        { type: "dropdown", column: "a", value: null },
        { type: "text", column: "b", value: "" },
        { type: "slider", column: "c", value: undefined },
        { type: "date", column: "d", value: null },
      ])
    ).toBe(BASE);
  });

  it("dropdown with a scalar value uses =", async () => {
    expect(await run([{ type: "dropdown", column: "estado", value: "Jalisco" }])).toBe(
      `${BASE} WHERE "estado" = 'Jalisco'`
    );
    expect(await run([{ type: "dropdown", column: "n", value: 5 }])).toBe(`${BASE} WHERE "n" = '5'`);
    expect(await run([{ type: "dropdown", column: "b", value: false }])).toBe(`${BASE} WHERE "b" = 'false'`);
  });

  it("slider with a scalar uses <= and with an array uses BETWEEN", async () => {
    expect(await run([{ type: "slider", column: "x", value: 10 }])).toBe(`${BASE} WHERE "x" <= 10`);
    expect(await run([{ type: "slider", column: "x", value: [1, "20"] }])).toBe(
      `${BASE} WHERE "x" BETWEEN 1 AND 20`
    );
  });

  it("text uses a case-sensitive LIKE", async () => {
    expect(await run([{ type: "text", column: "nombre", value: "ana" }])).toBe(
      `${BASE} WHERE "nombre" LIKE '%ana%'`
    );
  });

  it("date with a scalar uses = and with an array uses BETWEEN", async () => {
    expect(await run([{ type: "date", column: "f", value: "2024-01-01" }])).toBe(
      `${BASE} WHERE "f" = '2024-01-01'`
    );
    expect(await run([{ type: "date", column: "f", value: ["2024-01-01", "2024-12-31"] }])).toBe(
      `${BASE} WHERE "f" BETWEEN '2024-01-01' AND '2024-12-31'`
    );
  });

  it("escapes single quotes in values", async () => {
    expect(await run([{ type: "dropdown", column: "n", value: "O'Brien" }])).toBe(
      `${BASE} WHERE "n" = 'O''Brien'`
    );
    expect(await run([{ type: "text", column: "n", value: "d'a" }])).toBe(`${BASE} WHERE "n" LIKE '%d''a%'`);
    expect(await run([{ type: "date", column: "f", value: ["a'b", "c'd"] }])).toBe(
      `${BASE} WHERE "f" BETWEEN 'a''b' AND 'c''d'`
    );
  });

  it("joins several conditions with AND in the given order", async () => {
    expect(
      await run([
        { type: "dropdown", column: "a", value: "x" },
        { type: "text", column: "b", value: "y" },
        { type: "slider", column: "c", value: [1, 2] },
      ])
    ).toBe(`${BASE} WHERE "a" = 'x' AND "b" LIKE '%y%' AND "c" BETWEEN 1 AND 2`);
  });

  it("throws when there is no upstream", async () => {
    await expect(executeControls(makeNode([]), makeContext([]))).rejects.toThrow(
      "Controls node requires an input connection"
    );
  });
});

describe("executeControls: dropdown with several values", () => {
  it("uses IN with one value", async () => {
    expect(await run([{ type: "dropdown", column: "estado", value: ["Jalisco"] }])).toBe(
      `${BASE} WHERE "estado" IN ('Jalisco')`
    );
  });

  it("uses IN with several values in the given order", async () => {
    expect(await run([{ type: "dropdown", column: "estado", value: ["Puebla", "Jalisco", "Oaxaca"] }])).toBe(
      `${BASE} WHERE "estado" IN ('Puebla', 'Jalisco', 'Oaxaca')`
    );
  });

  it("escapes quotes inside items", async () => {
    expect(await run([{ type: "dropdown", column: "n", value: ["O'Brien", "x"] }])).toBe(
      `${BASE} WHERE "n" IN ('O''Brien', 'x')`
    );
  });

  it("drops items that are empty, null or undefined", async () => {
    expect(await run([{ type: "dropdown", column: "n", value: ["", "a", null, undefined, "b"] }])).toBe(
      `${BASE} WHERE "n" IN ('a', 'b')`
    );
  });

  it("adds no condition (and no WHERE) when nothing is left", async () => {
    expect(await run([{ type: "dropdown", column: "n", value: [] }])).toBe(BASE);
    expect(await run([{ type: "dropdown", column: "n", value: ["", null, undefined] }])).toBe(BASE);
    expect(
      await run([
        { type: "dropdown", column: "n", value: [""] },
        { type: "text", column: "t", value: "z" },
      ])
    ).toBe(`${BASE} WHERE "t" LIKE '%z%'`);
  });

  it("stringifies numbers and booleans", async () => {
    expect(await run([{ type: "dropdown", column: "n", value: [1, 2.5, 0] }])).toBe(
      `${BASE} WHERE "n" IN ('1', '2.5', '0')`
    );
    expect(await run([{ type: "dropdown", column: "b", value: [true, false] }])).toBe(
      `${BASE} WHERE "b" IN ('true', 'false')`
    );
  });

  it("combines IN with other conditions using AND", async () => {
    expect(
      await run([
        { type: "dropdown", column: "a", value: ["x", "y"] },
        { type: "slider", column: "c", value: 3 },
        { type: "dropdown", column: "d", value: "z" },
      ])
    ).toBe(`${BASE} WHERE "a" IN ('x', 'y') AND "c" <= 3 AND "d" = 'z'`);
  });
});

describe("executeControls: case-insensitive text", () => {
  it("uses ILIKE only when caseInsensitive is exactly true", async () => {
    expect(await run([{ type: "text", column: "n", value: "Ana", caseInsensitive: true }])).toBe(
      `${BASE} WHERE "n" ILIKE '%Ana%'`
    );
  });

  it("keeps LIKE when the flag is false, absent or the string \"true\"", async () => {
    expect(await run([{ type: "text", column: "n", value: "Ana", caseInsensitive: false }])).toBe(
      `${BASE} WHERE "n" LIKE '%Ana%'`
    );
    expect(await run([{ type: "text", column: "n", value: "Ana" }])).toBe(`${BASE} WHERE "n" LIKE '%Ana%'`);
    expect(await run([{ type: "text", column: "n", value: "Ana", caseInsensitive: "true" }])).toBe(
      `${BASE} WHERE "n" LIKE '%Ana%'`
    );
  });

  it("escapes quotes and combines with other conditions", async () => {
    expect(
      await run([
        { type: "text", column: "n", value: "d'a", caseInsensitive: true },
        { type: "dropdown", column: "e", value: ["p", "q"] },
      ])
    ).toBe(`${BASE} WHERE "n" ILIKE '%d''a%' AND "e" IN ('p', 'q')`);
  });
});

describe("executeControls: controls that are not usable add no condition", () => {
  const USABLE = { type: "text", column: "ok", value: "v" } as const;
  const USABLE_SQL = `${BASE} WHERE "ok" LIKE '%v%'`;

  const notUsable: [string, ControlInput][] = [
    ["dropdown without column", { type: "dropdown", column: "", value: "x" }],
    ["text without column", { type: "text", column: "", value: "x" }],
    ["slider with undefined column", { type: "slider", column: undefined as unknown as string, value: 3 }],
    ["date without column", { type: "date", column: "", value: "2024-01-01" }],
    ["dropdown with a whitespace-only scalar", { type: "dropdown", column: "c", value: "   " }],
    ["dropdown with only whitespace items", { type: "dropdown", column: "c", value: [" ", "\t", ""] }],
    ["text with a whitespace-only value", { type: "text", column: "c", value: "   " }],
    ["slider with one empty bound", { type: "slider", column: "n", value: [5, ""] }],
    ["slider with a null bound", { type: "slider", column: "n", value: [null, 5] }],
    ["slider with one item", { type: "slider", column: "n", value: [5] }],
    ["slider with three items", { type: "slider", column: "n", value: [1, 2, 3] }],
    ["slider with an empty array", { type: "slider", column: "n", value: [] }],
    ["date with one empty bound", { type: "date", column: "d", value: ["2024-01-01", ""] }],
    ["date with a whitespace bound", { type: "date", column: "d", value: ["  ", "2024-01-01"] }],
    ["date with one item", { type: "date", column: "d", value: ["2024-01-01"] }],
    ["date with a whitespace-only scalar", { type: "date", column: "d", value: "  " }],
    ["unknown type", { type: "checkbox" as ControlDefinition["type"], column: "c", value: "x" }],
  ];

  it.each(notUsable)("%s: alone, no WHERE", async (_name, control) => {
    expect(await run([control])).toBe(BASE);
  });

  it.each(notUsable)("%s: next to a usable control, only the usable one appears", async (_name, control) => {
    expect(await run([control, USABLE])).toBe(USABLE_SQL);
    expect(await run([USABLE, control])).toBe(USABLE_SQL);
  });

  it("drops whitespace-only items inside a dropdown array", async () => {
    expect(await run([{ type: "dropdown", column: "n", value: ["  ", "a", "\t", " b "] }])).toBe(
      `${BASE} WHERE "n" IN ('a', ' b ')`
    );
  });

  it("keeps falsy but valid values", async () => {
    expect(await run([{ type: "slider", column: "x", value: 0 }])).toBe(`${BASE} WHERE "x" <= 0`);
    expect(await run([{ type: "slider", column: "x", value: false }])).toBe(`${BASE} WHERE "x" <= 0`);
    expect(await run([{ type: "slider", column: "x", value: [0, 0] }])).toBe(`${BASE} WHERE "x" BETWEEN 0 AND 0`);
    expect(await run([{ type: "dropdown", column: "x", value: 0 }])).toBe(`${BASE} WHERE "x" = '0'`);
    expect(await run([{ type: "dropdown", column: "x", value: false }])).toBe(`${BASE} WHERE "x" = 'false'`);
  });

  it("caseInsensitive on a non-text control changes nothing", async () => {
    expect(
      await run([
        { type: "dropdown", column: "a", value: "x", caseInsensitive: true },
        { type: "dropdown", column: "b", value: ["p", "q"], caseInsensitive: true },
        { type: "slider", column: "c", value: [1, 2], caseInsensitive: true },
        { type: "date", column: "d", value: "2024-01-01", caseInsensitive: true },
      ])
    ).toBe(`${BASE} WHERE "a" = 'x' AND "b" IN ('p', 'q') AND "c" BETWEEN 1 AND 2 AND "d" = '2024-01-01'`);
  });

  it("sends an untrimmed text value as typed", async () => {
    expect(await run([{ type: "text", column: "n", value: "  ab " }])).toBe(`${BASE} WHERE "n" LIKE '%  ab %'`);
  });
});
