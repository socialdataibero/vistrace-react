import * as Plot from "@observablehq/plot";
import * as d3 from "d3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { chartTheme } from "../../chartTheme";
import { HELPER_DEPS, HELPER_NAMES, helperClosure, type HelperName } from "./catalog";
import { INTRINSICS } from "./intrinsics";
import { helperSource } from "./sources";

// ── Deterministic random numbers ─────────────────────────────────────────────

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const pick = <T,>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const CASES = 500;

// ── Value pools ──────────────────────────────────────────────────────────────

const LONG_40 = "Á".repeat(20) + "日本語".repeat(6) + "xy";
const LABELS = ["a", "b", "c", "norte", "sur", "Ñandú", "日本", "una etiqueta algo larga", LONG_40, "x", "", "0", "10", "2024", "ünï-çødé"];
const NASTY: unknown[] = [
  null, undefined, NaN, Infinity, -Infinity, -0, 0, "", "0", "1e3", "abc", " 12 ", true, false,
  new Date("2024-01-31T10:30:00Z"), new Date("nope"), new Date(0), 5, 1500, 999.5, -2500, 1e9, 0.0004, "ñandú",
];

function number(r: Rng): number {
  const kind = int(r, 0, 9);
  if (kind === 0) return int(r, -50, 50);
  if (kind === 1) return int(r, 0, 999);
  if (kind === 2) return int(r, 1000, 999999);
  if (kind === 3) return r() * 1e9;
  if (kind === 4) return r();
  if (kind === 5) return -r() * 5000;
  if (kind === 6) return pick(r, [0, -0, 1, 1000, 999.99, 1e15, 0.5, 1e-9]);
  if (kind === 7) return Math.round(r() * 100) / 10;
  if (kind === 8) return int(r, 1, 20) * 1000;
  return r() * 3;
}

function numberish(r: Rng): unknown {
  const kind = int(r, 0, 12);
  if (kind === 0) return null;
  if (kind === 1) return undefined;
  if (kind === 2) return String(number(r));
  if (kind === 3) return pick(r, [NaN, Infinity, -Infinity, "", "abc", "1e3"]);
  return number(r);
}

function anyValue(r: Rng): unknown {
  return r() < 0.5 ? pick(r, NASTY) : r() < 0.5 ? pick(r, LABELS) : numberish(r);
}

function array<T>(r: Rng, make: (r: Rng) => T, max = 30): T[] {
  return Array.from({ length: int(r, 0, max) }, () => make(r));
}

function labelValue(r: Rng): unknown {
  return r() < 0.05 ? pick(r, [null, undefined, 5, 12.5]) : pick(r, LABELS);
}

function stringsOnly(r: Rng): unknown[] {
  return array(r, (rr) => (rr() < 0.08 ? null : pick(rr, LABELS)), int(r, 0, 1) ? 80 : 12);
}

/** Many labels of random length: the thinning of ticks depends on the longest one. */
function randomLengthLabels(r: Rng): unknown[] {
  const longest = int(r, 1, 40);
  return Array.from({ length: int(r, 1, 90) }, (_, i) => `${i}`.padEnd(int(r, 1, longest), "ñ"));
}

const ISO_TEXTS = [
  "2024-01-31", "2024-01-31 10:30", "2024-01-31T10:30:00", "2024-01-31T10:30:00.123456789Z", "2024-01-31 10:30:00.5",
  "2024-01-31T10:30:00+05:30", "2024-01-31T10:30:00-0800", "2024-01-31T10:30:00+01", "2024-02-30", "2023-02-29", "2024-02-29",
  "2024-13-01", "2024-00-10", "2024-01-32", "2024-01-00", "2024-01-31T24:00", "2024-01-31T10:60", "2024-01-31T10:30:60",
  "  2024-01-31  ", "20240131", "2024-1-31", "hoy", "", "1e3", "2020-01-01T00:00:00.000Z", "0000-01-01", "0099-12-31",
  "9999-12-31", "2024-01-31Z", "2024-01-31T10:30Z", "2024-01-31 10:30:00 +0100",
];

function row(r: Rng): Record<string, unknown> {
  return { a: pick(r, [...LABELS, null, undefined, 5]), b: numberish(r), c: pick(r, ["g1", "g2", "g3", null, undefined, 7]), d: pick(r, ["L1", "L2", null, undefined, "", 3]) };
}

function rows(r: Rng, max = 25): Record<string, unknown>[] {
  return array(r, row, max);
}

const REDUCERS = ["sum", "mean", "median", "min", "max"] as const;

// ── Running both twins ───────────────────────────────────────────────────────

type Outcome = { ok: true; value: unknown } | { ok: false; message: string };
type Loose = (...args: unknown[]) => unknown;

function attempt(fn: Loose, args: unknown[]): Outcome {
  try {
    return { ok: true, value: fn(...args) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/** Each helper's JavaScript twin is built alone, from its own dependency closure: a missing dependency fails here. */
function buildJs(name: HelperName): Loose {
  const source = helperClosure([name]).map(helperSource).join("\n");
  return new Function("d3", "document", `${source}\nreturn ${name};`)(d3, document) as Loose;
}

const JS = Object.fromEntries(HELPER_NAMES.map((name) => [name, buildJs(name)])) as Record<HelperName, Loose>;
const TS = INTRINSICS as unknown as Record<HelperName, Loose>;

const NUMBER_SAMPLES: unknown[] = [0, 1, -1, 0.5, 12, 99.9, 100, 999, 1000, 1234.5, 15e6, -2500, 1e-7, 0.123, 3.14159, 42, 1e12, -0, NaN, 7];
const DATE_SAMPLES: unknown[] = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2015 + i, (i * 5) % 12, 1 + i * 2, i * 2, i * 7)));
const FORMAT_SAMPLES = [...NUMBER_SAMPLES.slice(0, 12), ...DATE_SAMPLES.slice(0, 8)];

function isFunction(value: unknown): value is Loose {
  return typeof value === "function";
}

/** Runs both twins on `args`; function results are compared on `samples`, each sample being an argument list. */
function expectSame(name: HelperName, args: unknown[], samples: unknown[][] = []): void {
  const js = attempt(JS[name], args);
  const ts = attempt(TS[name], args);
  const where = `${name}(${args.map((a) => (typeof a === "function" ? "fn" : safe(a))).join(", ")})`;
  expect(ts.ok, where).toBe(js.ok);
  if (!js.ok || !ts.ok) {
    expect(ts.ok ? "" : ts.message, where).toBe(js.ok ? "" : js.message);
    return;
  }
  if (isFunction(js.value) || isFunction(ts.value)) {
    expect(isFunction(ts.value) && isFunction(js.value), where).toBe(true);
    for (const sample of samples) {
      const a = attempt(js.value as Loose, sample);
      const b = attempt(ts.value as Loose, sample);
      expect(b, `${where} on ${safe(sample)}`).toStrictEqual(a);
    }
    return;
  }
  expect(ts.value, where).toStrictEqual(js.value);
}

function safe(value: unknown): string {
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v instanceof Date ? `Date(${v.getTime()})` : v === undefined ? "undefined" : v)) ?? String(value);
  } catch {
    return String(value);
  }
}

function loop(name: HelperName, seed: number, make: (r: Rng) => unknown[], samples: unknown[][] = []): void {
  const r = mulberry32(seed);
  for (let i = 0; i < CASES; i++) expectSame(name, make(r), samples);
}

function edges(name: HelperName, cases: unknown[][], samples: unknown[][] = []): void {
  for (const args of cases) expectSame(name, args, samples);
}

const asSamples = (list: unknown[]): unknown[][] => list.map((v) => [v]);

// ── The helper tests ─────────────────────────────────────────────────────────

describe("helper parity: the JavaScript twin equals the TypeScript twin", () => {
  beforeEach(() => {
    // jsdom has no canvas: a deterministic stub, so the measured branch of margenParaNombres runs.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
      font: "",
      measureText: (text: string) => ({ width: text.length * 6.3 }),
    })) as never);
  });

  it("columna", () => {
    loop("columna", 1, (r) => [rows(r), pick(r, ["a", "b", "c", "z"])]);
    edges("columna", [[[], "a"], [[{ a: null }], "a"]]);
  });

  it("unicos", () => {
    loop("unicos", 2, (r) => [array(r, anyValue)]);
    edges("unicos", [[[]], [[null]], [["", "0"]], [[NaN, NaN, 0, -0]], [[Infinity, -Infinity]]]);
  });

  it("fechasComoTexto", () => {
    const withDates = (r: Rng) =>
      array(r, (rr) => ({
        a: pick(rr, [new Date(Date.UTC(2024, int(rr, 0, 11), int(rr, 1, 28))), new Date("nope"), "texto", null, 5, undefined]),
        b: pick(rr, [new Date(0), new Date(Date.UTC(2020, 5, 5, 5, 5, 5, 5)), "2024-01-01", 3]),
        c: "fijo",
      }));
    loop("fechasComoTexto", 3, (r) => [withDates(r), pick(r, [["a"], ["b"], ["a", "b"], ["z"], [], ["c", "a"]])]);
    edges("fechasComoTexto", [[[], []], [[], ["a"]], [[{ a: new Date("x") }], ["a"]]]);
  });

  it("conFechas", () => {
    const isoRows = (r: Rng) => {
      const mode = int(r, 0, 4);
      const source = mode === 0 ? ISO_TEXTS.slice(0, 8) : mode === 1 ? ISO_TEXTS : mode === 2 ? [null, undefined] : ["2024-03-01", "2024-03-02 11:00", null];
      return array(r, (rr) => ({ a: pick(rr, source), b: pick(rr, [1, "x", null]) }), 15);
    };
    loop("conFechas", 4, (r) => [isoRows(r), pick(r, ["a", "b", "z"])]);
    edges("conFechas", [[[], "a"], [[{ a: null }], "a"], [[{ a: "2024-01-01" }, { a: 5 }], "a"], [[{ a: new Date(0) }], "a"]]);
  });

  it("leerFechaIso", () => {
    loop("leerFechaIso", 5, (r) => [r() < 0.8 ? pick(r, ISO_TEXTS) : anyValue(r)]);
    edges("leerFechaIso", ISO_TEXTS.map((text) => [text]));
    edges("leerFechaIso", NASTY.map((value) => [value]));
  });

  it("giroAutomatico", () => {
    loop("giroAutomatico", 6, (r) => [r() < 0.5 ? stringsOnly(r) : array(r, anyValue)]);
    edges("giroAutomatico", [[[]], [[null]], [["", "0"]], [Array.from({ length: 8 }, (_, i) => i)], [Array.from({ length: 9 }, (_, i) => i)], [[NaN, NaN, NaN]]]);
  });

  it("margenParaCifras", () => {
    loop("margenParaCifras", 7, (r) => [array(r, numberish)]);
    edges("margenParaCifras", [[[]], [[null]], [["", "0"]], [[NaN]], [[Infinity, -Infinity]], [[-0]], [["1e3"]], [[999.5]], [[1000]], [[-15e6]], [[0.4]]]);
    edges("margenParaCifras", [[NASTY]]);
  });

  it("margenParaCifraCompacta", () => {
    loop("margenParaCifraCompacta", 8, (r) => [pick(r, [number(r), number(r), NaN, Infinity, -Infinity, 0, -0, 999, 1000, 1e3 * 1.05, 1e15])]);
    edges("margenParaCifraCompacta", [[NaN], [Infinity], [-Infinity], [-0], [0], [1000], [999999], [1e6], [15e6]]);
  });

  it("margenParaNombres (measured text)", () => {
    loop("margenParaNombres", 9, (r) => [array(r, labelValue)]);
    edges("margenParaNombres", [[[]], [[null]], [["", "0"]], [["a"]], [[LONG_40]], [["x".repeat(300)]], [[1, 2, 3]]]);
  });

  it("margenParaNombres (no canvas: the estimate by length)", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => null) as never);
    loop("margenParaNombres", 10, (r) => [array(r, labelValue)]);
    edges("margenParaNombres", [[[]], [[null]], [["", "0"]], [["a"]], [[LONG_40]]]);
  });

  it("margenParaEtiquetas", () => {
    loop("margenParaEtiquetas", 11, (r) => [array(r, labelValue), pick(r, [0, -45, -90, -0, 30, 90, -int(r, 1, 89)])]);
    loop("margenParaEtiquetas", 111, (r) => [randomLengthLabels(r), -int(r, 1, 90)]);
    edges("margenParaEtiquetas", [[[], -45], [[null], -45], [["", "0"], -90], [["a"], -45], [[LONG_40], -45], [[LONG_40], 0], [[LONG_40], -90], [[NaN, Infinity], -45]]);
  });

  it("etiquetasQueCaben", () => {
    const widths = [340, 400, 900, 0, 1, 50, 1000, NaN];
    loop("etiquetasQueCaben", 12, (r) => {
      const valores = r() < 0.5 ? randomLengthLabels(r) : r() < 0.85 ? stringsOnly(r) : array(r, anyValue);
      const orden = r() < 0.4 ? array(r, labelValue, 40) : undefined;
      return [valores, pick(r, widths), pick(r, [0, -45, -90]), orden];
    });
    edges("etiquetasQueCaben", [
      [[], 400, 0, undefined],
      [[null], 400, 0, undefined],
      [["", "0"], 340, 0, undefined],
      [Array.from({ length: 60 }, (_, i) => `categoría ${i}`), 340, 0, undefined],
      [Array.from({ length: 60 }, (_, i) => `categoría ${i}`), 900, -45, undefined],
      [Array.from({ length: 60 }, (_, i) => `c${i}`), 340, -90, Array.from({ length: 60 }, (_, i) => `c${59 - i}`)],
      [["a", "b"], 340, 0, []],
      [[LONG_40, "x"], 340, 0, undefined],
    ]);
  });

  it("formatoDeEje", () => {
    const names = ["fecha", "ventas", "tasa", "porcentaje", "precio", "año"];
    const dates = (r: Rng) => array(r, (rr) => (rr() < 0.1 ? new Date("nope") : new Date(Date.UTC(int(rr, 2000, 2030), int(rr, 0, 11), int(rr, 1, 28), int(rr, 0, 1) * int(rr, 0, 23)))), 20);
    const span = (r: Rng) => {
      const start = Date.UTC(2020, 0, 1);
      const days = pick(r, [0, 0.5, 1, 3, 30, 59, 61, 400, 2000, 2200, 4000]);
      return [new Date(start), new Date(start + days * 86400000)];
    };
    loop("formatoDeEje", 13, (r) => [pick(r, names), pick(r, [dates(r), span(r), array(r, numberish), [...span(r), 5, null]])], asSamples(FORMAT_SAMPLES));
    edges("formatoDeEje", [["f", []], ["f", [null]], ["f", [new Date("x")]], ["f", [new Date(0)]], ["tasa", [0.2, 0.5]], ["v", [1500]]], asSamples(FORMAT_SAMPLES));
  });

  it("formatoDeFechas", () => {
    const start = Date.UTC(2021, 2, 3);
    loop("formatoDeFechas", 14, (r) => {
      const days = pick(r, [0, 0.25, 1, 1.9, 2, 30, 59.9, 60, 365, 6 * 365 - 1, 6 * 365, 6 * 365 + 1, 5000]);
      const extra = r() < 0.3 ? [null, "x", 5, new Date("nope")] : [];
      return [[new Date(start), new Date(start + days * 86400000), ...extra]];
    }, asSamples(DATE_SAMPLES));
    edges("formatoDeFechas", [[[]], [[null]], [[new Date("x")]], [[new Date(0)]], [["2024-01-01"]], [[new Date(start), new Date(start + 3600000)]]], asSamples(DATE_SAMPLES));
  });

  it("formatoDeNumeros", () => {
    const names = ["ventas", "tasa", "porcentaje", "pct_x", "ratio", "precio", "rate", "valor", "RATE", "porcentajes"];
    loop("formatoDeNumeros", 15, (r) => [pick(r, names), array(r, numberish)], asSamples(NUMBER_SAMPLES));
    edges("formatoDeNumeros", [["v", []], ["v", [null]], ["tasa", []], ["v", [1500]], ["v", [999]], ["tasa", [0.5]], ["tasa", [50]], ["v", [NaN]], ["v", [Infinity]], ["v", [-0]]], asSamples(NUMBER_SAMPLES));
  });

  it("formatoDeCifra", () => {
    const names = ["ventas", "tasa", "porcentaje", "pct_x", "ratio", "precio", "rate", "valor", "año"];
    loop("formatoDeCifra", 16, (r) => [pick(r, [number(r), number(r), NaN, Infinity, -0, 0]), pick(r, names), array(r, numberish)]);
    edges("formatoDeCifra", [[0, "v", []], [5, "tasa", []], [0.5, "tasa", [0.5]], [50, "tasa", [100]], [12.34, "tasa", [100]], [1500, "v", [1500]], [1500, "v", []], [NaN, "v", []], [-1500, "v", [-1500]], [0, "v", ["1e3"]]]);
  });

  it("mostrarLeyenda", () => {
    loop("mostrarLeyenda", 17, (r) => [r() < 0.5 ? array(r, labelValue, 14) : array(r, anyValue, 12)]);
    edges("mostrarLeyenda", [[[]], [[null, undefined, ""]], [Array.from({ length: 8 }, (_, i) => i)], [Array.from({ length: 9 }, (_, i) => i)]]);
  });

  it("sumasPorCategoria", () => {
    loop("sumasPorCategoria", 18, (r) => [rows(r), pick(r, ["a", "c", "d"]), pick(r, ["b", "a", "z"])]);
    edges("sumasPorCategoria", [[[], "a", "b"], [[{ a: null, b: 1 }, { a: "null", b: 2 }], "a", "b"], [[{ a: 1, b: "x" }], "a", "b"]]);
  });

  it("mayorSuma", () => {
    loop("mayorSuma", 19, (r) => [rows(r), pick(r, ["a", "c", "d"]), pick(r, ["b", "a", "z"])]);
    edges("mayorSuma", [[[], "a", "b"], [[{ a: 1, b: NaN }], "a", "b"], [[{ a: null, b: 1 }, { a: undefined, b: 2 }], "a", "b"], [[{ a: 1, b: -5 }, { a: 2, b: -9 }], "a", "b"]]);
  });

  it("varianzaAlta", () => {
    loop("varianzaAlta", 20, (r) => [array(r, (rr) => pick(rr, [number(rr), number(rr), NaN, -0, 0, Infinity, -5, 1, 100, 101]) as number)]);
    edges("varianzaAlta", [[[]], [[1]], [[1, 100]], [[1, 100.0001]], [[1, 101]], [[-1, 5, 500]], [[0, 0]], [[NaN, 1, 200]], [[1, Infinity]]]);
  });

  it("resumirPorCategoria", () => {
    loop("resumirPorCategoria", 21, (r) => [rows(r), pick(r, ["a", "c"]), pick(r, ["b", "a"]), pick(r, REDUCERS), pick(r, [undefined, "c", "d", "z"])]);
    edges("resumirPorCategoria", [[[], "a", "b", "sum", undefined], [[{ a: "x", b: 2 }, { a: "x", b: 4 }], "a", "b", "mean", undefined], [[{ a: 1, b: 2, c: "g" }, { a: "1", b: 3, c: "g" }], "a", "b", "median", "c"]]);
  });

  it("resumirValores", () => {
    loop("resumirValores", 22, (r) => [array(r, (rr) => (rr() < 0.08 ? pick(rr, [NaN, Infinity]) : number(rr))), pick(r, REDUCERS)]);
    edges("resumirValores", REDUCERS.flatMap((red) => [[[], red], [[5], red], [[-0], red], [[0.1, 0.2, 0.3], red], [[1e15, 1, -1e15], red]]));
  });

  it("celdasDelCartograma", () => {
    const numRows = (r: Rng) =>
      array(r, (rr) => ({ a: numberish(rr), b: numberish(rr), c: numberish(rr), d: pick(rr, ["L1", null, undefined, "", 3]) }), 20);
    loop("celdasDelCartograma", 23, (r) => [numRows(r), "a", "b", "c", pick(r, [undefined, "d", "z"])]);
    edges("celdasDelCartograma", [[[], "a", "b", "c", undefined], [[{ a: "x", b: 1, c: 1 }], "a", "b", "c", undefined], [[{ a: 1, b: 2, c: 3, d: "E" }], "a", "b", "c", "d"]]);
  });

  it("celdasDelCartograma throws the same message as the page", () => {
    const js = attempt(JS.celdasDelCartograma, [[], "a", "b", "c"]);
    const ts = attempt(TS.celdasDelCartograma, [[], "a", "b", "c"]);
    expect(js).toEqual({ ok: false, message: t("charts.errors.gridColumnsInvalid") });
    expect(ts).toEqual(js);
  });

  it("esRazon", () => {
    const celdas = (r: Rng) => array(r, (rr) => ({ valor: pick(rr, [number(rr), 0.5, 1, 1.5, 0.9, 1.2, NaN, 2, -1]) as number }), 8);
    loop("esRazon", 24, (r) => [celdas(r)]);
    edges("esRazon", [[[]], [[{ valor: 0.8 }, { valor: 1.3 }]], [[{ valor: 0.8 }, { valor: 0.9 }]], [[{ valor: 1 }]], [[{ valor: 0 }, { valor: 2 }]]]);
  });

  it("formatoDeCelda", () => {
    loop("formatoDeCelda", 25, (r) => [pick(r, [number(r), number(r), 0.8, 1.3, 1, 1.0005, 0.99, 9.99, 10, 999.9, 1000, -1500, NaN, Infinity, -0, 1e15]), r() < 0.5]);
  });

  const CELLS: unknown[][] = [
    [{ x: 1, y: 2, valor: 0.8, etiqueta: "Norte" }], [{ x: 3, y: 4, valor: 1.4, etiqueta: null }], [{ x: 0, y: 0, valor: 1500, etiqueta: "" }],
    [{ x: -1, y: 5, valor: 12.34, etiqueta: "Sur" }], [{ x: 2, y: 2, valor: 0.05, etiqueta: undefined }], [{ x: 9, y: 9, valor: 1, etiqueta: "Uno" }],
    [{ x: 1.5, y: 2.5, valor: -3.3, etiqueta: null }], [{ x: 1, y: 1, valor: 2e6, etiqueta: LONG_40 }],
  ];

  it("textoDeCelda", () => {
    loop("textoDeCelda", 26, (r) => [r() < 0.5], CELLS);
    edges("textoDeCelda", [[true], [false]], CELLS);
  });

  it("tituloDeCelda", () => {
    loop("tituloDeCelda", 27, (r) => [r() < 0.5], CELLS);
    edges("tituloDeCelda", [[true], [false]], CELLS);
  });

  it("ordenPorValor", () => {
    const sortRows = (r: Rng) =>
      array(r, (rr) => ({
        a: pick(rr, ["x", "y", "z", "w", "v", null, undefined, 3, "Ñ"]),
        b: pick(rr, [number(rr), number(rr), NaN, null, "7", "x", Infinity, -4]),
        c: pick(rr, ["g1", "g2", "g3", null]),
      }), 30);
    loop("ordenPorValor", 28, (r) => [sortRows(r), "a", "b", pick(r, REDUCERS), pick(r, ["desc", "asc"]), pick(r, [undefined, "c"])]);
    edges("ordenPorValor", [[[], "a", "b", "sum", "desc", undefined], [[{ a: "x", b: 1 }, { a: "y", b: 1 }], "a", "b", "sum", "desc", undefined], [[{ a: null, b: 1 }, { a: "z", b: NaN }, { a: "y", b: 2 }], "a", "b", "mean", "asc", undefined]]);
  });

  it("reducir", () => {
    loop("reducir", 29, (r) => [array(r, (rr) => (rr() < 0.1 ? pick(rr, [NaN, null, undefined, "5"]) : number(rr))), pick(r, REDUCERS)]);
    edges("reducir", REDUCERS.flatMap((red) => [[[], red], [[0], red], [[-0], red], [[NaN], red]]));
  });

  it("formatoDeValor", () => {
    const names = ["ventas", "tasa", "porcentaje", "precio", "valor", "rate"];
    loop("formatoDeValor", 30, (r) => [pick(r, names), array(r, numberish)], asSamples(NUMBER_SAMPLES));
    edges("formatoDeValor", [["v", []], ["v", [1500]], ["tasa", [0.5]], ["v", [3]], ["v", [NaN]]], asSamples(NUMBER_SAMPLES));
  });

  it("textoDelValor", () => {
    const formats: Loose[] = [(v) => String(v), (v) => `<${String(v)}>`, JS.formatoDeValor("ventas", [1500]) as Loose];
    const groups = [[1, 2, 3], [], [0.1, 0.2], [1500, 2500], [-4, 4, 0], [5], [NaN, 1]];
    loop("textoDelValor", 31, (r) => [pick(r, REDUCERS), pick(r, formats)], asSamples(groups));
    edges("textoDelValor", REDUCERS.map((red) => [red, formats[0]]), asSamples(groups));
  });

  it("textoDelPunto", () => {
    const formats: Loose[] = [(v) => String(v), (v) => `<${String(v)}>`, JS.formatoDeValor("ventas", [1500]) as Loose];
    const points = [{ valor: 1 }, { valor: 1500 }, { valor: 0.5 }, { valor: NaN }, { valor: null }, { valor: -2500 }];
    loop("textoDelPunto", 32, (r) => [pick(r, formats)], asSamples(points));
  });
});

// ── comoEnCrearGrafica: the one deliberate asymmetry ─────────────────────────

describe("comoEnCrearGrafica", () => {
  const data = [
    { v: 1, w: 2, g: "a" },
    { v: 3, w: 1, g: "b" },
    { v: 2, w: 4, g: "c" },
  ];
  const withLegend = () => Plot.plot({ color: { legend: true }, marks: [Plot.dot(data, { x: "v", y: "w", fill: "g" })] }) as HTMLElement;
  const withoutLegend = () => Plot.plot({ marks: [Plot.dot(data, { x: "v", y: "w" })] }) as unknown as HTMLElement;
  const styled = () => Plot.plot({ style: { fontSize: "10px", background: "transparent" }, color: { legend: true }, marks: [Plot.dot(data, { x: "v", y: "w", fill: "g" })] }) as HTMLElement;

  function stripAsymmetry(element: HTMLElement, original: { color: string; background: string }): string {
    element.style.color = original.color;
    element.style.background = original.background;
    if (element.getAttribute("style") === "") element.removeAttribute("style");
    return element.outerHTML;
  }

  it.each([
    ["a figure with a legend", withLegend],
    ["a chart without a legend", withoutLegend],
    ["a figure with its own style", styled],
  ])("%s: only the text colour and the background differ", (_label, make) => {
    const js = make();
    const ts = make();
    const original = { color: ts.style.color, background: ts.style.background };
    const returned = JS.comoEnCrearGrafica(js);
    const intrinsic = TS.comoEnCrearGrafica(ts);
    expect(returned).toBe(js);
    expect(intrinsic).toBe(ts);
    // Twin in the sandbox: dark text on a white sheet.
    expect(js.style.color).toBe("rgb(26, 26, 46)");
    expect(js.style.background).toContain("rgb(255, 255, 255)");
    // Twin in the page: leaves both alone.
    expect(ts.style.color).toBe(original.color);
    expect(ts.style.background).toBe(original.background);
    expect(stripAsymmetry(js, original)).toBe(ts.outerHTML);
  });

  it("the legend gets the compact CSS in both twins, right after the first style", () => {
    for (const twin of [JS.comoEnCrearGrafica, TS.comoEnCrearGrafica]) {
      const figure = twin(withLegend()) as HTMLElement;
      const styles = figure.querySelectorAll("style");
      expect(styles.length).toBeGreaterThanOrEqual(2);
      expect(styles[0].nextElementSibling).toBe(styles[1]);
      expect(styles[1].textContent).toMatch(/^\n:where\(\.plot-d6a7b5-swatches\) \{ font-size: 9px !important;/);
      expect(styles[1].textContent?.endsWith("\n")).toBe(true);
    }
  });

  it("does not add a style when there is no legend", () => {
    for (const twin of [JS.comoEnCrearGrafica, TS.comoEnCrearGrafica]) {
      const before = withoutLegend().querySelectorAll("style").length;
      expect((twin(withoutLegend()) as HTMLElement).querySelectorAll("style").length).toBe(before);
    }
  });

  it("uses the colours of chartTheme", () => {
    expect(chartTheme.colors.text).toBe("#1a1a2e");
    expect(chartTheme.colors.paper).toBe("#ffffff");
    expect(helperSource("comoEnCrearGrafica")).toContain(JSON.stringify(chartTheme.colors.text));
    expect(helperSource("comoEnCrearGrafica")).toContain(JSON.stringify(chartTheme.colors.paper));
  });
});

// ── The text of the helpers ──────────────────────────────────────────────────

describe("helper sources", () => {
  const FORBIDDEN = [/AsyncFunction/, /new\s+Function\b/, /\beval\s*\(/];
  const EXEMPT = [/!important/, /ui-sans-serif/, new RegExp(t("charts.errors.gridColumnsInvalid"))];

  it("has a source for each of the 32 helpers, and each is its own function declaration", () => {
    expect(HELPER_NAMES).toHaveLength(32);
    for (const name of HELPER_NAMES) {
      const source = helperSource(name);
      expect(source.startsWith(`function ${name}(`), name).toBe(true);
      expect(source.endsWith("}"), name).toBe(true);
      expect(source.match(/^function /gm), name).toHaveLength(1);
    }
  });

  it("contains none of the forbidden tokens of noInPageCode", () => {
    for (const name of HELPER_NAMES) for (const pattern of FORBIDDEN) expect(pattern.test(helperSource(name)), `${name} ${pattern}`).toBe(false);
  });

  it("has lines of at most 72 characters (CSS and font strings and the grid message excepted)", () => {
    for (const name of HELPER_NAMES) {
      for (const line of helperSource(name).split("\n")) {
        if (EXEMPT.some((pattern) => pattern.test(line))) continue;
        expect(line.length, `${name}: ${line}`).toBeLessThanOrEqual(72);
      }
    }
  });

  it("has no template literal, no comments of its own and no user data", () => {
    for (const name of HELPER_NAMES) {
      const source = helperSource(name);
      expect(source, name).not.toContain("`");
      expect(source, name).not.toMatch(/^\s*\/\//m);
    }
  });

  it("calls only helpers of its own dependency closure", () => {
    for (const name of HELPER_NAMES) {
      const closure = new Set<string>(helperClosure([name]));
      const called = HELPER_NAMES.filter((other) => other !== name && new RegExp(`\\b${other}\\(`).test(helperSource(name)));
      for (const other of called) expect(closure.has(other), `${name} calls ${other}`).toBe(true);
      for (const dep of HELPER_DEPS[name]) expect(called, `${name} declares ${dep}`).toContain(dep);
    }
  });

  it("is plain ES2020 that compiles without the page's globals", () => {
    const all = HELPER_NAMES.map(helperSource).join("\n");
    expect(() => new Function("d3", "document", all)).not.toThrow();
  });

  it("puts the grid message of the catalog in celdasDelCartograma", () => {
    expect(helperSource("celdasDelCartograma")).toContain(JSON.stringify(t("charts.errors.gridColumnsInvalid")));
  });

  it("keeps the order of the floating-point operations of the TypeScript original", () => {
    expect(helperSource("margenParaEtiquetas")).toContain("Math.abs(giro) * (Math.PI / 180)");
  });

  it("throws on a name that is not a helper", () => {
    expect(() => helperSource("noExiste" as HelperName)).toThrow();
  });

  it("has an intrinsic for each helper and none else", () => {
    expect(Object.keys(INTRINSICS).sort()).toEqual([...HELPER_NAMES].sort());
  });
});
