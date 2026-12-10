import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { findSyntaxErrorLine, useSyntaxErrorLine } from "./syntaxErrorLine";

describe("findSyntaxErrorLine (problem 6: a syntax error says near which line)", () => {
  it.each([
    ["a missing parenthesis: the line where it is missing", "const a = 1\nconst b = Math.max(1, 2\nreturn Plot.plot({\n  marks: []\n})", 2],
    ["a missing comma in an object: the line before the next key", "Plot.plot({\n  width\n  height,\n  marks: []\n})", 2],
    ["an error inside an Observable cell", "chart = {\n  const x = 1;\n  const y = ;\n  return x\n}", 3],
    ["an operator out of place", "const a = 1 +* 2\nreturn a", 1],
  ])("%s", async (_name, code, line) => {
    expect(await findSyntaxErrorLine(code)).toBe(line);
  });

  it.each([
    ["a return at the top (the frame accepts it)", "const a = 1\nreturn Plot.plot({ marks: [] })"],
    ["an await at the top", "const r = await Promise.resolve(1)\nreturn r"],
    ["an anonymous function, the function form", "function (datos, ancho, alto) {\n  return Plot.plot({ width: ancho })\n}"],
    ["a valid cell", "chart = {\n  const x = 1;\n  return x\n}"],
    ["empty code", "   \n"],
  ])("no line for %s", async (_name, code) => {
    expect(await findSyntaxErrorLine(code)).toBeUndefined();
  });
});

describe("useSyntaxErrorLine", () => {
  const settle = async () => {
    for (let i = 0; i < 30; i += 1) await act(async () => { await Promise.resolve(); });
  };

  it("never gives the line computed for other code than the current one", async () => {
    const first = "const a = 1\nconst b = Math.max(1, 2\nreturn a";
    const second = "const a = 1 +* 2\nreturn a";
    const { result, rerender } = renderHook(({ code }) => useSyntaxErrorLine(true, code), { initialProps: { code: first } });
    await settle();
    expect(result.current).toBe(2);
    rerender({ code: second });
    expect(result.current).toBeUndefined();
    await settle();
    expect(result.current).toBe(1);
  });
});
