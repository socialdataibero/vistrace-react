/**
 * The stores, the engine and the data layer must not depend on UI-layer modules (text catalog,
 * components, styles, hooks). When they do, editing a label re-evaluates the store modules under
 * Fast Refresh and recreates them empty, and copy changes alter restricted behavior.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const ROOTS = ["src/stores", "src/engine", "src/db"];

const FORBIDDEN_DIRS = ["src/i18n/", "src/components/", "src/styles/", "src/hooks/"];
const FORBIDDEN_FILES = [
  "src/lib/errorMessages.ts",
  "src/lib/columnLabels.ts",
  "src/lib/utils.ts",
  "src/lib/nodeConfig.ts",
];

const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];
function rel(file: string): string {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function isTestFile(file: string): boolean {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return EXTENSIONS.includes(path.extname(entry.name)) && !isTestFile(entry.name) ? [full] : [];
  });
}

function resolveFile(base: string): string | null {
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => path.join(base, "index" + ext)),
  ];
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) ?? null;
}

function resolveSpecifier(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return resolveFile(path.join(SRC, spec.slice(2)));
  if (spec.startsWith(".")) return resolveFile(path.resolve(path.dirname(from), spec));
  return null; // packages
}

/**
 * Every module specifier in a source text: static import/export-from, dynamic `import()` and
 * `require()`. Uses the TypeScript scanner, so comments and strings are handled correctly.
 */
export function specifiersOf(source: string): string[] {
  return ts.preProcessFile(source, true, true).importedFiles.map((f) => f.fileName);
}

export function importsOf(file: string): string[] {
  const out: string[] = [];
  for (const spec of specifiersOf(fs.readFileSync(file, "utf8"))) {
    const target = resolveSpecifier(file, spec);
    if (target && !isTestFile(target)) out.push(target);
  }
  return out;
}

/** Breadth-first walk; returns, for every reachable file, the chain that reached it first. */
export function restrictedImportGraph(): Map<string, string[]> {
  const chains = new Map<string, string[]>();
  const queue: string[] = [];
  for (const root of ROOTS) {
    for (const file of walk(path.join(ROOT, root))) {
      const key = rel(file);
      if (!chains.has(key)) {
        chains.set(key, [key]);
        queue.push(file);
      }
    }
  }
  while (queue.length > 0) {
    const file = queue.shift()!;
    const chain = chains.get(rel(file))!;
    for (const dep of importsOf(file)) {
      const key = rel(dep);
      if (chains.has(key)) continue;
      chains.set(key, [...chain, key]);
      queue.push(dep);
    }
  }
  return chains;
}

function isForbidden(file: string): boolean {
  return FORBIDDEN_DIRS.some((dir) => file.startsWith(dir)) || FORBIDDEN_FILES.includes(file);
}

describe("restricted import graph", () => {
  it("specifiersOf follows static, dynamic import() and require() forms (self-test)", () => {
    const fixture = [
      'import a from "@/i18n/es";',
      'export { b } from "./b";',
      'const c = await import("@/components/x");',
      'const d = require("@/styles/y");',
      '// import("@/commented/out")',
      "/* require('@/also/commented') */",
    ].join("\n");
    expect(specifiersOf(fixture).sort()).toEqual(
      ["./b", "@/components/x", "@/i18n/es", "@/styles/y"].sort(),
    );
  });

  it("finds the store modules and what they import (sanity check of the walker)", () => {
    const graph = restrictedImportGraph();
    expect(graph.has("src/stores/dagStore.ts")).toBe(true);
    expect(graph.has("src/lib/columnSemantics.ts")).toBe(true);
  });

  it("never reaches the text catalog, components, styles, hooks or UI-only helpers", () => {
    const graph = restrictedImportGraph();
    const offending = [...graph.entries()]
      .filter(([file]) => isForbidden(file))
      .map(([, chain]) => chain.join(" → "));
    expect(
      offending,
      `Restricted modules must not import UI-layer modules. Offending chains:\n${offending.join("\n")}`,
    ).toEqual([]);
  });
});
