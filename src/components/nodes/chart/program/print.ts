import { t } from "@/i18n";
import type { Callee, ChartProgram, Expr, Lit, ObjEntry } from "./ast";
import { HELPER_NAMES, helperClosure, helpersUsedBy, type HelperName } from "./helpers/catalog";
import { helperSource } from "./helpers/sources";

/**
 * Deterministic printer of a ChartProgram (contract 2.2). The text depends only on the tree and on the
 * i18n catalog: width 64, two-space indent, `;` at the end of statements, no trailing commas.
 */

const WIDTH = 64;
const BARE_KEY = /^[A-Za-z_$][\w$]*$/;
const IDENT = /^[A-Za-z_$][\w$]*$/;
const STATEMENT_NAME = /^[a-z][A-Za-z]*$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const PLOT_VARIABLE = "grafica";

const RESERVED = new Set([
  "arguments", "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger",
  "default", "delete", "do", "else", "enum", "eval", "export", "extends", "false", "finally", "for",
  "function", "if", "implements", "import", "in", "instanceof", "interface", "let", "new", "null",
  "package", "private", "protected", "public", "return", "static", "super", "switch", "this", "throw",
  "true", "try", "typeof", "undefined", "var", "void", "while", "with", "yield",
]);

/** Names the sandbox runtime injects (contract F2); a top-level `const` must never take one. */
const INJECTED = new Set([
  "Plot", "d3", "topojson", "datos", "data", "width", "ancho", "height", "alto", "columnas", "totalFilas",
  "TEMAS", "T", "ESTILO", "TIPO", "HALO", "GLOBO", "FUENTE", "punto", "formatear", "diferencia",
  "poblacion", "bloque", "titulo", "subtitulo", "pie", "colorCambio", "MAX_COLOR", "gruposDeColor",
  "helpers", "geometryFeatures", "waffleY", "sankey", "contenedor", "container",
]);

const HELPER_SET = new Set<string>(HELPER_NAMES);

function pad(n: number): string {
  return " ".repeat(n);
}

function literal(value: Lit): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return String(value);
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "boolean") return value ? "true" : "false";
  throw new Error("invalid literal");
}

function keyText(key: string): string {
  if (FORBIDDEN_KEYS.has(key)) throw new Error("forbidden key");
  return BARE_KEY.test(key) ? key : JSON.stringify(key);
}

function calleeText(callee: Callee): string {
  switch (callee.ns) {
    case "Plot":
      if (!STATEMENT_NAME.test(callee.name)) throw new Error("invalid callee");
      return `Plot.${callee.name}`;
    case "Math":
      if (callee.name !== "max") throw new Error("invalid callee");
      return "Math.max";
    case "helper":
      if (!HELPER_SET.has(callee.name)) throw new Error("invalid callee");
      return callee.name;
    default:
      throw new Error("invalid callee");
  }
}

function entryFlat(entry: ObjEntry): string {
  if ("spread" in entry) return `...${flat(entry.spread)}`;
  return `${keyText(entry.key)}: ${flat(entry.value)}`;
}

/** Operand of `a - b`: a conditional (and, on the right, another subtraction) needs parentheses. */
function operand(expr: Expr, right: boolean): string {
  const text = flat(expr);
  return expr.kind === "cond" || (right && expr.kind === "sub") ? `(${text})` : text;
}

/** The node on one line. */
function flat(expr: Expr): string {
  switch (expr.kind) {
    case "lit":
      return literal(expr.value);
    case "ref":
      if (!IDENT.test(expr.name)) throw new Error("invalid reference");
      return expr.name;
    case "arr":
      return expr.items.length === 0 ? "[]" : `[${expr.items.map(flat).join(", ")}]`;
    case "obj":
      return expr.entries.length === 0 ? "{}" : `{ ${expr.entries.map(entryFlat).join(", ")} }`;
    case "call":
      return `${calleeText(expr.callee)}(${expr.args.map(flat).join(", ")})`;
    case "sub":
      return `${operand(expr.left, false)} - ${operand(expr.right, true)}`;
    case "cond": {
      const test = expr.test.kind === "cond" ? `(${flat(expr.test)})` : flat(expr.test);
      return `${test} ? ${flat(expr.then)} : ${flat(expr.else)}`;
    }
  }
}

function isMarksEntry(entry: ObjEntry): boolean {
  return !("spread" in entry) && entry.key === "marks" && entry.value.kind === "arr" && entry.value.items.length > 0;
}

/** True when the node must break whatever its width (it holds a non-empty `marks` array). */
function forced(expr: Expr): boolean {
  switch (expr.kind) {
    case "arr":
      return expr.items.some(forced);
    case "obj":
      return expr.entries.some((entry) => isMarksEntry(entry) || forced("spread" in entry ? entry.spread : entry.value));
    case "call":
      return expr.args.some(forced);
    case "cond":
      return forced(expr.test) || forced(expr.then) || forced(expr.else);
    default:
      return false;
  }
}

/** An object, or a call whose last argument can be hugged: its closing token can share a line with the head. */
function huggable(expr: Expr): boolean {
  if (expr.kind === "obj") return expr.entries.length > 0;
  if (expr.kind === "call") return expr.args.length > 0 && huggable(expr.args[expr.args.length - 1]);
  return false;
}

function openToken(expr: Expr): string {
  return expr.kind === "call" ? `${calleeText(expr.callee)}(` : "{";
}

/**
 * The node as text whose first line starts at column `col` (the caller already printed what comes before)
 * and whose last line is followed by `trail`. Continuation lines are indented from `indent`.
 */
function layout(expr: Expr, indent: number, col: number, trail: string): string {
  if (!forced(expr)) {
    const text = flat(expr);
    if (col + text.length + trail.length <= WIDTH) return text;
  }
  switch (expr.kind) {
    case "arr":
      return layoutArray(expr.items, indent);
    case "obj":
      return layoutObject(expr.entries, indent);
    case "call":
      return layoutCall(expr, indent, col, trail);
    case "cond":
      return layoutCondition(expr, indent, col, trail);
    default:
      return flat(expr);
  }
}

function layoutArray(items: Expr[], indent: number): string {
  if (items.length === 0) return "[]";
  const lines = items.map((item, i) => {
    const comma = i < items.length - 1 ? "," : "";
    return `${pad(indent + 2)}${layout(item, indent + 2, indent + 2, comma)}${comma}`;
  });
  return `[\n${lines.join("\n")}\n${pad(indent)}]`;
}

function layoutObject(entries: ObjEntry[], indent: number): string {
  if (entries.length === 0) return "{}";
  const inner = indent + 2;
  const lines = entries.map((entry, i) => {
    const comma = i < entries.length - 1 ? "," : "";
    if ("spread" in entry) {
      return `${pad(inner)}...${layout(entry.spread, inner, inner + 3, comma)}${comma}`;
    }
    const prefix = `${keyText(entry.key)}: `;
    const value = isMarksEntry(entry) && entry.value.kind === "arr"
      ? layoutArray(entry.value.items, inner)
      : layout(entry.value, inner, inner + prefix.length, comma);
    return `${pad(inner)}${prefix}${value}${comma}`;
  });
  return `{\n${lines.join("\n")}\n${pad(indent)}}`;
}

function layoutCall(expr: Extract<Expr, { kind: "call" }>, indent: number, col: number, trail: string): string {
  const callee = calleeText(expr.callee);
  const args = expr.args;
  if (args.length === 0) return `${callee}()`;
  const last = args[args.length - 1];
  const front = args.slice(0, -1);

  if (huggable(last) && !front.some(forced)) {
    const head = `${callee}(${front.map(flat).join(", ")}${front.length > 0 ? ", " : ""}`;
    if (col + head.length + openToken(last).length <= WIDTH) {
      return `${head}${layout(last, indent, col + head.length, `)${trail}`)})`;
    }
  }

  const lines = args.map((arg, i) => {
    const comma = i < args.length - 1 ? "," : "";
    return `${pad(indent + 2)}${layout(arg, indent + 2, indent + 2, comma)}${comma}`;
  });
  return `${callee}(\n${lines.join("\n")}\n${pad(indent)})`;
}

function layoutCondition(expr: Extract<Expr, { kind: "cond" }>, indent: number, col: number, trail: string): string {
  const test = expr.test.kind === "cond" ? `(${flat(expr.test)})` : layout(expr.test, indent, col, "");
  const inner = indent + 2;
  const then = `${pad(inner)}? ${layout(expr.then, inner, inner + 2, "")}`;
  const otherwise = `${pad(inner)}: ${layout(expr.else, inner, inner + 2, trail)}`;
  return `${test}\n${then}\n${otherwise}`;
}

/** Line terminators of JavaScript: CR, LF, U+2028 and U+2029. */
const LINE_TERMINATORS = new RegExp("[\\r\\n" + String.fromCharCode(0x2028, 0x2029) + "]", "g");

function comment(text: string): string {
  return `// ${text.replace(LINE_TERMINATORS, "")}`;
}

function checkName(name: string, taken: Set<string>): void {
  if (!STATEMENT_NAME.test(name)) throw new Error(`invalid statement name: ${name}`);
  if (RESERVED.has(name)) throw new Error(`reserved word as statement name: ${name}`);
  if (INJECTED.has(name)) throw new Error(`injected name as statement name: ${name}`);
  if (HELPER_SET.has(name)) throw new Error(`helper name as statement name: ${name}`);
  if (taken.has(name)) throw new Error(`repeated statement name: ${name}`);
  taken.add(name);
}

function statementText(name: string, value: Expr): string {
  const prefix = `const ${name} = `;
  return `${prefix}${layout(value, 0, prefix.length, ";")};`;
}

/** The complete text of the «Código» tab: header, sections, the Plot call, the return and the helpers. */
export function printChartProgram(program: ChartProgram): string {
  const taken = new Set<string>();
  const blocks: string[] = [];

  if (program.header.length > 0) blocks.push(program.header.map(comment).join("\n"));

  for (const section of program.sections) {
    if (section.statements.length === 0) continue;
    const lines = section.comments.map(comment);
    for (const statement of section.statements) {
      checkName(statement.name, taken);
      lines.push(statementText(statement.name, statement.value));
    }
    blocks.push(lines.join("\n"));
  }

  checkName(PLOT_VARIABLE, taken);
  blocks.push(`${statementText(PLOT_VARIABLE, program.plot)}\nreturn comoEnCrearGrafica(${PLOT_VARIABLE});`);

  const used: HelperName[] = [...helpersUsedBy(program), "comoEnCrearGrafica"];
  blocks.push(comment(t("charts.codegen.rules")));
  for (const name of helperClosure(used)) {
    blocks.push(`${comment(t(`charts.codegen.helpers.${name}`))}\n${helperSource(name)}`);
  }

  return blocks.join("\n\n");
}
