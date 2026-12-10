/**
 * The line near a syntax error of chart code, for the step «Crear gráfica desde código» (problem 6 of the 127-form
 * sweep). The frame compiles the code with the Function constructor, whose SyntaxError carries no position; here the text is
 * parsed with the JavaScript grammar of CodeMirror (already a dependency), loaded only when there is a syntax error.
 * Text only: the code is never evaluated.
 */
import { useEffect, useState } from "react";

/** The part of a parse tree this module reads (a Lezer `Tree`). */
export interface ParsedTree {
  iterate(spec: { enter(node: { type: { isError: boolean }; from: number }): boolean | void }): void;
}

// The same expressions as public/chart-sandbox/runtime.js (COMENTARIOS_INICIALES, INICIO_CELDA): an Observable cell
// `nombre = { … }` is read as a body, with `nombre =` turned into spaces so no line moves.
const LEADING_COMMENTS = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/;
const CELL_START = /^((?:(?:viewof|mutable)\s+)?[A-Za-z_$][\w$]*\s*=)\s*\{/;

function cellAsBody(code: string): string {
  const start = code.match(LEADING_COMMENTS)?.[0].length ?? 0;
  const rest = code.slice(start);
  const cell = CELL_START.exec(rest);
  if (!cell) return code;
  return code.slice(0, start) + cell[1].replace(/[^\n]/g, " ") + rest.slice(cell[1].length);
}

/** Line (1-based) near the first error node of the tree of `code`, or undefined. Pure: the parser comes from outside. */
export function syntaxErrorLineWith(parse: (text: string) => ParsedTree, code: string): number | undefined {
  if (code.trim() === "") return undefined;
  const text = cellAsBody(code);
  let at: number | null = null;
  parse(text).iterate({
    enter(node) {
      if (at !== null) return false;
      if (node.type.isError) {
        at = node.from;
        return false;
      }
    },
  });
  if (at === null) return undefined;
  const lines = text.split("\n");
  const before = text.slice(0, at).split("\n");
  let line = before.length;
  // Only blanks before the error on its line: what is missing is usually at the end of the line before (a `)` or a
  // `,`), so the previous line that is not empty is given.
  if ((before[before.length - 1] ?? "").trim() === "") {
    let k = line - 1;
    while (k >= 1 && lines[k - 1].trim() === "") k -= 1;
    if (k >= 1) line = k;
  }
  return line;
}

/** Line (1-based) near a syntax error of chart code, or undefined. Text only: never evaluates the code. */
export async function findSyntaxErrorLine(code: string): Promise<number | undefined> {
  const { javascriptLanguage } = await import("@codemirror/lang-javascript");
  return syntaxErrorLineWith((text) => javascriptLanguage.parser.parse(text), code);
}

/**
 * The line near the syntax error of `code` while `enabled` (a syntax error without a line from the frame), else
 * undefined. A result computed for other code than the current one is never shown.
 */
export function useSyntaxErrorLine(enabled: boolean, code: string): number | undefined {
  const [found, setFound] = useState<{ code: string; line: number | undefined } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    findSyntaxErrorLine(code).then(
      (line) => {
        if (live) setFound({ code, line });
      },
      () => {
        // Without the grammar there is no line, as before.
      },
    );
    return () => {
      live = false;
    };
  }, [enabled, code]);
  return enabled && found !== null && found.code === code ? found.line : undefined;
}
