import { describe, expect, it } from "vitest";
import { findSyntaxErrorLine } from "./syntaxErrorLine";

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
