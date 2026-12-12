import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Placeholder text must reach 4.5:1 (WCAG 1.4.3). The browser default (about 3.3:1) does not, so every
 * <input> and <textarea> that sets a placeholder also colors it with the ink-subtle token (5.9:1 on white,
 * 5.6:1 on surface-subtle). The scan walks all of src/components, so a new field is watched without
 * touching this file.
 */
const TOKEN = "placeholder:text-ink-subtle";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

/** Opening tags of <input> and <textarea>, read up to the closing ">" that is outside {braces} and quotes. */
function openingTags(source: string): { text: string; line: number }[] {
  const tags: { text: string; line: number }[] = [];
  const start = /<(input|textarea)(?=[\s/>])/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    let depth = 0;
    let quote = "";
    let i = m.index;
    for (; i < source.length; i += 1) {
      const c = source[i];
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === '"' || c === "'" || (c === "`" && depth > 0)) quote = c;
      else if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (c === ">" && depth === 0) break;
    }
    tags.push({ text: source.slice(m.index, i + 1), line: source.slice(0, m.index).split("\n").length });
  }
  return tags;
}

function colorsPlaceholder(tag: string, source: string): boolean {
  if (tag.includes(TOKEN)) return true;
  // className={inputClass} or className={`${inputClass} w-full`}: follow the names to their definition.
  const expression = /className=\{([^]*?)\}(?=\s|\/|>)/.exec(tag)?.[1] ?? "";
  return Array.from(expression.matchAll(/[A-Za-z_]\w*/g)).some((word) => {
    const definition = new RegExp(`\\b${word[0]}\\s*=\\s*[^;]{0,600};`).exec(source);
    return Boolean(definition && definition[0].includes(TOKEN));
  });
}

const found = sourceFiles("src/components").flatMap((file) => {
  const source = readFileSync(file, "utf8");
  return openingTags(source)
    .filter((tag) => /\bplaceholder=/.test(tag.text))
    .map((tag) => ({ where: `${file}:${tag.line}`, ok: colorsPlaceholder(tag.text, source) }));
});

describe("placeholder contrast", () => {
  it("finds the fields that carry a placeholder", () => {
    expect(found.length).toBeGreaterThanOrEqual(15);
  });

  it("colors every placeholder with the ink-subtle token", () => {
    expect(found.filter((f) => !f.ok).map((f) => f.where)).toEqual([]);
  });
});
