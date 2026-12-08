import type { PlotFactory } from "../ast";

/** Names a top-level preparation line can take, in print order. */
export type PrepName = "filas" | "puntos" | "celdas" | "orden";

/**
 * The text of a specialised expression with the places where it may break, marked by the code that builds it (a
 * string literal inside may hold any character, so the printer never looks for break points in the text):
 * - `br`: a soft break, printed as its text while its group stays on one line, as a new line when the group breaks;
 * - `hard`: always a new line;
 * - `group`: its own soft breaks break together, only when the line it is on would be too long;
 * - `indent`: the new lines inside start two more spaces in.
 */
export type CodeDoc =
  | string
  | readonly CodeDoc[]
  | { readonly br: string }
  | { readonly hard: true }
  | { readonly group: CodeDoc }
  | { readonly indent: CodeDoc };

export const brk = (flat: string): CodeDoc => ({ br: flat });
export const HARD: CodeDoc = { hard: true };
export const group = (...parts: CodeDoc[]): CodeDoc => ({ group: parts });
export const indent = (...parts: CodeDoc[]): CodeDoc => ({ indent: parts });

/** A ternary whose two branches may go to lines of their own. */
export const ternaryDoc = (test: CodeDoc, then: CodeDoc, otherwise: CodeDoc): CodeDoc =>
  group(test, indent(brk(" "), "? ", then, brk(" "), ": ", otherwise));

/** `head.method(...)`: the `.method` part may go to a line of its own. */
export const chainDoc = (head: CodeDoc, ...rest: CodeDoc[]): CodeDoc => group(head, indent(brk(""), ...rest));

/** A list of docs (`Array.isArray` does not narrow a readonly array). */
export const isDocList = (doc: CodeDoc): doc is readonly CodeDoc[] => Array.isArray(doc);

/** The doc on one line: every soft break as its text, a hard one as a new line indented as the doc says. */
export function flatText(doc: CodeDoc, level = 0): string {
  if (typeof doc === "string") return doc;
  if (isDocList(doc)) return doc.map((d) => flatText(d, level)).join("");
  if ("br" in doc) return doc.br;
  if ("hard" in doc) return "\n" + " ".repeat(level);
  if ("group" in doc) return flatText(doc.group, level);
  return flatText(doc.indent, level + 2);
}

export type CleanEntry = { key: string; value: CleanExpr } | { spread: CleanExpr };

/** The tree of the clean printed form. It carries no helper calls: those are resolved before. */
export type CleanExpr =
  | { kind: "lit"; value: string | number | boolean | null }
  | { kind: "ref"; name: "width" | "height" | "datos" | PrepName }
  | { kind: "code"; text: string; doc?: CodeDoc } // a specialised expression; `text` is `doc` on one line
  | { kind: "arr"; items: CleanExpr[] }
  | { kind: "obj"; entries: CleanEntry[] }
  | { kind: "call"; callee: PlotFactory; args: CleanExpr[] }; // printed as Plot.<callee>

export interface CleanChart {
  prep: { name: PrepName; value: CleanExpr }[]; // prep.length <= 2
  plot: CleanExpr;
}

export const clit = (value: string | number | boolean | null): CleanExpr => ({ kind: "lit", value });

export const cref = (name: "width" | "height" | "datos" | PrepName): CleanExpr => ({ kind: "ref", name });

/** A specialised expression: a plain string is printed as is, a doc may break where it is marked. */
export const ccode = (doc: CodeDoc): CleanExpr =>
  typeof doc === "string" ? { kind: "code", text: doc } : { kind: "code", text: flatText(doc), doc };

export const carr = (items: CleanExpr[]): CleanExpr => ({ kind: "arr", items });

/** Accepts an entry list or a record (entries keep insertion order). */
export function cobj(entries: CleanEntry[] | Record<string, CleanExpr>): CleanExpr {
  if (Array.isArray(entries)) return { kind: "obj", entries };
  return { kind: "obj", entries: Object.entries(entries).map(([key, value]) => ({ key, value })) };
}

/** `ccall("barY", a, b)` or `ccall("barY", [a, b])`: the call `Plot.barY(a, b)`. */
export function ccall(callee: PlotFactory, ...args: (CleanExpr | CleanExpr[])[]): CleanExpr {
  const list = args.length === 1 && Array.isArray(args[0]) ? args[0] : (args as CleanExpr[]);
  return { kind: "call", callee, args: list };
}
