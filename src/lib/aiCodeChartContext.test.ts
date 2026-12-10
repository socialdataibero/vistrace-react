import { describe, expect, it } from "vitest";
import type { DAGEdge, DAGNode } from "@/engine/types";
import type { AIGraphContextNode } from "@/lib/aiGraph";
import {
  AI_CONTEXT_CODE_MAX_CHARS,
  AI_CONTEXT_FEEDER_COLUMNS,
  buildCodeChartContext,
  describeDrawState,
  ENGINE_VOCABULARY,
  maskEngineMessage,
  type DrawReportLike,
} from "./aiCodeChartContext";

describe("describeDrawState", () => {
  it("describes a drawn chart", () => {
    expect(describeDrawState({ phase: "drawn" })).toBe("drawn");
    expect(describeDrawState({ phase: "drawn", warnings: [] })).toBe("drawn");
  });

  it("gives the first warning, cut at 200 characters, on one line", () => {
    const code = `first ${"x".repeat(300)} a b c`;
    expect(describeDrawState({ phase: "drawn", warnings: ["first", "second"], code })).toBe("drawn with warnings: first");
    expect(describeDrawState({ phase: "drawn", warnings: ["x".repeat(300)], code })).toBe(`drawn with warnings: ${"x".repeat(200)}`);
    expect(describeDrawState({ phase: "drawn", warnings: ["a\nb\r\nc"], code })).toBe("drawn with warnings: a b c");
  });

  it("is pending without a report or while it has not drawn", () => {
    expect(describeDrawState(undefined)).toBe("pending");
    for (const phase of ["loading", "paused", "restarting"]) expect(describeDrawState({ phase })).toBe("pending");
  });

  it("gives the engine message and the line of an error", () => {
    expect(describeDrawState({ phase: "error", kind: "runtime", message: "x is not defined", line: 4, code: "return x" })).toBe(
      "error runtime: x is not defined (line 4)",
    );
    expect(describeDrawState({ phase: "error", kind: "syntax", message: "Unexpected token" })).toBe("error syntax: Unexpected token");
  });

  it("cuts the message at 300 characters and keeps it on one line", () => {
    expect(describeDrawState({ phase: "error", kind: "runtime", message: "m".repeat(500), line: 2, code: "m".repeat(500) })).toBe(
      `error runtime: ${"m".repeat(300)} (line 2)`,
    );
    expect(describeDrawState({ phase: "error", kind: "runtime", message: "uno\ndos\n\ntres", code: "uno; dos; tres" })).toBe(
      "error runtime: uno dos tres",
    );
  });

  it("uses fixed texts for kinds without an engine message", () => {
    expect(describeDrawState({ phase: "error", kind: "no-element" })).toBe("error no-element: the code returned no element and drew nothing");
    expect(describeDrawState({ phase: "error", kind: "timeout" })).toBe("error timeout: no answer in 8 seconds (a loop that does not end?)");
    expect(describeDrawState({ phase: "error", kind: "environment" })).toBe("error environment: the chart frame did not load");
    expect(describeDrawState({ phase: "error", kind: "data" })).toBe("error data: the rows could not be sent to the frame");
    expect(describeDrawState({ phase: "error", kind: "retired-helper", name: "colorX" })).toBe(
      "error retired-helper: uses the retired helper colorX",
    );
    expect(describeDrawState({ phase: "error", kind: "timeout", line: 9 })).toBe(
      "error timeout: no answer in 8 seconds (a loop that does not end?) (line 9)",
    );
  });
});

function codeNode(id: string, customCode?: string): DAGNode {
  return {
    id,
    type: "chart",
    config: { variant: "code", ...(customCode !== undefined ? { customCode } : {}) } as DAGNode["config"],
    inputIds: [],
    result: null,
    status: "idle",
    pageId: "p",
  };
}

function sourceNode(id: string, columns: number): DAGNode {
  return {
    id,
    type: "sql",
    config: { query: "SELECT 1" } as DAGNode["config"],
    inputIds: [],
    result: {
      columns: Array.from({ length: columns }, (_, i) => ({ name: `c${i}`, type: "INTEGER" })),
      rows: [],
    } as unknown as DAGNode["result"],
    status: "success",
    pageId: "p",
  };
}

function ctx(nodeId: string, type: DAGNode["type"] = "chart"): AIGraphContextNode {
  return { ref: nodeId, nodeId, type, status: "idle", summary: "", columns: [] };
}

function edge(from: string, to: string, toInputIndex = 0): DAGEdge {
  return { id: `${from}-${to}-${toInputIndex}`, fromNodeId: from, toNodeId: to, toInputIndex };
}

const none = () => undefined;

describe("describeDrawState while the step waits for its previous step", () => {
  it("one fixed line per reason, never «drawn»", () => {
    expect(describeDrawState({ phase: "input", input: "loading" })).toBe("pending: waiting for the rows of the previous step");
    expect(describeDrawState({ phase: "input", input: "missing" })).toBe(
      "pending: the previous step has no rows yet (it may still run; if it does not, run it or check the steps above)",
    );
    expect(describeDrawState({ phase: "input", input: "error" })).toBe("not drawn: the previous step failed");
  });

  it("drawn without a previous step says datos is empty", () => {
    expect(describeDrawState({ phase: "drawn", warnings: [], input: "none" })).toBe("drawn (no previous step: datos is empty)");
    expect(describeDrawState({ phase: "drawn", warnings: ["first"], input: "none", code: "first" })).toBe("drawn with warnings: first (no previous step: datos is empty)");
  });

  it("the numbers of the frame in a state change nothing: the line is exactly «drawn»", () => {
    expect(describeDrawState({ phase: "drawn", warnings: [], reduction: 0.5, invalidMeasures: 3 } as Parameters<typeof describeDrawState>[0])).toBe("drawn");
  });
});

describe("buildCodeChartContext", () => {
  it("returns empty maps when the page has no code chart", () => {
    const nodes = { s: sourceNode("s", 3), c: { ...codeNode("c"), config: { chartType: "bar" } as DAGNode["config"] } };
    const out = buildCodeChartContext({ nodes, edges: [edge("s", "c")], contextNodes: [ctx("s", "sql"), ctx("c")], selectedNodeId: null, getReport: none });
    expect(out.extras.size).toBe(0);
    expect(out.feederColumns.size).toBe(0);
  });

  it("gives kind and drawState to every code chart and nothing to other steps", () => {
    const nodes = { s: sourceNode("s", 2), a: codeNode("a", "x"), b: codeNode("b", "y") };
    const reports: Record<string, DrawReportLike> = { a: { phase: "drawn" } };
    const out = buildCodeChartContext({
      nodes,
      edges: [],
      contextNodes: [ctx("s", "sql"), ctx("a"), ctx("b")],
      selectedNodeId: null,
      getReport: (id) => reports[id],
    });
    expect([...out.extras.keys()]).toEqual(["a", "b"]);
    expect(out.extras.get("a")).toMatchObject({ kind: "code-chart", drawState: "drawn" });
    expect(out.extras.get("b")).toMatchObject({ kind: "code-chart", drawState: "pending" });
  });

  const codeOwners = (out: ReturnType<typeof buildCodeChartContext>) => [...out.extras].filter(([, e]) => e.code !== undefined).map(([id]) => id);

  it("puts the code on the selected code chart", () => {
    const nodes = { a: codeNode("a", "A"), b: codeNode("b", "B"), c: codeNode("c", "C") };
    const out = buildCodeChartContext({
      nodes, edges: [], contextNodes: [ctx("a"), ctx("b"), ctx("c")], selectedNodeId: "a",
      getReport: (id) => (id === "c" ? { phase: "error", kind: "runtime" } : undefined),
    });
    expect(codeOwners(out)).toEqual(["a"]);
    expect(out.extras.get("a")?.code).toBe("A");
  });

  it("without a selected code chart, prefers the last one in error", () => {
    const nodes = { a: codeNode("a", "A"), b: codeNode("b", "B"), c: codeNode("c", "C") };
    const reports: Record<string, DrawReportLike> = { a: { phase: "error", kind: "runtime" }, b: { phase: "error", kind: "syntax" } };
    const out = buildCodeChartContext({
      nodes, edges: [], contextNodes: [ctx("a"), ctx("b"), ctx("c")], selectedNodeId: null, getReport: (id) => reports[id],
    });
    expect(codeOwners(out)).toEqual(["b"]);
  });

  it("falls back to the last code chart, and ignores a selected step that is not a code chart", () => {
    const nodes = { s: sourceNode("s", 1), a: codeNode("a", "A"), b: codeNode("b", "B") };
    const out = buildCodeChartContext({
      nodes, edges: [], contextNodes: [ctx("s", "sql"), ctx("a"), ctx("b")], selectedNodeId: "s", getReport: none,
    });
    expect(codeOwners(out)).toEqual(["b"]);
  });

  it("skips charts without saved code", () => {
    const nodes = { a: codeNode("a", "A"), b: codeNode("b"), c: codeNode("c", "  \n ") };
    const out = buildCodeChartContext({
      nodes, edges: [], contextNodes: [ctx("a"), ctx("b"), ctx("c")], selectedNodeId: "b",
      getReport: (id) => (id === "c" ? { phase: "error", kind: "runtime" } : undefined),
    });
    expect(codeOwners(out)).toEqual(["a"]);
    expect(out.extras.has("b")).toBe(true);
  });

  it("puts no code anywhere when no code chart has code", () => {
    const out = buildCodeChartContext({ nodes: { a: codeNode("a") }, edges: [], contextNodes: [ctx("a")], selectedNodeId: null, getReport: none });
    expect(codeOwners(out)).toEqual([]);
  });

  it("cuts long code and states how many characters were left out", () => {
    const code = "a".repeat(AI_CONTEXT_CODE_MAX_CHARS + 123);
    const out = buildCodeChartContext({ nodes: { a: codeNode("a", code) }, edges: [], contextNodes: [ctx("a")], selectedNodeId: null, getReport: none });
    // The marker fits inside the limit: 5,969 characters kept + 30 of marker, 154 left out.
    expect(out.extras.get("a")?.code).toBe(`${"a".repeat(5969)}\n// … cut: 154 more characters`);
  });

  it("keeps code of exactly the limit whole", () => {
    const code = "a".repeat(AI_CONTEXT_CODE_MAX_CHARS);
    const out = buildCodeChartContext({ nodes: { a: codeNode("a", code) }, edges: [], contextNodes: [ctx("a")], selectedNodeId: null, getReport: none });
    expect(out.extras.get("a")?.code).toBe(code);
  });

  it("lists up to 40 columns of the feeding step, taking the lowest input index", () => {
    const nodes = { s1: sourceNode("s1", 55), s2: sourceNode("s2", 3), a: codeNode("a", "A") };
    const out = buildCodeChartContext({
      nodes,
      edges: [edge("s2", "a", 1), edge("s1", "a", 0)],
      contextNodes: [ctx("s1", "sql"), ctx("s2", "sql"), ctx("a")],
      selectedNodeId: null,
      getReport: none,
    });
    expect([...out.feederColumns.keys()]).toEqual(["s1"]);
    const names = out.feederColumns.get("s1") ?? [];
    expect(names).toHaveLength(AI_CONTEXT_FEEDER_COLUMNS);
    expect(names[0]).toBe("c0");
    expect(names[39]).toBe("c39");
  });

  it("leaves out feeding steps without a result", () => {
    const nodes = { s: { ...sourceNode("s", 3), result: null }, a: codeNode("a", "A") };
    const out = buildCodeChartContext({ nodes, edges: [edge("s", "a")], contextNodes: [ctx("s", "sql"), ctx("a")], selectedNodeId: null, getReport: none });
    expect(out.feederColumns.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------
// Values of the person's rows quoted by an engine message never reach the provider.

const tokensOf = (text: string) => text.match(/[\p{L}\p{M}\p{N}_$]+/gu) ?? [];

describe("maskEngineMessage", () => {
  it("keeps the engine's words and the code's names and masks the rest", () => {
    expect(maskEngineMessage("Cannot read properties of undefined (reading 'María López')", "return d.estado")).toBe(
      "Cannot read properties of undefined (reading '…')",
    );
    expect(maskEngineMessage("datos.fliter is not a function", "return datos.fliter((d) => d)")).toBe("datos.fliter is not a function");
    expect(maskEngineMessage("x is not defined", "return x")).toBe("x is not defined");
    expect(maskEngineMessage("missing: Jalisco", "d3.stratify()")).toBe("missing: …");
    expect(maskEngineMessage("Cannot convert 12,500.75 to a BigInt", "BigInt(d.total)")).toBe("Cannot convert … to a BigInt");
    const polygon = maskEngineMessage(`Unexpected token 'P', "POLYGON (("... is not valid JSON`, "JSON.parse(d.geometry)");
    expect(polygon).toBe(`Unexpected token '…', "…"... is not valid JSON`);
  });

  it("always masks a token that contains a digit, also when the code has it", () => {
    const code =
      'Plot.plot({ marginLeft: 46, subtitle: "2024 · pesos", x: { label: "d3" } }); d3.stratify(); d3.sum(datos, (d) => d.total2)';
    expect(maskEngineMessage("Cannot convert 2024-03-15 to a BigInt", code)).toBe("Cannot convert … to a BigInt");
    expect(maskEngineMessage("Invalid count value: -46", code)).toBe("Invalid count value: -…");
    expect(maskEngineMessage("Invalid count value: 3.5e10", code)).toBe("Invalid count value: …");
    expect(maskEngineMessage("Cannot convert $12,500.75 to a BigInt", code)).toBe("Cannot convert … to a BigInt");
    expect(maskEngineMessage("Cannot convert 15/03/2024 to a BigInt", code)).toBe("Cannot convert … to a BigInt");
    expect(maskEngineMessage("Value 2024-03-15T10:30:00Z out of range", code)).toBe("Value … out of range");
    expect(maskEngineMessage("d3.stratify is not a function", code)).toBe("….stratify is not a function");
    expect(maskEngineMessage("total2 is not defined", code)).toBe("… is not defined");
    expect(maskEngineMessage("Invalid count value: -Infinity", code)).toBe("Invalid count value: -Infinity");
  });

  it("masks the whole quoted segment when any of its tokens is masked", () => {
    const code = "const correo = d.correo; return d.estado.nombre";
    expect(maskEngineMessage("Cannot set properties of undefined (setting 'maria.lopez@correo.mx')", code)).toBe(
      "Cannot set properties of undefined (setting '…')",
    );
    expect(maskEngineMessage("Cannot read properties of undefined (reading 'correo')", code)).toBe(
      "Cannot read properties of undefined (reading 'correo')",
    );
    expect(maskEngineMessage(`Unexpected token 'M', "María de los Ángeles" is not valid JSON`, code)).toBe(
      `Unexpected token '…', "…" is not valid JSON`,
    );
    expect(maskEngineMessage("Invalid currency code : `Pesos MX`", code)).toBe("Invalid currency code : `…`");
    expect(maskEngineMessage("Cannot read properties of null (reading 'estado nombre')", code)).toBe(
      "Cannot read properties of null (reading 'estado nombre')",
    );
    expect(maskEngineMessage("Cannot read properties of null (reading 'estado Jalisco')", code)).toBe(
      "Cannot read properties of null (reading '…')",
    );
    expect(maskEngineMessage("Cannot read properties of null (reading 'correo 2')", code)).toBe(
      "Cannot read properties of null (reading '…')",
    );
    expect(maskEngineMessage("Cannot access 'estado' before initialization", code)).toBe(
      "Cannot access 'estado' before initialization",
    );
  });

  it("keeps the code's names next to a masked quoted name", () => {
    const code = "const fila = datos[0]; return fila.nombre";
    expect(maskEngineMessage("fila.nombre is not a function: 'Ana Ruiz'", code)).toBe("fila.nombre is not a function: '…'");
    expect(maskEngineMessage(`Cannot use 'in' operator to search for 'nombre' in "Ana Ruiz"`, code)).toBe(
      `Cannot use 'in' operator to search for 'nombre' in "…"`,
    );
  });

  it("masks nested quotes as one segment and reads an apostrophe inside a word as part of it", () => {
    const code = "return d.nombre";
    expect(maskEngineMessage(`Cannot read properties of undefined (reading '"Ana" y "nombre"')`, code)).toBe(
      "Cannot read properties of undefined (reading '…')",
    );
    expect(maskEngineMessage(`Unexpected token 'i', ..." 19.43 ], "nombre"... is not valid JSON`, code)).toBe(
      `Unexpected token '…', ..."…"nombre"... is not valid JSON`,
    );
    expect(maskEngineMessage("Cannot read properties of null (reading 'O'Brien')", code)).toBe(
      "Cannot read properties of null (reading '…')",
    );
  });

  it("masks the tokens one by one after a quote that never closes", () => {
    const code = "return d.nombre";
    expect(maskEngineMessage("Unterminated string 'María López nombre", code)).toBe("Unterminated string '… nombre");
    expect(maskEngineMessage(`missing: "Jalisco`, code)).toBe(`missing: "…`);
    expect(maskEngineMessage("missing: nombre' Jalisco", code)).toBe("missing: nombre' …");
  });

  it("matches the code's names as whole tokens and with their letter case", () => {
    expect(maskEngineMessage("Jalisco is not defined", "const JaliscoX = 1")).toBe("… is not defined");
    expect(maskEngineMessage("jalisco is not defined", "const Jalisco = 1")).toBe("… is not defined");
    expect(maskEngineMessage("Jalisco is not defined", "const Jalisco = 1")).toBe("Jalisco is not defined");
    expect(maskEngineMessage("Cannot READ properties", "")).toBe("Cannot READ properties");
  });

  it("collapses consecutive masked tokens and the punctuation between them into one mark", () => {
    expect(maskEngineMessage("missing: Ana, Beto y Carla", "")).toBe("missing: …");
    expect(maskEngineMessage("missing: Ana and Beto", "")).toBe("missing: … and …");
  });

  it("treats accented letters and combining marks as part of a token", () => {
    expect(maskEngineMessage("missing: Mari\u0301a", "")).toBe("missing: …");
    expect(maskEngineMessage("missing: Ñuñoa", "")).toBe("missing: …");
  });

  const code = 'const fila = datos[0];\nreturn Plot.plot({ marks: [Plot.barY(datos, { x: "estado", y: "total" })] });';
  const values = ["María López", "12,500.75", "2024-03-15", "maria.lopez@ejemplo.mx", "GODE561231HDFRRN09"];
  // Real V8, Plot and d3 message templates; V is the value that came from a row.
  const templates: ((v: string) => string)[] = [
    (v) => `Cannot read properties of undefined (reading '${v}')`,
    (v) => `Cannot read properties of null (reading '${v}')`,
    (v) => `Cannot set properties of undefined (setting '${v}')`,
    (v) => `fila.${v} is not a function`,
    (v) => `Cannot convert ${v} to a BigInt`,
    (v) => `Invalid count value: ${v}`,
    (v) => `Cannot use 'in' operator to search for 'total' in ${v}`,
    (v) => `Cannot destructure property '${v}' of 'null' as it is null.`,
    (v) => `Unexpected token '${v[0]}', "${v}"... is not valid JSON`,
    (v) => `"${v}" is not valid JSON`,
    (v) => `missing: ${v}`,
    (v) => `Invalid time zone specified: ${v}`,
    (v) => `Invalid currency code : ${v}`,
    (v) => `Value ${v} out of range for Intl.NumberFormat options property notation`,
    (v) => `Invalid language tag: ${v}`,
    (v) => `${v} is not defined`,
    (v) => `Invalid flags supplied to RegExp constructor '${v}'`,
    (v) => `Unexpected identifier '${v}'`,
    (v) => `Identifier '${v}' has already been declared`,
    (v) => `Cannot access '${v}' before initialization`,
    (v) => `node not found: ${v}`,
    (v) => `ambiguous: ${v}`,
    (v) => `duplicate name: ${v}`,
    (v) => `invalid format: ${v}`,
    (v) => `unknown scale type: ${v}`,
    (v) => `Iterable yielded ${v} which is not a string`,
    (v) => `Iterator value ${v} is not an entry object`,
    (v) => `Cannot assign to read only property '${v}' of object '#<Object>'`,
    (v) => `Cannot add property ${v}, object is not extensible`,
    (v) => `Invalid unit argument for Intl.RelativeTimeFormat.prototype.format() '${v}'`,
    (v) => `Method Map.prototype.get called on incompatible receiver ${v}`,
    (v) => `Unexpected token 'i', ..." 19.43 ], ${v}"... is not valid JSON`,
  ];

  it("lets no letter or digit of a row value through, and keeps the engine's words and the code's names", () => {
    const codeTokens = new Set(tokensOf(code));
    let checked = 0;
    for (const template of templates) {
      for (const value of values) {
        const message = template(value);
        const masked = maskEngineMessage(message, code);
        const valueTokens = new Set(tokensOf(value).map((w) => w.toLowerCase()));
        for (const token of tokensOf(masked)) {
          expect(valueTokens.has(token.toLowerCase()), `${message} -> ${masked}`).toBe(false);
          expect(ENGINE_VOCABULARY.has(token.toLowerCase()) || codeTokens.has(token), `${token} in ${masked}`).toBe(true);
        }
        // Every word of the message that is not part of the value survives.
        const kept = tokensOf(message.split(value).join(" ")).filter((w) => !valueTokens.has(w.toLowerCase()));
        const survivors = tokensOf(masked);
        for (const word of kept.filter((w) => ENGINE_VOCABULARY.has(w.toLowerCase()) || codeTokens.has(w))) {
          expect(survivors, `${word} in ${masked}`).toContain(word);
        }
        checked++;
      }
    }
    expect(checked).toBe(templates.length * values.length);
    expect(templates.length).toBeGreaterThanOrEqual(30);
  });

  it("puts one mark where the value was in an ordinary message", () => {
    for (const value of values) {
      expect(maskEngineMessage(`Cannot read properties of undefined (reading '${value}')`, code)).toBe(
        "Cannot read properties of undefined (reading '…')",
      );
      expect(maskEngineMessage(`fila.${value} is not a function`, code)).toBe("fila.… is not a function");
      expect(maskEngineMessage(`Invalid count value: ${value}`, code)).toBe("Invalid count value: …");
    }
  });

  it("keeps a sorted, lower-case vocabulary built from the engine's messages", () => {
    const words = [...ENGINE_VOCABULARY];
    expect(words).toEqual([...words].sort());
    expect(words.every((w) => w === w.toLowerCase() && /^[\p{L}_$]+$/u.test(w))).toBe(true);
    expect(words.length).toBeGreaterThanOrEqual(200);
    for (const w of ["cannot", "read", "properties", "of", "undefined", "reading", "is", "not", "a", "function", "defined", "null",
      "unexpected", "token", "valid", "json", "invalid", "missing", "convert", "bigint"]) {
      expect(ENGINE_VOCABULARY.has(w), w).toBe(true);
    }
  });

  it("is cheap and safe on any input", () => {
    expect(maskEngineMessage("", "")).toBe("");
    expect(maskEngineMessage("!!! ... ((( ]]] '\"' ---", "")).toBe("!!! ... ((( ]]] '\"' ---");
    const lone = maskEngineMessage("\uD800 missing: \uDC00Ana\uD83D", "");
    expect(() => encodeURIComponent(lone)).not.toThrow();
    expect(lone).not.toMatch(/Ana/);
    expect(maskEngineMessage("😀 missing: 😀", "")).toBe("😀 missing: 😀");
    expect(maskEngineMessage(undefined as unknown as string, undefined as unknown as string)).toBe("");

    const long = Array.from({ length: 2000 }, (_, i) => `v${i} `).join("").slice(0, 10_000);
    const bigCode = "const a = 1;\n".repeat(2000);
    const start = performance.now();
    const masked = maskEngineMessage(long, bigCode);
    expect(performance.now() - start).toBeLessThan(50);
    expect(masked).toBe("…");
    const punctuation = ";".repeat(10_000);
    expect(maskEngineMessage(punctuation, "")).toBe(punctuation);
  });
});

describe("describeDrawState masks and keeps fixed texts", () => {
  it("masks row values in an error message and in the first warning, using the report's code", () => {
    expect(
      describeDrawState({ phase: "error", kind: "runtime", message: "Cannot read properties of undefined (reading 'María López')", line: 3, code: "return d.x" }),
    ).toBe("error runtime: Cannot read properties of undefined (reading '…') (line 3)");
    expect(describeDrawState({ phase: "drawn", warnings: ["Warning: the foo-axis ticks appear to not align with the scale domain"], code: "" })).toBe(
      "drawn with warnings: Warning: the …-axis ticks appear to not align with the scale domain",
    );
    // Without the report's code nothing but the engine's words survives.
    expect(describeDrawState({ phase: "error", kind: "runtime", message: "x is not defined" })).toBe("error runtime: … is not defined");
  });

  it("always uses the fixed text for kinds whose message comes from the frame", () => {
    const fixed: Record<string, string> = {
      "no-element": "the code returned no element and drew nothing",
      timeout: "no answer in 8 seconds (a loop that does not end?)",
      environment: "the chart frame did not load",
      data: "the rows could not be sent to the frame",
    };
    for (const [kind, text] of Object.entries(fixed)) {
      expect(describeDrawState({ phase: "error", kind, message: "No answer after 8000 ms María", code: "" })).toBe(`error ${kind}: ${text}`);
    }
    expect(describeDrawState({ phase: "error", kind: "retired-helper", name: "colorX", message: "retired helper: colorX", code: "" })).toBe(
      "error retired-helper: uses the retired helper colorX",
    );
  });

  it("covers the edge cases", () => {
    expect(describeDrawState({ phase: "drawn", warnings: ["   ", "second"] })).toBe("drawn");
    expect(describeDrawState({ phase: "drawn", warnings: [42 as unknown as string] })).toBe("drawn");
    expect(describeDrawState({ phase: "error", kind: "retired-helper" })).toBe("error retired-helper: uses a retired helper");
    expect(describeDrawState({ phase: "error", kind: "runtime", message: "   " })).toBe("error runtime: no details");
    expect(describeDrawState({ phase: "error" })).toBe("error runtime: no details");
    expect(describeDrawState({ phase: "error", kind: "syntax", message: 7 as unknown as string })).toBe("error syntax: no details");
    expect(describeDrawState({ phase: "error", kind: "runtime", message: "Unexpected token", line: 0 })).toBe("error runtime: Unexpected token (line 0)");
    expect(describeDrawState({ phase: "something-else" })).toBe("pending");
  });

  it("never splits a surrogate pair at the 200 and 300 cuts", () => {
    const warning = describeDrawState({ phase: "drawn", warnings: ["w".repeat(199) + "😀"], code: "w".repeat(199) });
    expect(warning).toBe(`drawn with warnings: ${"w".repeat(199)}`);
    const error = describeDrawState({ phase: "error", kind: "runtime", message: "m".repeat(299) + "😀😀", code: "m".repeat(299) });
    expect(error).toBe(`error runtime: ${"m".repeat(299)}`);
  });
});

describe("buildCodeChartContext with reports and long code", () => {
  it("is pending when the report was made for other code than the saved one", () => {
    const nodes = { a: codeNode("a", "NEW CODE") };
    const report: DrawReportLike = { phase: "error", kind: "runtime", message: "x is not defined", line: 40, code: "OLD CODE" };
    const out = buildCodeChartContext({ nodes, edges: [], contextNodes: [ctx("a")], selectedNodeId: null, getReport: () => report });
    expect(out.extras.get("a")?.drawState).toBe("pending");
    const same = buildCodeChartContext({
      nodes, edges: [], contextNodes: [ctx("a")], selectedNodeId: null, getReport: () => ({ ...report, code: "NEW CODE" }),
    });
    expect(same.extras.get("a")?.drawState).toBe("error runtime: … is not defined (line 40)");
  });

  it("does not prefer a chart whose error report is for other code", () => {
    const nodes = { a: codeNode("a", "A"), b: codeNode("b", "B") };
    const reports: Record<string, DrawReportLike> = { a: { phase: "error", kind: "runtime", code: "A" }, b: { phase: "drawn", code: "B" } };
    const out = buildCodeChartContext({ nodes, edges: [], contextNodes: [ctx("a"), ctx("b")], selectedNodeId: null, getReport: (id) => reports[id] });
    expect(out.extras.get("a")?.code).toBe("A");
    const stale = buildCodeChartContext({
      nodes, edges: [], contextNodes: [ctx("a"), ctx("b")], selectedNodeId: null,
      getReport: (id) => (id === "a" ? { phase: "error", kind: "runtime", code: "OLD" } : reports[id]),
    });
    expect(stale.extras.get("b")?.code).toBe("B");
  });

  const sent = (code: string) =>
    buildCodeChartContext({ nodes: { a: codeNode("a", code) }, edges: [], contextNodes: [ctx("a")], selectedNodeId: null, getReport: none }).extras.get("a")
      ?.code ?? "";

  it("sends at most 6,000 characters including the marker", () => {
    expect(AI_CONTEXT_CODE_MAX_CHARS).toBe(6000);
    expect(sent("a".repeat(6000))).toHaveLength(6000);
    const one = sent("a".repeat(6001));
    expect(one).toBe(`${"a".repeat(5969)}\n// … cut: 32 more characters`);
    expect(one).toHaveLength(5998);
    for (const n of [6001, 6030, 9000, 50_000, 1_000_000]) expect(sent("y".repeat(n)).length).toBeLessThanOrEqual(6000);
  });

  it("cuts at the last line break that leaves room for the marker", () => {
    // 70 lines of 99 characters and a line break: 7,000 characters.
    const code = `${"z".repeat(99)}\n`.repeat(70);
    const out = sent(code);
    expect(out).toBe(`${code.slice(0, 5899)}\n// … cut: 1100 more characters`);
    expect(out).toHaveLength(5930);
    expect(code.slice(0, 5899).length + 1 + 1100).toBe(7000);
  });

  it("never splits a surrogate pair when a line is longer than the room", () => {
    const out = sent("a".repeat(5968) + "😀".repeat(100));
    expect(out).toBe(`${"a".repeat(5968)}\n// … cut: 200 more characters`);
    expect(() => encodeURIComponent(out)).not.toThrow();
  });
});
