import type { DAGEdge, DAGNode } from "@/engine/types";
import type { AIGraphContextNode } from "@/lib/aiGraph";
import { isCodeChartNode } from "@/lib/nodeKinds";

export const AI_CONTEXT_CODE_MAX_CHARS = 6000;
export const AI_CONTEXT_FEEDER_COLUMNS = 40;
const WARNING_MAX_CHARS = 200;
const MESSAGE_MAX_CHARS = 300;
const NAME_MAX_CHARS = 80;

export interface DrawReportLike {
  phase: string;
  kind?: string;
  message?: string;
  line?: number;
  name?: string;
  warnings?: string[];
  /** "loading", "missing" or "error" with the phase "input"; "none" when the step has no previous step. */
  input?: string;
  /** The code the step held when this state arrived. */
  code?: string;
}

export interface CodeChartContextExtras {
  kind: "code-chart";
  drawState: string;
  code?: string;
}

/** Collapses line breaks into single spaces so the text stays on one line. */
function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, " ").trim();
}

/** The first `max` UTF-16 units of `text`, one less when the cut would split a surrogate pair. */
function cutUnits(text: string, max: number): string {
  if (text.length <= max) return text;
  const end = max > 0 && isHighSurrogate(text.charCodeAt(max - 1)) && isLowSurrogate(text.charCodeAt(max)) ? max - 1 : max;
  return text.slice(0, end);
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/**
 * Words of the messages that V8, Plot and d3 build around a value (lower case, sorted). Taken from real engine
 * messages and from the fixed text of the errors and warnings thrown by the bundled Plot and d3; words with digits
 * and single letters other than "a" are left out on purpose, so a value from a row is never mistaken for one.
 */
export const ENGINE_VOCABULARY: ReadonlySet<string> = new Set([
  "__proto__", "a", "access", "accessed", "accessing", "add", "after", "align", "allow", "allowed", "already",
  "ambiguous", "an", "anchor", "and", "any", "appear", "appears", "appendchild", "applied", "apply", "are",
  "argument", "arguments", "array", "as", "aspectratio", "assign", "assignment", "associated", "async", "at", "atob",
  "attribute", "auto", "await", "axis", "backslash", "bad", "bandwidth", "bar", "basis", "be", "because", "been",
  "before", "between", "bigint", "bin", "blocked", "bodies", "both", "bound", "bounds", "break", "buffer", "but",
  "by", "call", "callback", "called", "callee", "caller", "calls", "can", "cannot", "capture", "catch", "ceil",
  "cell", "chain", "channel", "character", "child", "ci", "circle", "circular", "class", "clip", "cloned", "closes",
  "code", "coerce", "collator", "color", "column", "comparison", "configurable", "const", "constant", "construct",
  "constructor", "contain", "contains", "contentdocument", "context", "continue", "contour", "control", "conversions",
  "convert", "converted", "convertible", "converting", "coords", "correctly", "could", "count", "create",
  "createelementns", "cross", "currency", "curve", "cycle", "cyclic", "cyclical", "data", "datacloneerror",
  "dataview", "date", "dates", "dd", "declaration", "declare", "declared", "decoded", "define", "defined",
  "defineproperty", "definition", "delete", "delimiter", "deprecated", "destructure", "destructuring", "did",
  "different", "digits", "disallowed", "disambiguate", "distinct", "diverging", "division", "do", "document", "dodge",
  "domain", "duplicate", "each", "either", "element", "elements", "empty", "enclosing", "encoded", "end", "entry",
  "error", "escape", "escaped", "eval", "exactly", "exceeded", "execute", "expected", "explicit", "exponent",
  "exponentiation", "export", "expression", "extensible", "extra", "facet", "faceted", "faceting", "failed", "false",
  "fetch", "field", "finally", "flag", "flags", "floor", "for", "form", "formal", "format", "found", "fractional",
  "frame", "from", "function", "functions", "fx", "fy", "generator", "get", "getcontext", "getter", "global",
  "granularity", "group", "hand", "handler", "has", "have", "height", "here", "hexadecimal", "how",
  "htmlcanvaselement", "htmliframeelement", "identifier", "if", "illegal", "immediately", "implicit", "import", "in",
  "include", "incompatible", "incorrect", "infinity", "information", "initial", "initialization", "initializer",
  "initializers", "innerhtml", "input", "inputs", "insertbefore", "inserted", "instanceof", "instead", "integer",
  "integers", "interpolate", "interpolator", "interval", "intl", "invalid", "invoked", "is", "isn", "it", "iterable",
  "iteration", "iterator", "json", "key", "keyword", "know", "label", "lacks", "language", "late", "left", "legend",
  "legends", "length", "let", "level", "lexical", "lexically", "line", "linear", "linewidth", "link", "literal",
  "literals", "locale", "localstorage", "log", "malformed", "map", "mark", "marker", "matchall", "maximum",
  "maximumfractiondigits", "may", "member", "meta", "method", "minus", "mismatched", "missing", "mix", "mm", "mode",
  "module", "modules", "monotonic", "more", "multiple", "must", "name", "nan", "negative", "new", "next", "nfc",
  "nfd", "nfkc", "nfkd", "no", "node", "non", "normalization", "not", "notation", "null", "number", "numberformat",
  "numbers", "numeric", "object", "objects", "octal", "of", "offset", "on", "one", "only", "opacity", "operator",
  "option", "optional", "options", "or", "order", "ordinal", "origin", "other", "otherwise", "out", "outside",
  "ownkeys", "parameter", "parameters", "parenthesis", "parse", "parsing", "part", "path", "periodic", "piecewise",
  "please", "pluralrules", "point", "position", "positive", "pow", "precedence", "precision", "private", "probably",
  "projection", "promise", "promiseresolve", "properties", "property", "prototype", "provided", "proxy", "qualified",
  "quantifier", "quantitative", "quantized", "queryselector", "radius", "radix", "range", "rangeerror", "rather",
  "read", "reading", "receiver", "rect", "reduce", "reducing", "referenceerror", "reflect", "regexp", "regular",
  "relativetimeformat", "replaceall", "represent", "require", "required", "requires", "reserved", "resolver",
  "resulting", "returned", "right", "root", "roots", "round", "running", "safe", "same", "sandboxed", "scale",
  "scales", "scheduled", "scheme", "search", "segmenter", "selector", "separators", "sequence", "sequences",
  "sequential", "serialize", "set", "setattribute", "setting", "shape", "shift", "should", "side", "sign", "single",
  "size", "some", "sort", "specified", "specify", "sqrt", "stack", "starting", "statement", "statements", "strict",
  "string", "strings", "structure", "style", "super", "supplied", "supported", "suppress", "surrounding", "swatches",
  "symbol", "symlog", "syntaxerror", "tag", "tagged", "target", "template", "test", "text", "textanchor", "than",
  "that", "the", "them", "these", "this", "threshold", "thresholds", "ticks", "time", "to", "tofixed", "token",
  "tolocalestring", "too", "top", "toprecision", "tostring", "transform", "transforms", "transition", "translate",
  "treat", "tree", "true", "try", "type", "typed", "typeerror", "types", "typically", "unable", "unary", "undefined",
  "unexpected", "unicode", "unique", "unit", "unknown", "unqualified", "unsupported", "unterminated", "uri",
  "urierror", "url", "usage", "use", "used", "using", "utc", "utcday", "valid", "value", "values", "variable", "want",
  "warning", "was", "weak", "which", "whitespace", "whose", "width", "window", "with", "without", "word", "yielded",
  "you", "yyyy", "zero", "zone",
]);

const TOKEN = /[\p{L}\p{M}\p{N}_$]+/gu;
const HAS_DIGIT = /\p{N}/u;
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
const QUOTES = new Set(["'", '"', "`"]);
const LONE_SURROGATE = /[\uD800-\uDFFF]/gu;
const MASK = "…";

/** An apostrophe between two letters or digits (O'Brien, isn't) belongs to the word and is not a quote. */
function isQuoteAt(text: string, index: number): boolean {
  const char = text[index];
  if (!QUOTES.has(char)) return false;
  if (char !== "'") return true;
  return !(WORD_CHAR.test(text[index - 1] ?? "") && WORD_CHAR.test(text[index + 1] ?? ""));
}

/** Content ranges [start, end) of the quoted segments, each closed by the next quote of the same kind. */
function quotedSegments(text: string): [number, number][] {
  const segments: [number, number][] = [];
  let index = 0;
  while (index < text.length) {
    if (!isQuoteAt(text, index)) {
      index += 1;
      continue;
    }
    let close = index + 1;
    while (close < text.length && !(text[close] === text[index] && isQuoteAt(text, close))) close += 1;
    if (close >= text.length) {
      index += 1;
      continue;
    }
    segments.push([index + 1, close]);
    index = close + 1;
  }
  return segments;
}

/**
 * Hides values of the person's rows that an engine message may quote: a token (a run of letters, marks, digits, `_`
 * or `$`) stays only when it has no digit and is a whole token of `code` or a word of the engine's own vocabulary.
 * Every other token becomes "…"; masked tokens that follow each other, with the punctuation between them, become a
 * single "…". A quoted segment ('…', "…" or `…`) with any masked token becomes "…" between its quotes.
 */
export function maskEngineMessage(message: string, code: string): string {
  if (typeof message !== "string" || !message) return "";
  const codeTokens = new Set(typeof code === "string" ? code.match(TOKEN) ?? [] : []);
  const text = message.replace(LONE_SURROGATE, "�");
  const tokens = [...text.matchAll(TOKEN)].map((match) => {
    const value = match[0];
    const start = match.index ?? 0;
    const kept = !HAS_DIGIT.test(value) && (codeTokens.has(value) || ENGINE_VOCABULARY.has(value.toLowerCase()));
    return { value, start, end: start + value.length, kept };
  });
  const maskedSegments: [number, number][] = [];
  let tokenIndex = 0;
  for (const [start, end] of quotedSegments(text)) {
    while (tokenIndex < tokens.length && tokens[tokenIndex].start < start) tokenIndex += 1;
    let masked = false;
    while (tokenIndex < tokens.length && tokens[tokenIndex].end <= end) {
      if (!tokens[tokenIndex].kept) masked = true;
      tokenIndex += 1;
    }
    if (masked) maskedSegments.push([start, end]);
  }

  let out = "";
  let last = 0;
  let lastMasked = false;
  let segmentIndex = 0;
  for (const token of tokens) {
    if (token.start < last) continue;
    while (segmentIndex < maskedSegments.length && maskedSegments[segmentIndex][1] <= token.start) segmentIndex += 1;
    const segment = maskedSegments[segmentIndex];
    if (segment && segment[0] <= token.start) {
      // The whole content of the quoted segment becomes one mark; its quotes stay.
      out += text.slice(last, segment[0]) + MASK;
      last = segment[1];
      lastMasked = false;
      segmentIndex += 1;
      continue;
    }
    const gap = text.slice(last, token.start);
    if (token.kept) {
      out += gap + token.value;
      lastMasked = false;
    } else {
      if (!lastMasked) out += gap + MASK;
      lastMasked = true;
    }
    last = token.end;
  }
  return out + text.slice(last);
}

function fixedErrorText(kind: string | undefined, name: string | undefined): string {
  switch (kind) {
    case "no-element":
      return "the code returned no element and drew nothing";
    case "timeout":
      return "no answer in 8 seconds (a loop that does not end?)";
    case "environment":
      return "the chart frame did not load";
    case "data":
      return "the rows could not be sent to the frame";
    case "retired-helper": {
      const helper = typeof name === "string" ? cutUnits(oneLine(name), NAME_MAX_CHARS) : "";
      return helper ? `uses the retired helper ${helper}` : "uses a retired helper";
    }
    default:
      return "no details";
  }
}

/** Kinds whose message is written by the chart frame, not by the engine: their fixed text is always used. */
const FRAME_KINDS = new Set(["no-element", "timeout", "environment", "data", "retired-helper"]);

/** One line telling whether a code chart drew, is waiting, or failed. Row values quoted by the engine are masked. */
export function describeDrawState(report: DrawReportLike | undefined): string {
  if (!report) return "pending";
  const code = typeof report.code === "string" ? report.code : "";
  if (report.phase === "drawn") {
    const first = report.warnings?.[0];
    const warning = typeof first === "string" ? oneLine(maskEngineMessage(first, code)) : "";
    const noPreviousStep = report.input === "none" ? " (no previous step: datos is empty)" : "";
    if (!warning) return `drawn${noPreviousStep}`;
    return `drawn with warnings: ${cutUnits(warning, WARNING_MAX_CHARS)}${noPreviousStep}`;
  }
  // The step does not draw while its previous step is not ready (fixed texts, no value of the rows).
  if (report.phase === "input") {
    if (report.input === "loading") return "pending: waiting for the rows of the previous step";
    if (report.input === "error") return "not drawn: the previous step failed";
    return "pending: the previous step has no rows yet (it may still run; if it does not, run it or check the steps above)";
  }
  if (report.phase !== "error") return "pending";
  const kind = typeof report.kind === "string" ? report.kind : undefined;
  const engine = !FRAME_KINDS.has(kind ?? "") && typeof report.message === "string" ? oneLine(maskEngineMessage(report.message, code)) : "";
  const text = engine ? cutUnits(engine, MESSAGE_MAX_CHARS) : fixedErrorText(kind, report.name);
  const line = typeof report.line === "number" ? ` (line ${report.line})` : "";
  return `error ${kind ?? "runtime"}: ${text}${line}`;
}

function savedCode(node: DAGNode | undefined): string {
  const code = (node?.config as { customCode?: unknown } | undefined)?.customCode;
  return typeof code === "string" && code.trim() ? code : "";
}

/** The step's report, unless it was made for other code than the one saved now. */
function currentReport(node: DAGNode | undefined, report: DrawReportLike | undefined): DrawReportLike | undefined {
  const saved = (node?.config as { customCode?: unknown } | undefined)?.customCode;
  if (report && typeof saved === "string" && typeof report.code === "string" && report.code !== saved) return undefined;
  return report;
}

const cutMarker = (left: number) => `\n// … cut: ${left} more characters`;

/** At most AI_CONTEXT_CODE_MAX_CHARS characters, marker included; cut at a line break when one leaves room. */
function cutCode(code: string): string {
  if (code.length <= AI_CONTEXT_CODE_MAX_CHARS) return code;
  // The marker for the largest possible count, so the result never passes the limit.
  const room = AI_CONTEXT_CODE_MAX_CHARS - cutMarker(code.length).length;
  const lineBreak = code.lastIndexOf("\n", room);
  if (lineBreak >= room / 2) {
    // The line break is reused by the marker: everything after it is left out.
    return code.slice(0, lineBreak) + cutMarker(code.length - lineBreak - 1);
  }
  const kept = cutUnits(code, room);
  return kept + cutMarker(code.length - kept.length);
}

/** Extra request context for the code charts of the page and the columns of the steps that feed them. */
export function buildCodeChartContext(input: {
  nodes: Record<string, DAGNode>;
  edges: DAGEdge[];
  contextNodes: AIGraphContextNode[];
  selectedNodeId: string | null;
  getReport: (nodeId: string) => DrawReportLike | undefined;
}): { extras: Map<string, CodeChartContextExtras>; feederColumns: Map<string, string[]> } {
  const { nodes, edges, contextNodes, selectedNodeId, getReport } = input;
  const extras = new Map<string, CodeChartContextExtras>();
  const feederColumns = new Map<string, string[]>();
  const codeIds = contextNodes.map((c) => c.nodeId).filter((id) => isCodeChartNode(nodes[id]));

  const reportOf = (id: string) => currentReport(nodes[id], getReport(id));

  for (const id of codeIds) {
    extras.set(id, { kind: "code-chart", drawState: describeDrawState(reportOf(id)) });

    const feeding = edges.filter((e) => e.toNodeId === id).sort((a, b) => a.toInputIndex - b.toInputIndex)[0];
    const result = feeding ? nodes[feeding.fromNodeId]?.result : null;
    if (feeding && result) {
      feederColumns.set(feeding.fromNodeId, result.columns.map((c) => c.name).slice(0, AI_CONTEXT_FEEDER_COLUMNS));
    }
  }

  const withCode = codeIds.filter((id) => savedCode(nodes[id]));
  const chosen =
    (selectedNodeId && withCode.includes(selectedNodeId) ? selectedNodeId : undefined) ??
    [...withCode].reverse().find((id) => reportOf(id)?.phase === "error") ??
    withCode[withCode.length - 1];
  if (chosen) extras.get(chosen)!.code = cutCode(savedCode(nodes[chosen]));

  return { extras, feederColumns };
}
