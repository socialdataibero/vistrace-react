/**
 * The header of the code standard of «Crear gráfica desde código» (docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md).
 *
 * Pure module: it reads the leading `//` comment lines of a chart code (`// Forma:`, `// Filas:`…), compares the
 * `Filas` line with the columns of the previous step, and builds the two header lines of the step's starter.
 * It never runs the code: everything here is plain text scanning.
 */
import type { ColumnInfo } from "@/types/nodes";
import { t, tp } from "@/i18n";
import { formatInteger } from "@/i18n/format";
import { MIN_REDUCTION, isTemporalType } from "./sandbox/sandboxProtocol";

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
export const MAX_READ_SCAN_CHARS = 60000; // N4 and the text checks are skipped above this length; findColumnReads takes a few ms at this size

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

interface ScannedCode {
  /** Same length as the code, line breaks kept; comments and the content of strings and templates become spaces. */
  blank: string;
  /** The offset of every `//` that opens a comment while in code (never one inside a string, template or block comment). */
  lineCommentStarts: number[];
}

/** One pass over the code: its text without comments and strings, and where its line comments start. */
function scanNonCode(code: string): ScannedCode {
  const out = code.split("");
  const lineCommentStarts: number[] = [];
  const blank = (i: number) => {
    if (!isLineBreak(out[i])) out[i] = " ";
  };
  const n = code.length;
  let i = 0;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "/" && next === "/") {
      lineCommentStarts.push(i);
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
  return { blank: out.join(""), lineCommentStarts };
}

/** Same length as `code`, line breaks kept; comments and the content of strings and templates become spaces. */
function blankNonCode(code: string): string {
  return scanNonCode(code).blank;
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

// ---------------------------------------------------------------------------------------------------------------
// Text checks of the code standard, rules 3 and 4 (docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md §3) — text only, never runs it

/** The names the step gives the code: an exact copy of `NOMBRES` in public/chart-sandbox/runtime.js, in its order. */
export const STEP_NAMES: readonly string[] = [
  "Plot", "d3", "topojson", "datos", "data", "width", "ancho", "height", "alto", "columnas", "totalFilas",
  "TEMAS", "T", "ESTILO", "TIPO", "HALO", "GLOBO", "FUENTE", "punto", "formatear", "diferencia", "poblacion",
  "bloque", "titulo", "subtitulo", "pie", "colorCambio", "MAX_COLOR", "gruposDeColor", "helpers",
  "geometryFeatures", "waffleY", "sankey", "contenedor", "container",
];

/** Names checked at the top: retired helpers (hiding one that throws is harmless) and `contenedor` (declaring your own and returning it is valid) are left out. */
const CHECKED: ReadonlySet<string> = new Set(
  STEP_NAMES.filter((name) => !["helpers", "geometryFeatures", "waffleY", "sankey", "contenedor", "container"].includes(name)),
);
/**
 * Names checked inside a function or as a parameter: the natural names of a cell or a grid (`ancho`, `alto`,
 * `columnas`, `punto`) and the parameters of code from Observable and d3 (`data`, `width`, `height`) are left out, so
 * no approved recipe of the 127-form sweep gets a note. The standard forbids them all.
 */
const NESTED_CHECKED: ReadonlySet<string> = new Set(
  [...CHECKED].filter((name) => !["ancho", "alto", "columnas", "punto", "data", "width", "height"].includes(name)),
);
/** The function form (runtime.js FORMA_FUNCION): the frame calls it with (datos, ancho, alto). */
const POSITIONAL_PARAMS: readonly ReadonlySet<string>[] = [new Set(["datos", "data"]), new Set(["width", "ancho"]), new Set(["height", "alto"])];

export type CodeTextNote =
  | { kind: "reserved-name"; names: { name: string; line: number }[] } // one note for every name
  | { kind: "swallowed-code"; line: number };                            // rule 4, the first line

/** Where a name is declared: `depth` is the brace depth of the declaration (0 = the top of the code). */
export interface StepNameDeclaration { name: string; index: number; depth: number }

const ID_START = /[\p{L}_$]/u;
const ID_PART = /[\p{L}\p{M}\p{N}_$]/u;
const ID_AT = /[\p{L}_$][\p{L}\p{M}\p{N}_$]*/uy;
const DECLARATION_WORD = /(?<![\p{L}\p{M}\p{N}_$.])(?:const|let|var)(?![\p{L}\p{M}\p{N}_$])/gu;
const FUNCTION_NAME = /(?<![\p{L}\p{M}\p{N}_$.])function(?:\s*\*)?\s+([\p{L}_$][\p{L}\p{M}\p{N}_$]*)/gu;
const CLASS_NAME = /(?<![\p{L}\p{M}\p{N}_$.])class\s+([\p{L}_$][\p{L}\p{M}\p{N}_$]*)/gu;
const RETURN_WORD = /(?<![\p{L}\p{M}\p{N}_$.])return(?![\p{L}\p{M}\p{N}_$])/gu;
const LEADING_BLANKS = /^\s*/;
const FUNCTION_FORM = /^(?:function\b|async\b|\(|[A-Za-z_$][\w$]*\s*=>)/;
const CELL_START = /^((?:(?:viewof|mutable)\s+)?[A-Za-z_$][\w$]*\s*=)\s*\{/; // runtime.js INICIO_CELDA
const ASYNC_PREFIX = /^async\s*/;
const CONTINUES_LINE_END = /[+\-*/%&|^=<>?:,.(]/;
const CONTINUES_LINE_START = /[.?:+\-*/%&|^=<>,]/;

const isOpener = (ch: string) => ch === "(" || ch === "[" || ch === "{";
const isCloser = (ch: string) => ch === ")" || ch === "]" || ch === "}";
const isBlankChar = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);

function readIdentifier(text: string, at: number): string | null {
  ID_AT.lastIndex = at;
  const m = ID_AT.exec(text);
  return m ? m[0] : null;
}

function skipBlanks(text: string, at: number): number {
  let i = at;
  while (i < text.length && isBlankChar(text[i])) i += 1;
  return i;
}

/** For every opener of `blank`, the offset of the bracket that closes it (`blank.length` when none does). One pass. */
function closingBrackets(blank: string): Int32Array {
  const close = new Int32Array(blank.length).fill(-1);
  const stack: number[] = [];
  for (let i = 0; i < blank.length; i += 1) {
    const ch = blank[i];
    if (isOpener(ch)) stack.push(i);
    else if (isCloser(ch) && stack.length > 0) close[stack.pop() as number] = i;
  }
  for (const open of stack) close[open] = blank.length;
  return close;
}

/** `depth[i]` = number of `{` minus `}` before `i`. One pass. */
function braceDepths(blank: string): Int32Array {
  const depth = new Int32Array(blank.length + 1);
  let d = 0;
  for (let i = 0; i < blank.length; i += 1) {
    depth[i] = d;
    if (blank[i] === "{") d += 1;
    else if (blank[i] === "}") d -= 1;
  }
  depth[blank.length] = d;
  return depth;
}

/** The names a destructuring pattern declares (offsets inside `pattern`); default values and keys are skipped. */
function patternNames(pattern: string): { name: string; at: number }[] {
  const names: { name: string; at: number }[] = [];
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === "=") {
      // A default value: up to the `,` or the closing bracket at this level.
      let depth = 0;
      i += 1;
      while (i < pattern.length) {
        const c = pattern[i];
        if (isOpener(c)) depth += 1;
        else if (isCloser(c)) {
          if (depth === 0) break;
          depth -= 1;
        } else if (c === "," && depth === 0) break;
        i += 1;
      }
      continue;
    }
    const before = pattern[i - 1];
    const spread = pattern.slice(Math.max(0, i - 3), i) === "...";
    if (ID_START.test(ch) && (i === 0 || !ID_PART.test(before)) && (before !== "." || spread)) {
      const id = readIdentifier(pattern, i) as string;
      const after = pattern[skipBlanks(pattern, i + id.length)];
      if (after !== ":" && after !== "(" && after !== ".") names.push({ name: id, at: i });
      i += id.length;
      continue;
    }
    i += 1;
  }
  return names;
}

/** The parameters of a list (without its parentheses) with their position; `offset` is the list's offset in the code. */
function parameterNames(list: string, offset: number): { name: string; index: number; position: number }[] {
  const out: { name: string; index: number; position: number }[] = [];
  let depth = 0;
  let start = 0;
  let position = 0;
  const take = (end: number) => {
    const piece = list.slice(start, end);
    let lead = piece.length - piece.trimStart().length;
    let text = piece.trim();
    if (text.startsWith("...")) {
      text = text.slice(3);
      lead += 3;
    }
    if (text.startsWith("{") || text.startsWith("[")) {
      for (const n of patternNames(text)) out.push({ name: n.name, index: offset + start + lead + n.at, position });
    } else {
      const id = readIdentifier(text, 0);
      if (id) out.push({ name: id, index: offset + start + lead, position });
    }
    position += 1;
  };
  for (let k = 0; k < list.length; k += 1) {
    const c = list[k];
    if (isOpener(c)) depth += 1;
    else if (isCloser(c)) depth -= 1;
    else if (c === "," && depth === 0) {
      take(k);
      start = k + 1;
    }
  }
  take(list.length);
  return out;
}

/**
 * Every declaration of a name the step gives (`const`, `let`, `var`, destructuring, `function NAME`, `class NAME`,
 * parameters), with its brace depth; the parameters of the function form (the whole code is one function the frame
 * calls with datos, ancho, alto) are left out when their name fits their position. A heuristic over the text, linear
 * in its length.
 */
export function findStepNameDeclarations(code: string): StepNameDeclaration[] {
  const blank = blankNonCode(code);
  const close = closingBrackets(blank);
  const depthAt = braceDepths(blank);
  const lead = LEADING_BLANKS.exec(blank)?.[0].length ?? 0;
  const head = blank.slice(lead);
  const cellShift = CELL_START.test(head) ? 1 : 0;
  const depth = (index: number) => depthAt[index] - cellShift;
  const names = new Set(STEP_NAMES);
  const found: StepNameDeclaration[] = [];
  const add = (name: string, index: number, at: number) => {
    if (names.has(name)) found.push({ name, index, depth: at });
  };

  for (const m of blank.matchAll(DECLARATION_WORD)) {
    const level = depth(m.index);
    let i = m.index + m[0].length;
    for (;;) {
      i = skipBlanks(blank, i);
      if (blank[i] === "{" || blank[i] === "[") {
        const end = Math.min(close[i], blank.length - 1);
        for (const n of patternNames(blank.slice(i, end + 1))) add(n.name, i + n.at, level);
        i = end + 1;
      } else {
        const id = readIdentifier(blank, i);
        if (!id) break;
        add(id, i, level);
        i += id.length;
      }
      i = skipBlanks(blank, i);
      if (blank[i] === "=" && blank[i + 1] !== "=" && blank[i + 1] !== ">") {
        // Skip the initializer, jumping over brackets: `,` opens another declarator, `;`, a closer or the end of a
        // statement (automatic semicolon) ends the declaration.
        i += 1;
        let next = false;
        while (i < blank.length) {
          const c = blank[i];
          if (isOpener(c)) {
            i = close[i] + 1;
            continue;
          }
          if (isCloser(c) || c === ";") break;
          if (c === ",") {
            i += 1;
            next = true;
            break;
          }
          if (isLineBreak(c)) {
            let b = i - 1;
            while (b >= 0 && (blank[b] === " " || blank[b] === "\t")) b -= 1;
            const following = blank[skipBlanks(blank, i)];
            if ((b >= 0 && CONTINUES_LINE_END.test(blank[b])) || (following !== undefined && CONTINUES_LINE_START.test(following))) {
              i += 1;
              continue;
            }
            break;
          }
          i += 1;
        }
        if (next) continue;
        break;
      }
      if (blank[i] === ",") {
        i += 1;
        continue;
      }
      break;
    }
  }

  for (const m of blank.matchAll(FUNCTION_NAME)) add(m[1], m.index + m[0].length - m[1].length, depth(m.index));
  for (const m of blank.matchAll(CLASS_NAME)) add(m[1], m.index + m[0].length - m[1].length, depth(m.index));

  // The first function of the code, when the whole code is that function (no `return` at the top: a `return` there
  // means the code is a body and its first function a helper nobody calls with those positions).
  const asyncLead = lead + (ASYNC_PREFIX.exec(head)?.[0].length ?? 0);
  let functionForm = FUNCTION_FORM.test(head);
  if (functionForm) {
    for (const m of blank.matchAll(RETURN_WORD)) {
      if (depth(m.index) <= 0) {
        functionForm = false;
        break;
      }
    }
  }
  const addParams = (params: { name: string; index: number; position: number }[], at: number) => {
    const first = functionForm && (at === lead || at === asyncLead);
    for (const p of params) {
      if (first && POSITIONAL_PARAMS[p.position]?.has(p.name)) continue;
      add(p.name, p.index, depth(at) + 1);
    }
  };
  for (const m of blank.matchAll(FUNCTION_LIST)) addParams(parameterNames(m[1], m.index + m[0].length - 1 - m[1].length), m.index);
  for (const m of blank.matchAll(ARROW_LIST)) addParams(parameterNames(m[1], m.index + 1), m.index);
  for (const m of blank.matchAll(ARROW_ONE)) {
    if (m[1] !== "async") addParams([{ name: m[1], index: m.index, position: 0 }], m.index);
  }

  return found.sort((a, b) => a.index - b.index);
}

const PAIR_VALUE = String.raw`(?:-?\d+(?:\.\d+)?|"[^"\n]*"|'[^'\n]*'|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\([^()\n]*\))?|\[[^\]\n]*\]|\{[^}\n]*\})`;
const PAIR = new RegExp(String.raw`(?:^|[\s,{(])[A-Za-z_$][\w$]*\s*:\s*${PAIR_VALUE}\s*(?=,|\}|$)`, "g");

/** The offset where each line starts (`\r\n` is one break). */
function lineStarts(code: string): number[] {
  const starts = [0];
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (!isLineBreak(ch)) continue;
    if (ch === "\r" && code[i + 1] === "\n") i += 1;
    starts.push(i + 1);
  }
  return starts;
}

/** 1-based line of `index`. */
function lineOf(starts: number[], index: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * The text notes of the code standard: rule 3 (a name the step gives is declared, which hides it) and rule 4 (code
 * after a `//` comment on the same line). Quiet, never block the drawing; skipped above MAX_READ_SCAN_CHARS.
 */
export function checkCodeText(code: string): CodeTextNote[] {
  if (code.length > MAX_READ_SCAN_CHARS) return [];
  const starts = lineStarts(code);
  const notes: CodeTextNote[] = [];

  const seen = new Set<string>();
  const reserved: { name: string; line: number }[] = [];
  for (const declaration of findStepNameDeclarations(code)) {
    const checked = declaration.depth <= 0 ? CHECKED : NESTED_CHECKED;
    if (!checked.has(declaration.name) || seen.has(declaration.name)) continue;
    seen.add(declaration.name);
    reserved.push({ name: declaration.name, line: lineOf(starts, declaration.index) });
  }
  if (reserved.length > 0) notes.push({ kind: "reserved-name", names: reserved });

  const { blank, lineCommentStarts } = scanNonCode(code);
  for (const at of lineCommentStarts) {
    const line = lineOf(starts, at);
    const lineStart = starts[line - 1];
    if (blank.slice(lineStart, at).trim() === "") continue; // a comment on its own line may be code turned off on purpose
    let end = at;
    while (end < code.length && !isLineBreak(code[end])) end += 1;
    const text = code.slice(at + 2, end).trim();
    if (!text.endsWith(",")) continue;
    PAIR.lastIndex = 0;
    if (!PAIR.test(text)) continue;
    notes.push({ kind: "swallowed-code", line });
    break;
  }
  return notes;
}

// ---------------------------------------------------------------------------------------------------------------
// The notes of the step, together: one list under the code, at most MAX_HEADER_NOTES

/** Notes from what the frame measured on the drawing on screen (its «dibujada» answer). */
export type FrameNote = { kind: "invalid-measures"; count: number } | { kind: "reduced"; percent: number; atMinimum?: true };

export type CodeStepNote = CodeHeaderNote | CodeTextNote | FrameNote;

/** Below this factor the letter of a shrunken chart reads badly (TIPO.valor 12.5 px × 0.75 ≈ 9.4 px). */
export const REDUCED_NOTE_BELOW = 0.75;
/**
 * Whether the step shows the note about invalid measures. false until the frame's count is checked in a real browser
 * against the approved recipes of the 127-form sweep (it could not be checked when it was built: see
 * dev-local/cambios-2026-12-10/estandar/construccion.md); the frame sends the count either way.
 */
export const SHOW_INVALID_MEASURES_NOTE = false;

/** The notes from the frame's numbers: invalid measures (when any) and a shrink below REDUCED_NOTE_BELOW. */
export function frameNotes(
  drawn: { reduction?: number; invalidMeasures?: number } | null,
  showInvalidMeasures: boolean = SHOW_INVALID_MEASURES_NOTE,
): FrameNote[] {
  if (!drawn) return [];
  const notes: FrameNote[] = [];
  if (showInvalidMeasures && typeof drawn.invalidMeasures === "number" && drawn.invalidMeasures > 0) {
    notes.push({ kind: "invalid-measures", count: drawn.invalidMeasures });
  }
  if (typeof drawn.reduction === "number" && drawn.reduction < REDUCED_NOTE_BELOW) {
    notes.push({ kind: "reduced", percent: Math.floor(drawn.reduction * 100), ...(drawn.reduction <= MIN_REDUCTION ? { atMinimum: true as const } : {}) });
  }
  return notes;
}

/** Lower comes first: what breaks the drawing before what only documents it. */
const NOTE_PRIORITY: Record<CodeStepNote["kind"], number> = {
  "reserved-name": 1,
  "invalid-measures": 2,
  "unknown-column": 3,
  "swallowed-code": 4,
  "type-mismatch": 5,
  "undeclared-column": 6,
  reduced: 7,
  "missing-filas": 8,
};

/** The notes in order of priority (stable within a kind), at most MAX_HEADER_NOTES: ante la duda, menos notas. */
export function orderCodeStepNotes(notes: CodeStepNote[]): CodeStepNote[] {
  return notes
    .map((note, index) => ({ note, index }))
    .sort((a, b) => NOTE_PRIORITY[a.note.kind] - NOTE_PRIORITY[b.note.kind] || a.index - b.index)
    .slice(0, MAX_HEADER_NOTES)
    .map(({ note }) => note);
}

const LISTED_NAMES = 3;

/** The Spanish text of any note of the step. */
export function describeCodeStepNote(note: CodeStepNote): string {
  switch (note.kind) {
    case "reserved-name": {
      if (note.names.length === 1) return t("charts.codeStep.notes.reservedNameOne", { line: note.names[0].line, name: note.names[0].name });
      const items = note.names.slice(0, LISTED_NAMES).map(({ name, line }) => t("charts.codeStep.notes.reservedNameItem", { name, line }));
      const rest = note.names.length - LISTED_NAMES;
      const list = items.join(", ") + (rest > 0 ? `, ${t("charts.codeStep.notes.reservedNameMore", { count: formatInteger(rest) })}` : "");
      return t("charts.codeStep.notes.reservedNameMany", { list });
    }
    case "swallowed-code":
      return t("charts.codeStep.notes.swallowedCode", { line: note.line });
    case "invalid-measures":
      return tp("charts.codeStep.notes.invalidMeasures", note.count, { count: formatInteger(note.count) });
    case "reduced":
      return t(note.atMinimum ? "charts.codeStep.notes.reducedAtMinimum" : "charts.codeStep.notes.reduced", { percent: formatInteger(note.percent) });
    default:
      return describeCodeHeaderNote(note);
  }
}

/** The React key of a note: its kind and its column or line. */
export function codeStepNoteKey(note: CodeStepNote): string {
  return `${note.kind}:${"column" in note ? note.column : "line" in note ? note.line : ""}`;
}
