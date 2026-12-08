import { isDocList, type CleanChart, type CleanEntry, type CleanExpr, type CodeDoc } from "./cleanAst";

/**
 * Deterministic printer of the clean form, at width 80: a node is printed flat when it fits, otherwise objects and arrays break one entry per line, a call whose last
 * argument is an object hugs it, and `marks` always breaks. A `code` node stays whole unless its line would pass
 * LONG_LINE columns; it then breaks only at the points its builder marked (see `CodeDoc`), outermost first.
 */

const WIDTH = 80;
const LONG_LINE = 120;
const BARE_KEY = /^[A-Za-z_$][\w$]*$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const REF_NAMES = new Set(["width", "height", "datos", "filas", "puntos", "celdas", "orden"]);
const PREP_NAMES = new Set(["filas", "puntos", "celdas", "orden"]);
const CALLEE = /^[a-z][A-Za-z]*$/;

/** Line terminators of JavaScript: CR, LF, U+2028 and U+2029. */
const LINE_TERMINATORS = new RegExp("[\\r\\n" + String.fromCharCode(0x2028, 0x2029) + "]", "g");

function keyText(key: string): string {
  if (FORBIDDEN_KEYS.has(key)) throw new Error("forbidden key");
  return BARE_KEY.test(key) ? key : JSON.stringify(key);
}

function refName(e: Extract<CleanExpr, { kind: "ref" }>): string {
  if (!REF_NAMES.has(e.name)) throw new Error("invalid reference");
  return e.name;
}

function calleeText(callee: string): string {
  if (!CALLEE.test(callee)) throw new Error("invalid callee");
  return `Plot.${callee}`;
}

function literal(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("invalid literal");
    return String(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value === null) return "null";
  throw new Error("invalid literal");
}

/** `key: key` is printed as the shorthand `key`, only for the reference names `width` and `height` (and the others of the union). */
function isShorthand(en: { key: string; value: CleanExpr }): boolean {
  return en.value.kind === "ref" && en.value.name === en.key;
}

function entryFlat(en: CleanEntry): string {
  if ("spread" in en) return `...${flat(en.spread)}`;
  const key = keyText(en.key);
  return isShorthand(en) ? key : `${key}: ${flat(en.value)}`;
}

function flat(e: CleanExpr): string {
  switch (e.kind) {
    case "lit":
      return literal(e.value);
    case "ref":
      return refName(e);
    case "code":
      return e.text;
    case "arr":
      return e.items.length === 0 ? "[]" : `[${e.items.map(flat).join(", ")}]`;
    case "obj":
      return e.entries.length === 0 ? "{}" : `{ ${e.entries.map(entryFlat).join(", ")} }`;
    case "call":
      return `${calleeText(e.callee)}(${e.args.map(flat).join(", ")})`;
    default:
      throw new Error("invalid expression");
  }
}

const pad = (n: number): string => " ".repeat(n);

type Mode = "flat" | "break";
type Command = { level: number; mode: Mode; doc: CodeDoc };

function push(stack: Command[], level: number, mode: Mode, doc: CodeDoc): void {
  if (isDocList(doc)) for (let i = doc.length - 1; i >= 0; i--) stack.push({ level, mode, doc: doc[i] });
  else stack.push({ level, mode, doc });
}

/**
 * Whether `next` printed flat, and then the `rest` as already decided, keeps the line within `room` columns: the line
 * ends at the first new line.
 */
function fits(next: Command, rest: readonly Command[], room: number): boolean {
  const stack: Command[] = [];
  push(stack, next.level, "flat", next.doc);
  let restIndex = rest.length - 1;
  while (room >= 0) {
    if (stack.length === 0) {
      if (restIndex < 0) return true;
      const r = rest[restIndex--];
      push(stack, r.level, r.mode, r.doc);
      continue;
    }
    const { level, mode, doc } = stack.pop() as Command;
    if (typeof doc === "string") room -= doc.length;
    else if (isDocList(doc)) push(stack, level, mode, doc);
    else if ("hard" in doc) return true;
    else if ("br" in doc) {
      if (mode === "break") return true;
      room -= doc.br.length;
    } else if ("group" in doc) push(stack, level, mode, doc.group);
    else push(stack, level + 2, mode, doc.indent);
  }
  return false;
}

/** A code node starting at column `col` of a line indented `indent`, followed on its last line by `trail`. */
function printCode(doc: CodeDoc, indent: number, col: number, trail: string): string {
  const stack: Command[] = [];
  push(stack, indent, "break", [doc, trail]);
  let out = "";
  let pos = col;
  while (stack.length > 0) {
    const command = stack.pop() as Command;
    const { level, mode, doc: d } = command;
    if (typeof d === "string") {
      out += d;
      pos += d.length;
    } else if (isDocList(d)) push(stack, level, mode, d);
    else if ("hard" in d || ("br" in d && mode === "break")) {
      out += `\n${pad(level)}`;
      pos = level;
    } else if ("br" in d) {
      out += d.br;
      pos += d.br.length;
    } else if ("group" in d) {
      const flatFits = mode === "flat" || fits(command, stack, LONG_LINE - pos);
      push(stack, level, flatFits ? "flat" : "break", d.group);
    } else push(stack, level + 2, mode, d.indent);
  }
  return out.slice(0, out.length - trail.length);
}

function isMarks(en: CleanEntry): boolean {
  return "key" in en && en.key === "marks" && en.value.kind === "arr" && en.value.items.length > 0;
}

/** A node that must break even when it would fit: it holds a non-empty `marks` array. */
function forced(e: CleanExpr): boolean {
  if (e.kind === "arr") return e.items.some(forced);
  if (e.kind === "obj") return e.entries.some((en) => isMarks(en) || forced("spread" in en ? en.spread : en.value));
  if (e.kind === "call") return e.args.some(forced);
  return false;
}

function huggable(e: CleanExpr): boolean {
  if (e.kind === "obj") return e.entries.length > 0;
  if (e.kind === "call") return e.args.length > 0 && huggable(e.args[e.args.length - 1]);
  return false;
}

const openToken = (e: CleanExpr): string => (e.kind === "call" ? `${calleeText(e.callee)}(` : "{");

function layout(e: CleanExpr, indent: number, col: number, trail: string): string {
  if (!forced(e)) {
    const text = flat(e);
    if (col + text.length + trail.length <= WIDTH) return text;
  }
  if (e.kind === "arr") return layoutArray(e.items, indent);
  if (e.kind === "obj") return layoutObject(e.entries, indent);
  if (e.kind === "call") return layoutCall(e, indent, col, trail);
  if (e.kind === "code" && e.doc !== undefined) return printCode(e.doc, indent, col, trail);
  return flat(e);
}

function layoutArray(items: CleanExpr[], indent: number): string {
  if (items.length === 0) return "[]";
  const lines = items.map((item, i) => {
    const comma = i < items.length - 1 ? "," : "";
    return `${pad(indent + 2)}${layout(item, indent + 2, indent + 2, comma)}${comma}`;
  });
  return `[\n${lines.join("\n")}\n${pad(indent)}]`;
}

function layoutObject(entries: CleanEntry[], indent: number): string {
  if (entries.length === 0) return "{}";
  const inner = indent + 2;
  const lines = entries.map((en, i) => {
    const comma = i < entries.length - 1 ? "," : "";
    if ("spread" in en) return `${pad(inner)}...${layout(en.spread, inner, inner + 3, comma)}${comma}`;
    const key = keyText(en.key);
    if (isShorthand(en)) {
      refName(en.value as Extract<CleanExpr, { kind: "ref" }>);
      return `${pad(inner)}${key}${comma}`;
    }
    const prefix = `${key}: `;
    const value =
      isMarks(en) && en.value.kind === "arr"
        ? layoutArray(en.value.items, inner)
        : layout(en.value, inner, inner + prefix.length, comma);
    return `${pad(inner)}${prefix}${value}${comma}`;
  });
  return `{\n${lines.join("\n")}\n${pad(indent)}}`;
}

function layoutCall(e: Extract<CleanExpr, { kind: "call" }>, indent: number, col: number, trail: string): string {
  const callee = calleeText(e.callee);
  const args = e.args;
  if (args.length === 0) return `${callee}()`;
  const last = args[args.length - 1];
  const front = args.slice(0, -1);
  if (huggable(last) && !front.some(forced)) {
    const head = `${callee}(${front.map(flat).join(", ")}${front.length > 0 ? ", " : ""}`;
    if (col + head.length + openToken(last).length <= WIDTH) {
      return `${head}${layout(last, indent, col + head.length, `)${trail}`)})`;
    }
  }
  const lines = args.map((a, i) => {
    const comma = i < args.length - 1 ? "," : "";
    return `${pad(indent + 2)}${layout(a, indent + 2, indent + 2, comma)}${comma}`;
  });
  return `${callee}(\n${lines.join("\n")}\n${pad(indent)})`;
}

/** Prints a clean chart: optional `// ` header lines, up to two `const` lines, then the `Plot.plot(...)` expression. */
export function printCleanChart(chart: CleanChart, header: readonly string[] = []): string {
  if (chart.prep.length > 2) throw new Error("too many preparation lines");
  const blocks: string[] = [];
  if (header.length > 0) blocks.push(header.map((h) => `// ${h.replace(LINE_TERMINATORS, "")}`).join("\n"));
  for (const p of chart.prep) {
    if (!PREP_NAMES.has(p.name)) throw new Error("invalid preparation name");
    const prefix = `const ${p.name} = `;
    blocks.push(`${prefix}${layout(p.value, 0, prefix.length, ";")};`);
  }
  blocks.push(layout(chart.plot, 0, 0, ""));
  return blocks.join("\n");
}
