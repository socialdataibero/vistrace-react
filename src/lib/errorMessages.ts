/**
 * The single place that turns technical errors (DuckDB, the engine, the JS runner, HTTP) into plain
 * Spanish copy. The English texts thrown by src/engine and src/stores are matched here, never edited
 * at their source. All copy comes from the `errors` area of the catalog.
 */
import { t, type MessageKey } from "@/i18n";

export type ErrorKind =
  | "conversion"
  | "type-mismatch"
  | "column"
  | "table"
  | "ambiguous"
  | "function"
  | "group-by"
  | "syntax"
  | "readonly"
  | "date"
  | "range"
  | "memory"
  | "input"
  | "code"
  | "cycle"
  | "network"
  | "session"
  | "permission"
  | "not-found"
  | "too-large"
  | "timeout"
  | "server"
  | "unknown";

export interface ErrorContext {
  /** Node type id of the step that failed ("join", "sql"…). */
  nodeType?: string;
  join?: { leftColumn?: string; rightColumn?: string; leftType?: string; rightType?: string };
  /** Query text of a SQL step, to tell a misspelled first word from a write statement. */
  sql?: string;
}

export interface HumanError {
  kind: ErrorKind;
  title: string;
  detail?: string;
  hint?: string;
  /** Original technical text (without a leading "Error:"), for a "Detalles técnicos" section. */
  raw: string;
  /**
   * What the "Detalles técnicos" box shows. A known fixed engine message appears in Spanish with the
   * original in parentheses (for support); anything else is the original text as it came.
   */
  technical: string;
}

export type TypeFamily = "integer" | "number" | "text" | "date" | "boolean" | "geometry" | "other";

/** Groups a DuckDB type name into a family the user understands. */
export function typeFamily(sqlType?: string): TypeFamily {
  const type = (sqlType ?? "").toUpperCase();
  if (/^(U?(TINY|SMALL|BIG|HUGE)?INT(EGER|\d+)?|U?INT\d*|LONG|SHORT)$/.test(type)) return "integer";
  if (/^(DOUBLE|FLOAT\d*|REAL|DECIMAL|NUMERIC)/.test(type)) return "number";
  if (/^(VARCHAR|TEXT|STRING|CHAR|BPCHAR|UUID)/.test(type)) return "text";
  if (/^(DATE|TIME|TIMESTAMP|INTERVAL)/.test(type)) return "date";
  if (/^(BOOL|BOOLEAN|LOGICAL)$/.test(type)) return "boolean";
  if (/^(GEOMETRY|WKB_BLOB|POINT|POLYGON)/.test(type)) return "geometry";
  return "other";
}

/** "INT64" → "números enteros", "VARCHAR" → "texto"… */
export function describeType(sqlType?: string): string {
  return t(`errors.types.${typeFamily(sqlType)}`);
}

const FUNCTION_KEYS = { count: "count", sum: "sum", avg: "avg", mean: "avg", min: "min", max: "max" } as const;

function describeFunction(name: string): string {
  const key = FUNCTION_KEYS[name.toLowerCase() as keyof typeof FUNCTION_KEYS];
  return key ? t(`errors.functions.${key}`) : name;
}

function messageOf(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    return error.name && error.name !== "Error" ? `${error.name}: ${error.message}` : error.message;
  }
  if (error && typeof error === "object" && "message" in error) {
    const { message } = error as { message: unknown };
    if (Array.isArray(message)) return message.map(String).join("; ");
    if (typeof message === "string") return message;
  }
  return String(error ?? "");
}

function toRaw(error: unknown): string {
  return messageOf(error).replace(/^(?:Error:\s*)+/, "").trim();
}

/** Drops the SQL excerpt / caret lines and replaces internal table ids with plain words. */
function clean(raw: string): string {
  return raw
    .replace(/\s*LINE \d+:[\s\S]*$/, "")
    .replace(/^\s*\^\s*$/gm, "")
    .replace(/"?_node_[0-9a-zA-Z-]+"?/g, t("errors.previousStep"))
    .trim();
}

interface Copy {
  kind: ErrorKind;
  title: string;
  detail?: string;
  hint?: string;
  /** The raw text is a known fixed engine/server message: show it translated in the technical details. */
  fixed?: boolean;
}

type Rule = (text: string, ctx: ErrorContext, raw: string) => Copy | null;

const msg = (key: MessageKey, params?: Record<string, string>) => t(key, params);

function simple(pattern: RegExp, kind: ErrorKind, title: MessageKey, hint?: MessageKey, detail?: MessageKey): Rule {
  return (text) =>
    pattern.test(text)
      ? { kind, title: msg(title), hint: hint && msg(hint), detail: detail && msg(detail) }
      : null;
}

/** Marks the rule's copy as a known fixed message, so the technical details show it in Spanish. */
function fixed(rule: Rule): Rule {
  return (text, ctx, raw) => {
    const copy = rule(text, ctx, raw);
    return copy ? { ...copy, fixed: true } : null;
  };
}

const SQL_READ_STARTS = ["SELECT", "WITH", "FROM", "DESCRIBE", "SUMMARIZE", "SHOW", "EXPLAIN"];
/** Writes and other statements: known words that are not misspelled, so the "only reading" message stays. */
const SQL_WRITE_STARTS = new Set([
  "INSERT", "UPDATE", "DELETE", "DROP", "CREATE", "ALTER", "TRUNCATE", "REPLACE", "MERGE", "COPY", "ATTACH",
  "DETACH", "INSTALL", "LOAD", "PRAGMA", "SET", "CALL", "EXPORT", "IMPORT", "VACUUM", "CHECKPOINT", "GRANT",
  "REVOKE", "USE", "BEGIN", "COMMIT", "ROLLBACK",
  // Valid DuckDB statements that read, but the server only admits SELECT/WITH/FROM/DESCRIBE/SUMMARIZE/SHOW/EXPLAIN.
  "VALUES", "PIVOT", "UNPIVOT", "TABLE", "PREPARE", "EXECUTE", "DEALLOCATE", "ANALYZE", "FORCE", "RESET", "ABORT",
]);

/**
 * First word of a query, read the way the server reads it (no strings, comments or opening parentheses), as the
 * person wrote it: compare it in upper case, show it as written.
 */
function firstSqlWord(sql: string): string | undefined {
  return sql
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim()
    .replace(/^\(+\s*/, "")
    // A word with an accent or digit right after it, or a single letter, is not read as a word here.
    .match(/^([a-zA-Z]{2,})(?![\p{L}\p{N}_])/u)?.[1];
}

/** Edit distance where swapping two neighbour letters counts once ("WIHT" is one slip from "WITH"). */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function closestReadStart(word: string): { start: string; distance: number } | undefined {
  const limit = word.length <= 4 ? 1 : 2;
  let best: { start: string; distance: number } | undefined;
  for (const start of SQL_READ_STARTS) {
    const distance = editDistance(word, start);
    if (distance <= limit && (!best || distance < best.distance)) best = { start, distance };
  }
  return best;
}

/** A word one slip away from a write word ("DELET") is a write attempt: it is not offered a read word. */
function isNearWriteStart(word: string, readDistance: number): boolean {
  if (word.length < 4) return false;
  for (const start of SQL_WRITE_STARTS) {
    if (start.length >= 4 && editDistance(word, start) <= Math.min(1, readDistance - 1)) return true;
  }
  return false;
}

const readOnlyCopy = (): Copy => ({
  kind: "readonly",
  title: msg("errors.readOnly.title"),
  detail: msg("errors.readOnly.detail"),
  hint: msg("errors.readOnly.hint"),
});

/**
 * What the first word of the person's query says, when the server refused it: a write word (or one slip from
 * one) gets the "only reading" message, a word that is neither read nor write gets "not recognised" with the
 * likely read word. A read word, or a query that is not known, gives null.
 */
function firstWordCopy(written: string | undefined): Copy | null {
  if (!written) return null;
  const word = written.toUpperCase();
  if (SQL_READ_STARTS.includes(word)) return null;
  if (SQL_WRITE_STARTS.has(word)) return readOnlyCopy();
  const closest = closestReadStart(word);
  if (isNearWriteStart(word, closest ? closest.distance : Infinity)) return readOnlyCopy();
  const suggestion = closest?.start;
  return {
    kind: "readonly",
    title: msg("errors.unknownStart.title"),
    detail: msg("errors.unknownStart.detail", { word: written }),
    hint: suggestion ? msg("errors.unknownStart.hintSuggest", { suggestion }) : msg("errors.unknownStart.hint"),
  };
}

/** "Only read-only queries": a first word that is neither read nor write is a typo, not a write attempt. */
const readOnlyRule: Rule = (text, ctx) => {
  if (!/Only read-only queries/i.test(text)) return null;
  return firstWordCopy(ctx.sql ? firstSqlWord(ctx.sql) : undefined) ?? readOnlyCopy();
};

/**
 * A SQL step with an input goes to the server wrapped in WITH, so a misspelled or write first word comes back
 * as a syntax error at that word instead of "Only read-only queries". When the error points at the first word
 * the person wrote, say the same as without an input.
 */
const firstWordSyntaxRule: Rule = fixed((text, ctx) => {
  const token = /syntax error at or near "(.+?)"/i.exec(text)?.[1];
  if (!token || !ctx.sql) return null;
  const word = firstSqlWord(ctx.sql);
  return word && word.toUpperCase() === token.toUpperCase() ? firstWordCopy(word) : null;
});

function httpStatus(text: string): number | null {
  const match = /\bError (\d{3})\b/.exec(text);
  return match ? Number(match[1]) : null;
}

const JS_ERROR_DETAILS = {
  TypeError: "errors.jsError.typeDetail",
  ReferenceError: "errors.jsError.referenceDetail",
  SyntaxError: "errors.jsError.syntaxDetail",
  RangeError: "errors.jsError.rangeDetail",
} as const satisfies Record<string, MessageKey>;

const INTERNAL_QUALIFIER = /^_node_[0-9a-zA-Z-]+\./;

/** "Candidate bindings" of DuckDB as plain column names (internal step ids removed). */
function candidateColumns(raw: string): string | undefined {
  const list = /Candidate bindings:\s*(.+?)(?:$|\n)/i.exec(raw)?.[1];
  if (!list) return undefined;
  const names = list
    .split(",")
    .map((item) => item.replace(/"/g, "").trim().replace(INTERNAL_QUALIFIER, ""))
    .filter(Boolean);
  return names.length > 0 ? Array.from(new Set(names)).join(", ") : undefined;
}

/**
 * Which join column holds the text and which one the other type. DuckDB names the text column at the end of
 * the line ("… when casting from source column Nombre del juego"); names may contain spaces.
 */
function resolveJoinColumns(
  text: string,
  join: ErrorContext["join"] = {},
): { textColumn?: string; otherColumn?: string } {
  const { leftColumn, rightColumn, leftType, rightType } = join;
  const tail = /source column\s+(.+)$/im.exec(text)?.[1]?.replace(/["']/g, "").trim();
  if (tail) {
    const matches = (column?: string) => Boolean(column) && (tail === column || tail.startsWith(`${column} `));
    const leftMatches = matches(leftColumn);
    const rightMatches = matches(rightColumn);
    if (leftMatches && (!rightMatches || leftColumn!.length >= rightColumn!.length)) {
      return { textColumn: leftColumn, otherColumn: rightColumn };
    }
    if (rightMatches) return { textColumn: rightColumn, otherColumn: leftColumn };
    return { textColumn: tail };
  }
  const leftIsText = typeFamily(leftType) === "text";
  const rightIsText = typeFamily(rightType) === "text";
  if (leftColumn && leftIsText && !rightIsText) return { textColumn: leftColumn, otherColumn: rightColumn };
  if (rightColumn && rightIsText && !leftIsText) return { textColumn: rightColumn, otherColumn: leftColumn };
  return {};
}

/**
 * Spanish texts the server writes for a SQL step (HTTP 400). They may carry a name typed by the person
 * («X»: any characters, even English words such as "overflow" or "timeout"), so they are matched whole,
 * before every English rule, and shown exactly as written.
 */
const SERVER_TABLE_TEXTS = [
  /^No se encontró la tabla «[\s\S]+» entre las de tu cuenta\. Revisa el nombre o súbela desde «Datos»\.$/,
  /^El nombre de tabla «[\s\S]+» no está permitido\. Usa otro nombre\.$/,
];
// Today the generic fallback already shows these as written; matching them here only pins that
// behaviour so a future English rule cannot swallow them.
const SERVER_LIMIT_TEXTS = [
  /^La consulta devuelve más de \d+ filas\. Agrega un LIMIT o agrupa los datos\.$/,
  /^El límite no puede ser mayor que \d+\.$/,
];
const SERVER_NO_RESULT_TEXT = /^El paso anterior no tiene resultado: ejecútalo o corrígelo primero\.$/;

/** DuckDB texts for a file it could not read, with the format named to the person. */
const FILE_READ_ERRORS: Array<[RegExp, string]> = [
  [/Malformed JSON in file/i, "JSON"],
  [/CSV Error on Line|Error when sniffing file/i, "CSV"],
  [/too small to be a Parquet file|No magic bytes found at end of file/i, "Parquet"],
];
const DATE_OR_TYPE_WORDS = /\b(?:date|time|timestamp|interval|timezone|cast|convert|conversion|type)\b/i;

const RULES: Rule[] = [
  // Whole server texts shown as written. Only internal step ids are replaced, as in clean().
  (_text, _ctx, raw) => {
    const written = raw.replace(/"?_node_[0-9a-zA-Z-]+"?/g, t("errors.previousStep")).trim();
    if (SERVER_TABLE_TEXTS.some((re) => re.test(written))) return { kind: "table", title: written };
    if (SERVER_NO_RESULT_TEXT.test(written)) return { kind: "input", title: written };
    if (SERVER_LIMIT_TEXTS.some((re) => re.test(written))) return { kind: "unknown", title: written };
    return null;
  },
  // DuckDB conversion / cast errors.
  (text, ctx) => {
    const match = /Could not convert string '(.*?)' to (\w+)/i.exec(text);
    if (!match) return null;
    const [, value, target] = match;
    if (ctx.nodeType !== "join") {
      const type = describeType(target);
      return {
        kind: "conversion",
        title: msg("errors.conversion.title"),
        detail: msg("errors.conversion.detail", { value, type }),
        hint: msg("errors.conversion.hint", { type }),
      };
    }
    const { textColumn, otherColumn } = resolveJoinColumns(text, ctx.join);
    const otherType = describeType(target);
    let detail: string;
    if (textColumn && otherColumn) detail = msg("errors.conversion.joinDetail", { textColumn, value, otherColumn, otherType });
    else if (textColumn) detail = msg("errors.conversion.joinDetailOneColumn", { textColumn, value, otherType });
    else detail = msg("errors.conversion.joinDetailNoColumn", { value, otherType });
    return {
      kind: "conversion",
      title: msg("errors.conversion.joinTitle"),
      detail,
      hint: msg("errors.conversion.joinHint"),
    };
  },
  (text, ctx) => {
    const match = /Cannot compare values of type (\w+) and (?:type )?(\w+)/i.exec(text);
    if (!match) return null;
    return {
      kind: "type-mismatch",
      title: msg(ctx.nodeType === "join" ? "errors.typeMismatch.joinTitle" : "errors.typeMismatch.title"),
      detail: msg("errors.typeMismatch.detail", { left: describeType(match[1]), right: describeType(match[2]) }),
      hint: msg("errors.typeMismatch.hint"),
    };
  },
  (text) => {
    const match = /Ambiguous reference to column name "(.+?)"/i.exec(text);
    if (!match) return null;
    return { kind: "ambiguous", title: msg("errors.ambiguous.title", { column: match[1] }), hint: msg("errors.ambiguous.hint") };
  },
  (text, _ctx, raw) => {
    const match =
      /Referenced column "(.+?)" not found/i.exec(text) ??
      /Column with name "?([^"\s]+?)"? does not exist/i.exec(text) ??
      /does not have a column named "(.+?)"/i.exec(text) ??
      /\bcolumn "(.+?)" (?:not found|does not exist)/i.exec(text);
    if (!match) return null;
    const candidates = candidateColumns(raw);
    const detail = msg("errors.column.detail");
    return {
      kind: "column",
      title: msg("errors.column.title", { column: match[1] }),
      detail: candidates ? `${detail} ${msg("errors.column.candidates", { list: candidates })}` : detail,
      hint: msg("errors.column.hint"),
    };
  },
  (text) => {
    const match =
      /Table with name "?([^"\s!]+?)"? does not exist/i.exec(text) ??
      /Referenced table "(.+?)" not found/i.exec(text);
    if (match) return { kind: "table", title: msg("errors.table.title", { table: match[1] }), hint: msg("errors.table.hint") };
    return /Catalog Error/i.test(text)
      ? { kind: "table", title: msg("errors.table.genericTitle"), hint: msg("errors.table.hint") }
      : null;
  },
  (text) => {
    const match = /No function matches[^']*'(\w+)\(([\w ]*)/i.exec(text);
    if (!match) return null;
    return {
      kind: "function",
      title: msg("errors.function.title", { fn: describeFunction(match[1]) }),
      detail: match[2] ? msg("errors.function.detail", { type: describeType(match[2].trim()) }) : undefined,
      hint: msg("errors.function.hint"),
    };
  },
  fixed((text) => {
    const match = /^(\w+) requires a numeric column\. "(.+?)" is not numeric/i.exec(text);
    if (!match) return null;
    const fn = describeFunction(match[1]);
    return {
      kind: "function",
      title: msg("errors.numericColumn.title", { column: match[2] }),
      hint: msg("errors.numericColumn.hint", { fn }),
    };
  }),
  simple(/must appear in the GROUP BY clause|must be part of an aggregate/i, "group-by", "errors.groupBy.title", "errors.groupBy.hint", "errors.groupBy.detail"),
  firstWordSyntaxRule,
  // The parser stopped at the end of the query (an unclosed parenthesis or quote). The server refuses it as
  // "Consulta no permitida: syntax error at end of input"; it is a writing error, not access to a table.
  (text) =>
    /syntax error at end of input|unterminated quoted (?:string|identifier)/i.test(text)
      ? {
          kind: "syntax",
          title: msg("errors.syntax.title"),
          detail: msg("errors.syntax.incompleteDetail"),
          hint: msg("errors.syntax.incompleteHint"),
        }
      : null,
  (text, _ctx, raw) => {
    const match = /syntax error at or near "(.+?)"/i.exec(text);
    if (match) {
      // The server puts the step's internal id where the person wrote «input»; name what they wrote.
      const written = /syntax error at or near "+_node_[0-9a-zA-Z-]+/i.test(raw) ? "input" : match[1];
      return {
        kind: "syntax",
        title: msg("errors.syntax.title"),
        detail: msg("errors.syntax.detail", { token: written }),
        hint: msg("errors.syntax.hint"),
      };
    }
    // The server puts any other parser message after "Consulta no permitida: ".
    return /^(?:Consulta no permitida:\s*)?(?:Parser Error|syntax error)/i.test(text)
      ? { kind: "syntax", title: msg("errors.syntax.title"), hint: msg("errors.syntax.hint") }
      : null;
  },
  fixed(simple(/Unbalanced parenthes/i, "syntax", "errors.parentheses.title")),
  fixed(simple(/Only one SQL statement/i, "readonly", "errors.singleStatement.title", "errors.singleStatement.hint", "errors.singleStatement.detail")),
  fixed(readOnlyRule),
  // A write statement after the WITH that wraps a connected SQL step ("WITH … DELETE FROM …"): the server's
  // check answers this in English. Only writes reach it, so it is the "only reading" message.
  fixed((text) => (/Only SELECT statements can be serialized/i.test(text) ? readOnlyCopy() : null)),
  // The server's own words for a query that is more than one statement.
  (text) =>
    /^Consulta no permitida: una sola sentencia SQL por consulta$/i.test(text)
      ? {
          kind: "readonly",
          title: msg("errors.singleStatement.title"),
          detail: msg("errors.singleStatement.detail"),
          hint: msg("errors.singleStatement.hint"),
        }
      : null,
  // Left: a table, schema or function the account may not use (vistrace-server sql-references.ts and
  // denied-functions). Only then the hint about the account's own tables.
  (text) => {
    if (!/^(Consulta no permitida|La tabla pertenece a otro usuario)/i.test(text)) return null;
    return { kind: "permission", title: text, detail: msg("errors.forbidden.detail"), hint: msg("errors.forbidden.hint") };
  },
  // A file the server could not read as its format when it was uploaded (DuckDB read_json / read_csv /
  // read_parquet). Before the date rule: these are "Invalid Input Error" too, and the CSV one lists date options.
  (text) => {
    const format = FILE_READ_ERRORS.find(([pattern]) => pattern.test(text))?.[1];
    return format ? { kind: "input", title: msg("errors.fileRead.title", { format }), hint: msg("errors.fileRead.hint") } : null;
  },
  (text) => {
    const match = /Could not parse string "(.*?)" according to format/i.exec(text);
    if (match) {
      return {
        kind: "date",
        title: msg("errors.date.title"),
        detail: msg("errors.date.detail", { value: match[1] }),
        hint: msg("errors.date.hint"),
      };
    }
    // Only an "Invalid Input Error" that speaks of a date, a time or a type conversion is about a value's format.
    const firstLine = text.split("\n", 1)[0];
    return /Invalid Input Error/i.test(firstLine) && DATE_OR_TYPE_WORDS.test(firstLine)
      ? { kind: "date", title: msg("errors.date.title"), hint: msg("errors.date.hint") }
      : null;
  },
  simple(/Out of Range Error|overflow|Division by zero/i, "range", "errors.range.title", "errors.range.hint", "errors.range.detail"),
  simple(/Out of Memory Error/i, "memory", "errors.memory.title", "errors.memory.hint"),
  // Engine / store messages (src/engine/executors, src/stores/dagStore.ts).
  fixed(simple(/Join node requires two input connections/i, "input", "errors.joinInputs.title", "errors.joinInputs.hint")),
  fixed(simple(/requires an input connection/i, "input", "errors.noInput.title", "errors.noInput.hint")),
  fixed(simple(/Both upstream nodes must have results|Upstream node has no results/i, "input", "errors.upstreamEmpty.title", "errors.upstreamEmpty.hint")),
  fixed(simple(/Join columns must be specified/i, "input", "errors.joinColumns.title", "errors.joinColumns.hint")),
  fixed(simple(/^No table selected/i, "input", "errors.noTable.title", "errors.noTable.hint")),
  fixed(simple(/^No SQL query provided/i, "input", "errors.noQuery.title")),
  fixed(simple(/^No JavaScript code provided/i, "input", "errors.noCode.title")),
  fixed(simple(
    /only works when this SQL node has an upstream table|variable "input" is only available/i,
    "input",
    "errors.inputVariable.title",
    "errors.inputVariable.hint",
    "errors.inputVariable.detail",
  )),
  fixed(simple(/JavaScript nodes must return an array/i, "code", "errors.jsResult.title", "errors.jsResult.hint")),
  fixed((text) => {
    const match = /JavaScript row (\d+) is not an object/i.exec(text);
    if (!match) return null;
    return {
      kind: "code",
      title: msg("errors.jsResult.title"),
      detail: msg("errors.jsResult.rowDetail", { row: match[1] }),
      hint: msg("errors.jsResult.hint"),
    };
  }),
  fixed(simple(/Cycle detected/i, "cycle", "errors.cycle.title", "errors.cycle.hint")),
  // Network and HTTP.
  simple(/Failed to fetch|NetworkError|Load failed|ERR_NETWORK/i, "network", "errors.network.title", "errors.network.hint"),
  (text) => {
    const status = httpStatus(text);
    if (status === 401 || /Tu sesión expiró|Unauthorized/i.test(text)) {
      return { kind: "session", title: msg("errors.session.title"), hint: msg("errors.session.hint") };
    }
    if (status === 403 || /insufficient_role|Forbidden/i.test(text)) return { kind: "permission", title: msg("errors.permission.title") };
    if (status === 413 || /too large|demasiado grande/i.test(text)) {
      return { kind: "too-large", title: msg("errors.tooLarge.title"), hint: msg("errors.tooLarge.hint") };
    }
    if (status === 408 || status === 504 || /timeout|timed out/i.test(text)) {
      return { kind: "timeout", title: msg("errors.timeout.title"), hint: msg("errors.timeout.hint") };
    }
    if (status === 404) return { kind: "not-found", title: msg("errors.notFound.title") };
    if (status !== null && status >= 500) return { kind: "server", title: msg("errors.server.title"), hint: msg("errors.server.hint") };
    return null;
  },
  (text, ctx) => {
    if (ctx.nodeType !== "javascript") return null;
    const match = /^(TypeError|ReferenceError|SyntaxError|RangeError):/.exec(text);
    if (!match) return null;
    const detail = JS_ERROR_DETAILS[match[1] as keyof typeof JS_ERROR_DETAILS];
    return { kind: "code", title: msg("errors.jsError.title"), detail: msg(detail), hint: msg("errors.jsError.hint") };
  },
];

const SPANISH_TEXT = /[áéíóúñ¿¡]|^No se /i;
/** DuckDB / engine prefixes ("Binder Error:", "Conversion Error:"…): such a message is English. */
const ENGLISH_ERROR_PREFIX = /^[A-Z][A-Za-z ]*\bError\b/;

/** Spanish copy from the backend or persistence. Quoted names and values do not count: "año" is a column. */
function isSpanish(text: string): boolean {
  if (ENGLISH_ERROR_PREFIX.test(text)) return false;
  const withoutQuoted = text.replace(/"[^"]*"|'[^']*'/g, "");
  return SPANISH_TEXT.test(withoutQuoted);
}

/** Spanish technical text of a known fixed message, with the English original in parentheses. */
function withOriginal(copy: Copy, raw: string): string {
  const message = [copy.title, copy.detail].filter(Boolean).join("\n");
  return msg("errors.technical.withOriginal", { message, raw });
}

/** Ends a sentence with a period unless it already ends with one (or with ? ! … :), quotes and parentheses aside. */
function asSentence(part: string): string {
  return /[.!?…:][»"')\]]*$/.test(part) ? part : `${part}.`;
}

/**
 * Joins a title, a detail and a hint into one line of text (a dialog message, a live announcement). Titles
 * have no final period, so each part is ended as a sentence: two sentences never run together.
 */
export function joinSentences(...parts: Array<string | undefined | null>): string {
  return parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .map(asSentence)
    .join(" ");
}

export function humanizeError(error: unknown, ctx: ErrorContext = {}): HumanError {
  const raw = toRaw(error);
  const text = clean(raw);
  for (const rule of RULES) {
    const copy = rule(text, ctx, raw);
    if (copy) {
      const { fixed: isFixed, ...shown } = copy;
      return { ...shown, raw, technical: isFixed ? withOriginal(shown, raw) : raw };
    }
  }
  // Messages already written in Spanish (backend, persistence) are shown as they are.
  if (text && isSpanish(text)) {
    return { kind: "unknown", title: text.replace(/\bcanvas\b/gi, "análisis"), raw, technical: raw };
  }
  return { kind: "unknown", title: msg("errors.fallback.title"), hint: msg("errors.fallback.hint"), raw, technical: raw };
}

/**
 * Copy for a failed «Compartir página»: what the connection, the session or the server say as they are, and a
 * sentence about the link where the generic fallback would talk about «este paso» and «la configuración».
 */
export function humanizeShareError(error: unknown): string {
  const human = humanizeError(error);
  if (human.kind === "unknown" && human.title === msg("errors.fallback.title")) return msg("shell.share.failedMessage");
  return joinSentences(human.title, human.hint);
}
