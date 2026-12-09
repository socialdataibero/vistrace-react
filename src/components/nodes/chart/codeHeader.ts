/**
 * The header of the code standard of «Crear gráfica desde código» (docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md).
 *
 * Pure module: it reads the leading `//` comment lines of a chart code (`// Forma:`, `// Filas:`…), compares the
 * `Filas` line with the columns of the previous step, and builds the two header lines of the step's starter.
 * It never runs the code: everything here is plain text scanning.
 */
import type { ColumnInfo } from "@/types/nodes";
import { t } from "@/i18n";
import { isTemporalType } from "./sandbox/sandboxProtocol";

// «Tablas» (lead's amendment): free text saying which table or tables the rows come from and how two are joined.
// It is read like the other keys and never checked.
export type HeaderKey = "Forma" | "Pregunta" | "Filas" | "Tablas" | "SQL" | "Ajustar" | "No";
export const HEADER_KEYS: readonly HeaderKey[] = ["Forma", "Pregunta", "Filas", "Tablas", "SQL", "Ajustar", "No"];

export type CodeType = "texto" | "número" | "fecha" | "sí/no" | "GeoJSON como texto";

export interface HeaderColumn {
  name: string;
  declaredType: CodeType | null; // null = no type of the standard in the parenthesis (or no parenthesis)
}

export interface CodeHeader {
  keys: Partial<Record<HeaderKey, string>>; // value of the first line of each key, trimmed (§2.2)
  filas: HeaderColumn[] | null;             // null = no `Filas` key line in the header; [] = key without columns
}

export interface ColumnRead { name: string; index: number } // index = offset in the code of the read

export type CodeHeaderNote =
  | { kind: "missing-filas" }                                            // no `Filas` line, or one without columns
  | { kind: "unknown-column"; column: string; suggestion?: string }
  | { kind: "type-mismatch"; column: string; declared: CodeType; actual: CodeType }
  | { kind: "undeclared-column"; column: string };

export const MAX_HEADER_NOTES = 3;
export const MAX_READ_SCAN_CHARS = 20000; // N4 is skipped above this length (same figure as aiGraph.ts CODE_CHART_LONG_CHARS)

/**
 * Whether the step shows the invitation to write a `// Filas:` line under code that has none (the note of kind
 * "missing-filas"). false = code without a header shows no note, so the code charts saved before the standard
 * look exactly as they did; the owner can turn it on. `checkCodeHeader` always returns the note; the step filters
 * it with `visibleCodeHeaderNotes`.
 */
export const SHOW_MISSING_FILAS_NOTE = false;

// ---------------------------------------------------------------------------------------------------------------
// Header grammar (§2)

const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;
// The line arrives trimmed, so the value is everything after the colon (a lazy value followed by `[ \t]*$`
// would rescan every run of blanks: quadratic on a long pasted line).
const KEY_LINE = /^\/\/[ \t]*(forma|pregunta|filas|tablas|sql|ajustar|no)[ \t]*:[ \t]*(.*)$/i;
const CANONICAL_KEY: Record<string, HeaderKey> = { forma: "Forma", pregunta: "Pregunta", filas: "Filas", tablas: "Tablas", sql: "SQL", ajustar: "Ajustar", no: "No" };

const NAME = String.raw`(?:[\p{L}_$][\p{L}\p{M}\p{N}_$]*|"(?:[^"\\]|\\.)*")`;
const ITEM = new RegExp(String.raw`^(${NAME}(?:\s+y\s+${NAME})*)\s*(?:\((.*)\))?$`, "su");
const NAME_AT = new RegExp(NAME, "uy"); // sticky: a name exactly at the cursor
const AND_AT = /\s+y\s+/uy; // sticky: the « y » between two names
const PLAIN_NAME = /^[\p{L}_$][\p{L}\p{M}\p{N}_$]*$/u;

/** The leading comment lines of the code (§2.1) and the keys they hold (§2.2). */
export function readCodeHeader(code: string): CodeHeader {
  const keys: Partial<Record<HeaderKey, string>> = {};
  const lines = code.split(LINE_BREAK);
  let inBlock = false;
  for (const line of lines) {
    const s = line.trim();
    if (inBlock) {
      const k = s.indexOf("*/");
      if (k === -1) continue;
      inBlock = false;
      const rest = s.slice(k + 2).trim();
      if (rest === "" || rest.startsWith("//")) continue;
      break;
    }
    if (s === "") continue;
    if (s.startsWith("//")) {
      const m = KEY_LINE.exec(s);
      if (m) {
        const key = CANONICAL_KEY[m[1].toLowerCase()];
        if (keys[key] === undefined) keys[key] = m[2];
      }
      continue;
    }
    if (s.startsWith("/*")) {
      const k = s.indexOf("*/", 2);
      if (k === -1) {
        inBlock = true;
        continue;
      }
      const rest = s.slice(k + 2).trim();
      if (rest === "" || rest.startsWith("//")) continue;
      break;
    }
    break;
  }
  return { keys, filas: keys.Filas === undefined ? null : parseFilas(keys.Filas) };
}

/** Walks `text` keeping track of double quotes (with `\` escapes) and parenthesis depth. */
function walkTop(text: string, visit: (index: number, depth: number, inQuotes: boolean) => boolean | void): void {
  let inQuotes = false;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === '"') inQuotes = false;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (visit(i, depth, inQuotes) === true) return;
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
  }
}

/** Splits at every `sep` outside double quotes and at parenthesis depth 0. Pieces are not trimmed. */
function splitTop(text: string, sep: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  walkTop(text, (i, depth) => {
    if (depth === 0 && text[i] === sep) {
      pieces.push(text.slice(start, i));
      start = i + 1;
    }
  });
  pieces.push(text.slice(start));
  return pieces;
}

/** Cuts a trailing `// comentario` (a `//` outside quotes, at the start or after a space or tab). */
function stripTrailingComment(value: string): string {
  let cut = -1;
  walkTop(value, (i) => {
    if (value[i] === "/" && value[i + 1] === "/" && (i === 0 || value[i - 1] === " " || value[i - 1] === "\t")) {
      cut = i;
      return true;
    }
  });
  return cut === -1 ? value : value.slice(0, cut);
}

/** `a (texto) y b (número)` → `a (texto)`, `b (número)`: cuts after a `)` that closes depth 1 and is followed by « y ». */
function splitTypedPairs(item: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  let skipTo = -1;
  walkTop(item, (i, depth) => {
    if (i < skipTo) return;
    if (item[i] === ")" && depth === 1) {
      AND_AT.lastIndex = i + 1;
      const m = AND_AT.exec(item);
      if (m) {
        pieces.push(item.slice(start, i + 1));
        start = i + 1 + m[0].length;
        skipTo = start;
      }
    }
  });
  pieces.push(item.slice(start));
  return pieces.map((piece) => piece.trim()).filter((piece) => piece !== "");
}

/** The names of an item (`a`, `"mes de venta"`, `inicio y fin`). null when a quoted name is not valid JSON. */
function readNames(text: string): string[] | null {
  const names: string[] = [];
  let cursor = 0;
  const readOne = (): boolean => {
    NAME_AT.lastIndex = cursor;
    const m = NAME_AT.exec(text);
    if (!m) return false;
    cursor = NAME_AT.lastIndex;
    const raw = m[0];
    if (raw.startsWith('"')) {
      try {
        names.push(JSON.parse(raw) as string);
      } catch {
        return false;
      }
    } else {
      names.push(raw);
    }
    return true;
  };
  if (!readOne()) return null;
  for (;;) {
    AND_AT.lastIndex = cursor;
    const m = AND_AT.exec(text);
    if (!m) break;
    cursor = AND_AT.lastIndex;
    if (!readOne()) return null;
  }
  return names;
}

/** The type of the standard named at the start of a parenthesis, or null (free description). */
function typeOfDescription(text: string | undefined): CodeType | null {
  if (text === undefined) return null;
  const first = splitTop(splitTop(splitTop(text, ":")[0], ",")[0], ";")[0];
  const s = first.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (s === "texto") return "texto";
  if (s === "numero") return "número";
  if (s === "fecha") return "fecha";
  if (s === "si/no") return "sí/no";
  if (s === "geojson como texto" || s === "geojson") return "GeoJSON como texto";
  return codeTypeOf({ name: "", type: s });
}

/** The columns of a `Filas` value (§2.3). */
export function parseFilas(value: string): HeaderColumn[] {
  const list = splitTop(stripTrailingComment(value), ";")[0];
  const items = splitTop(list, ",").map((piece) => piece.trim()).filter((piece) => piece !== "").flatMap(splitTypedPairs);
  const columns: HeaderColumn[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const m = ITEM.exec(item);
    if (!m) continue;
    const names = readNames(m[1]);
    if (names === null) continue;
    const declaredType = typeOfDescription(m[2]);
    for (const name of names) {
      if (seen.has(name)) continue;
      seen.add(name);
      columns.push({ name, declaredType });
    }
  }
  return columns;
}

// ---------------------------------------------------------------------------------------------------------------
// Types (§3.2)

const NUMBER_TYPE = /^(U?(TINY|SMALL|BIG|HUGE)?INT(EGER)?|INT[1248]|LONG|SHORT|FLOAT[48]?|REAL|DOUBLE|DECIMAL|NUMERIC)\b/i;
const TEXT_TYPE = /^(VARCHAR|TEXT|STRING|CHAR|BPCHAR|NVARCHAR|UUID|JSON)\b/i;
const NESTED_TYPE = /^(LIST|STRUCT|MAP|UNION|ARRAY)\b|\]$/i;
const GEOMETRY_NAME = /^(geometry|geom|geojson)$/i;
const BOOLEAN_TYPE = /^(BOOLEAN|BOOL|LOGICAL)$/i;

/** The type of the standard of a DuckDB column type, or null when it has none (TIME, INTERVAL, nested…). */
export function codeTypeOf(column: Pick<ColumnInfo, "name" | "type"> & { role?: ColumnInfo["role"] }): CodeType | null {
  const type = String(column.type ?? "").trim();
  if (type === "") return null;
  if (NESTED_TYPE.test(type)) return null;
  if (BOOLEAN_TYPE.test(type)) return "sí/no";
  if (isTemporalType(type)) return "fecha";
  if (NUMBER_TYPE.test(type)) return "número";
  if (TEXT_TYPE.test(type)) return column.role === "geometry" || GEOMETRY_NAME.test(column.name) ? "GeoJSON como texto" : "texto";
  return null;
}

const TEXT_LIKE: ReadonlySet<CodeType> = new Set<CodeType>(["texto", "GeoJSON como texto"]);
const compatible = (declared: CodeType, actual: CodeType) => declared === actual || (TEXT_LIKE.has(declared) && TEXT_LIKE.has(actual));

// ---------------------------------------------------------------------------------------------------------------
// Starter (§4.2)

/** A column name as the header writes it: bare when it is an identifier, else a JSON string (U+2028/9 escaped). */
export function formatHeaderColumnName(name: string): string {
  if (PLAIN_NAME.test(name)) return name;
  return JSON.stringify(name).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** The two header lines of the step's starter (`// Forma:` and `// Filas:`), no final newline. */
export function buildStarterHeader(columns: readonly ColumnInfo[]): string {
  const typePart = (column: ColumnInfo): string => {
    const ct = codeTypeOf(column);
    if (ct) return ` (${ct})`;
    const raw = String(column.type ?? "").replace(/[\r\n\u2028\u2029]+/g, " ").trim();
    return raw ? ` (${raw})` : "";
  };
  const items = columns.length > 0
    ? columns.map((column) => formatHeaderColumnName(column.name) + typePart(column))
    : ["categoria (texto)", "valor (número)"];
  const line1 = `// Forma: ${t("charts.catalog.verticalBar.label")}`;
  const line2 = `// Filas: ${items.join(", ")}; ${t("charts.codeStep.header.starterGrain")}`;
  return `${line1}\n${line2}`;
}

// ---------------------------------------------------------------------------------------------------------------
// What the code reads (§3.3) — a heuristic over the text, never runs it

const isLineBreak = (ch: string) => ch === "\n" || ch === "\r" || ch === "\u2028" || ch === "\u2029";

/** Same length as `code`, line breaks kept; comments and the content of strings and templates become spaces. */
function blankNonCode(code: string): string {
  const out = code.split("");
  const blank = (i: number) => {
    if (!isLineBreak(out[i])) out[i] = " ";
  };
  const n = code.length;
  let i = 0;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "/" && next === "/") {
      while (i < n && !isLineBreak(code[i])) blank(i++);
      continue;
    }
    if (ch === "/" && next === "*") {
      blank(i++);
      blank(i++);
      while (i < n && !(code[i] === "*" && code[i + 1] === "/")) blank(i++);
      if (i < n) {
        blank(i++);
        blank(i++);
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      i += 1;
      while (i < n && code[i] !== ch && !isLineBreak(code[i])) {
        if (code[i] === "\\") blank(i++);
        if (i < n) blank(i++);
      }
      if (i < n && code[i] === ch) i += 1;
      continue;
    }
    if (ch === "`") {
      i += 1;
      let depth = 0;
      while (i < n) {
        const c = code[i];
        if (depth === 0 && c === "`") break;
        if (c === "\\") {
          blank(i++);
          if (i < n) blank(i++);
          continue;
        }
        if (depth === 0 && c === "$" && code[i + 1] === "{") {
          depth = 1;
          blank(i++);
          blank(i++);
          continue;
        }
        if (depth > 0 && c === "{") depth += 1;
        else if (depth > 0 && c === "}") depth -= 1;
        blank(i++);
      }
      if (i < n) i += 1;
      continue;
    }
    i += 1;
  }
  return out.join("");
}

const ARROW_ONE = /(?<![\p{L}\p{M}\p{N}_$.])([\p{L}_$][\p{L}\p{M}\p{N}_$]*)\s*=>/gu;
const ARROW_LIST = /\(([^()]*)\)\s*=>/gu;
const FUNCTION_LIST = /\bfunction\b(?:\s*[\p{L}_$][\p{L}\p{M}\p{N}_$]*)?\s*\(([^()]*)\)/gu; // one optional name: linear
const PROPERTY_READ = /(?<![\p{L}\p{M}\p{N}_$.])([\p{L}_$][\p{L}\p{M}\p{N}_$]*)\s*\??\.\s*([\p{L}_$][\p{L}\p{M}\p{N}_$]*)(?![\p{L}\p{M}\p{N}_$])(?!\s*\()/gu;
const CHANNEL_KEYS = ["x", "y", "x1", "x2", "y1", "y2", "fx", "fy", "z", "fill", "stroke", "r", "text", "symbol", "opacity", "fillOpacity", "strokeOpacity", "strokeWidth", "rotate", "length", "weight", "href", "src"];
const CHANNEL_STRING = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}_$.])(${CHANNEL_KEYS.join("|")})\s*:\s*(["'])`, "gu");
const NOT_A_COLUMN: ReadonlySet<string> = new Set([
  "first", "last", "identity", "count", "distinct", "sum", "proportion", "proportion-facet", "deviation", "min", "min-index",
  "max", "max-index", "mean", "median", "variance", "mode",
  ...CHANNEL_KEYS,
]);
const PERCENTILE = /^p\d\d$/;
const IDENTIFIER = /^[\p{L}_$][\p{L}\p{M}\p{N}_$]*$/u;

function addParams(params: Set<string>, list: string): void {
  for (const piece of list.split(",")) {
    const name = piece.trim();
    if (IDENTIFIER.test(name)) params.add(name);
  }
}

/** The columns the code seems to read: `d.col` on a row parameter and `x: "col"` channel strings (§3.3). */
export function findColumnReads(code: string): ColumnRead[] {
  const blank = blankNonCode(code);

  const params = new Set<string>();
  for (const m of blank.matchAll(ARROW_ONE)) params.add(m[1]);
  for (const m of blank.matchAll(ARROW_LIST)) addParams(params, m[1]);
  for (const m of blank.matchAll(FUNCTION_LIST)) addParams(params, m[1]);
  params.delete("async");

  const reads: ColumnRead[] = [];
  for (const m of blank.matchAll(PROPERTY_READ)) {
    if (params.has(m[1])) reads.push({ name: m[2], index: m.index });
  }

  for (const m of blank.matchAll(CHANNEL_STRING)) {
    const quote = m[2];
    const open = m.index + m[0].length - 1;
    let text = "";
    let closed = false;
    for (let i = open + 1; i < code.length; i += 1) {
      const ch = code[i];
      if (ch === "\\" || isLineBreak(ch)) break;
      if (ch === quote) {
        closed = true;
        break;
      }
      text += ch;
    }
    if (!closed) continue;
    const bare = text.startsWith("-") ? text.slice(1) : text;
    if (NOT_A_COLUMN.has(bare) || PERCENTILE.test(bare)) continue;
    reads.push({ name: text, index: m.index });
  }

  reads.sort((a, b) => a.index - b.index);
  const seen = new Set<string>();
  return reads.filter((read) => {
    if (seen.has(read.name)) return false;
    seen.add(read.name);
    return true;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The check (§3.4) and its texts (§3.6)

/** Up to three quiet notes comparing the code's `// Filas:` line (and what the code reads) with the columns. */
export function checkCodeHeader(code: string, columns: readonly ColumnInfo[]): CodeHeaderNote[] {
  const header = readCodeHeader(code);
  if (header.filas === null || header.filas.length === 0) return [{ kind: "missing-filas" }];
  if (columns.length === 0) return [];
  const byName = new Map(columns.map((column) => [column.name, column] as const));
  const notes: CodeHeaderNote[] = [];

  for (const declared of header.filas) {
    if (byName.has(declared.name)) continue;
    const lower = declared.name.toLowerCase();
    const suggestion = columns.find((column) => column.name.toLowerCase() === lower)?.name;
    notes.push({ kind: "unknown-column", column: declared.name, ...(suggestion ? { suggestion } : {}) });
  }

  for (const declared of header.filas) {
    const column = byName.get(declared.name);
    if (!column || declared.declaredType === null) continue;
    const actual = codeTypeOf(column);
    if (actual !== null && !compatible(declared.declaredType, actual)) {
      notes.push({ kind: "type-mismatch", column: declared.name, declared: declared.declaredType, actual });
    }
  }

  if (code.length <= MAX_READ_SCAN_CHARS) {
    const headerNames = new Set(header.filas.map((declared) => declared.name));
    for (const read of findColumnReads(code)) {
      if (byName.has(read.name) && !headerNames.has(read.name)) notes.push({ kind: "undeclared-column", column: read.name });
    }
  }

  return notes.slice(0, MAX_HEADER_NOTES);
}

/** The notes the step shows: without the "missing-filas" invitation while `showMissingFilas` is false. */
export function visibleCodeHeaderNotes(notes: CodeHeaderNote[], showMissingFilas: boolean = SHOW_MISSING_FILAS_NOTE): CodeHeaderNote[] {
  return showMissingFilas ? notes : notes.filter((note) => note.kind !== "missing-filas");
}

/** The Spanish text of a note. */
export function describeCodeHeaderNote(note: CodeHeaderNote): string {
  switch (note.kind) {
    case "missing-filas":
      return t("charts.codeStep.header.missingFilas");
    case "unknown-column":
      return note.suggestion
        ? t("charts.codeStep.header.unknownColumnSuggestion", { column: note.column, suggestion: note.suggestion })
        : t("charts.codeStep.header.unknownColumn", { column: note.column });
    case "type-mismatch":
      return t("charts.codeStep.header.typeMismatch", { column: note.column, actual: note.actual, declared: note.declared });
    case "undeclared-column":
      return t("charts.codeStep.header.undeclaredColumn", { column: note.column });
  }
}
