// Value-function and form parity. Test files may compile text: every printed expression is compiled
// here and compared with the intrinsic it replaces, on the golden values, Plot's ticks, edges and seeded random values.
import * as d3 from "d3";
import { describe, expect, it } from "vitest";
import { buildDateTickFormat, formatAxisTickValue, formatGridCartogramValue, parseIsoDateValue } from "../../chartUtils";
import { getOrdinalTickSpacing } from "@/lib/chartBarUtils";
import { GOLDEN_DATASETS } from "../../goldens/datasets";
import { INTRINSICS } from "../helpers/intrinsics";
import {
  accessor,
  axisFormatCode,
  cellFormatCode,
  cellTitleCode,
  cellsPrepCode,
  dateFormatCode,
  dateParseCode,
  filasPrepCode,
  numberFormatCode,
  orderPrepCode,
  pointsPrepCode,
  ticksCode,
  ticksFitAtMinimum,
  valueTextCode,
} from "./specialise";

type Row = Record<string, unknown>;

/** Compiles `text` with the given parameter names; `d3` is always the first. */
function compile<T = unknown>(text: string, ...names: string[]): (...args: unknown[]) => T {
  const factory = new Function("d3", ...names, `return (${text});`) as (...args: unknown[]) => T;
  return (...args: unknown[]) => factory(d3, ...args);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EDGES: unknown[] = [0, -0, 0.5, -0.5, 1, -1, 9.95, -9.95, 10, -10, 999.95, -999.95, 1000, -1000, 1e6, NaN, "12", "abc", null];
const RANDOM_COUNT = 100_000;

/** A seeded random number of a random magnitude (1e-4 … 1e12), positive or negative. */
function randomValues(seed: number, count: number): number[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const magnitude = 10 ** Math.floor(rnd() * 17 - 4);
    const v = rnd() * magnitude * 10;
    return Math.round(v * 1000) / 1000 * (rnd() < 0.3 ? -1 : 1);
  });
}

/** Every column of the golden datasets with its values. */
const GOLDEN_COLUMNS = Object.values(GOLDEN_DATASETS).flatMap((ds) =>
  ds.columns.map((c) => ({ id: `${ds.id}.${c.name}`, name: c.name, values: ds.rows.map((r) => r[c.name]) })),
);

function plotTicks(values: unknown[]): number[] {
  const numbers = values.map(Number).filter(Number.isFinite);
  if (numbers.length === 0) return [];
  return d3.ticks(Math.min(...numbers), Math.max(...numbers), 10);
}

/** Value sets a column can carry, for the decisions the format makes on them. */
const VALUE_SETS: { id: string; values: unknown[] }[] = [
  { id: "small", values: [1, 2.5, 99] },
  { id: "unit", values: [0.05, 0.5, 1] },
  { id: "large", values: [1200, 50, -3000] },
  { id: "none", values: [] },
  { id: "text only", values: ["a", null, "b"] },
  { id: "numbers as text", values: ["0.25", "0.75"] },
  { id: "mixed", values: [null, "x", 1500, NaN] },
];
const NAMES = ["valor", "tasa_exito", "porcentaje", "ventas"];

describe("number formats (formatoDeNumeros, formatoDeEje)", () => {
  it("give formatAxisTickValue on golden values, Plot's ticks and edges", () => {
    let checked = 0;
    const cases = [
      ...GOLDEN_COLUMNS.map((c) => ({ name: c.name, values: c.values })),
      ...NAMES.flatMap((name) => VALUE_SETS.map((s) => ({ name, values: s.values }))),
    ];
    for (const { name, values } of cases) {
      if (values.some((v) => v instanceof Date)) continue;
      const code = numberFormatCode(name, values);
      const reference = INTRINSICS.formatoDeNumeros(name, values);
      expect(code === undefined, `${name}`).toBe(reference === undefined);
      expect(axisFormatCode(name, values)).toBe(code);
      if (code === undefined || reference === undefined) continue;
      const printed = compile<(v: unknown) => unknown>(code)();
      for (const v of [...values, ...plotTicks(values), ...EDGES]) {
        expect(String(printed(v)), `${name} ${String(v)}`).toBe(String(reference(v as number)));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("give formatAxisTickValue on 100,000 seeded random values", () => {
    const values = randomValues(7, RANDOM_COUNT);
    const forms = [
      { name: "ventas", values: [1500, 3] },
      { name: "tasa", values: [0.2, 0.9] },
      { name: "tasa", values: [20, 90] },
      { name: "tasa", values: [] },
    ].map((f) => ({ ...f, printed: compile<(v: unknown) => unknown>(numberFormatCode(f.name, f.values) as string)() }));
    values.forEach((v, i) => {
      const f = forms[i % forms.length];
      expect(String(f.printed(v))).toBe(String(formatAxisTickValue(v, f.name, f.values)));
    });
  });

  it("prints the three percentage forms", () => {
    expect(numberFormatCode("tasa", [0.5])).toBe(
      '(d) => new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(d * 100) >= 10 ? 0 : 1 }).format(d * 100) + "%"',
    );
    expect(numberFormatCode("tasa", [50])).toBe(
      '(d) => new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(d) >= 10 ? 0 : 1 }).format(d) + "%"',
    );
    expect(numberFormatCode("tasa", [])).toBe(
      '(d) => new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(Math.abs(d) <= 1 ? d * 100 : d) >= 10 ? 0 : 1 }).format(Math.abs(d) <= 1 ? d * 100 : d) + "%"',
    );
    expect(numberFormatCode("ventas", [5000])).toBe('new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format');
    expect(numberFormatCode("ventas", [50])).toBeUndefined();
  });
});

describe("date formats (formatoDeFechas)", () => {
  const SPANS: { id: string; values: unknown[] }[] = [
    { id: "years", values: [new Date(Date.UTC(2010, 0, 1)), new Date(Date.UTC(2020, 5, 1))] },
    { id: "months", values: [new Date(Date.UTC(2024, 0, 1)), new Date(Date.UTC(2024, 8, 1))] },
    { id: "days", values: [new Date(Date.UTC(2024, 0, 1)), new Date(Date.UTC(2024, 0, 20))] },
    { id: "hours", values: [new Date(Date.UTC(2024, 0, 1, 3)), new Date(Date.UTC(2024, 0, 1, 20, 30))] },
    { id: "one day", values: [new Date(Date.UTC(2024, 0, 1))] },
    { id: "invalid and null", values: [new Date(NaN), null, new Date(Date.UTC(2024, 0, 1))] },
  ];

  it("give buildDateTickFormat on golden dates, the span forms and random dates", () => {
    const rnd = mulberry32(11);
    const random = Array.from({ length: 2000 }, () => new Date(Date.UTC(1990, 0, 1) + Math.floor(rnd() * 40 * 365 * 86_400_000)));
    const goldenDates = GOLDEN_COLUMNS.map((c) => ({ id: c.id, values: c.values.map((v) => parseIsoDateValue(v)).filter((v) => v !== null) as unknown[] }))
      .filter((c) => c.values.length > 0);
    expect(goldenDates.length).toBeGreaterThan(0);
    for (const { id, values } of [...SPANS, ...goldenDates]) {
      const code = dateFormatCode(values);
      const reference = buildDateTickFormat(values);
      expect(code === undefined, id).toBe(reference === undefined);
      expect(axisFormatCode("fecha", values)).toBe(code);
      if (!code || !reference) continue;
      const printed = compile<(v: Date) => string>(code)();
      for (const v of [...values.filter((x): x is Date => x instanceof Date && !Number.isNaN(x.getTime())), ...random]) {
        expect(printed(v), `${id} ${v.toJSON()}`).toBe(reference(v));
      }
    }
  });

  it("writes the options in buildDateTickFormat's order", () => {
    expect(dateFormatCode(SPANS[3].values)).toBe(
      'new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format',
    );
    expect(dateFormatCode([null, "2024-01-01"])).toBeUndefined();
  });
});

describe("value labels (textoDelValor and textoDelPunto with formatoDeValor)", () => {
  it("give the formatoDeValor chain applied to the reduced value", () => {
    const rnd = mulberry32(3);
    let checked = 0;
    const cases = [
      ...GOLDEN_COLUMNS.filter((c) => !c.values.some((v) => typeof v === "string" && parseIsoDateValue(v) !== null)),
      ...NAMES.flatMap((name) => VALUE_SETS.map((s) => ({ id: `${name} ${s.id}`, name, values: s.values }))),
    ];
    for (const { name, values } of cases) {
      for (const reducer of ["sum", "mean", "median", "min", "max"]) {
        const reference = INTRINSICS.textoDelValor(reducer, INTRINSICS.formatoDeValor(name, values) as never);
        const printed = compile<(v: unknown[]) => unknown>(`(v) => ${valueTextCode(name, values, `d3.${reducer}(v)`)}`)();
        for (let k = 0; k < 6; k++) {
          const group = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => values[Math.floor(rnd() * Math.max(1, values.length))] ?? rnd() * 2000);
          expect(String(printed(group)), `${name} ${reducer}`).toBe(String(reference(group)));
          checked++;
        }
      }
      const point = INTRINSICS.textoDelPunto(INTRINSICS.formatoDeValor(name, values) as never);
      const printedPoint = compile<(d: { valor: unknown }) => unknown>(`(d) => ${valueTextCode(name, values, "d.valor")}`)();
      for (const v of [...values, ...plotTicks(values), ...EDGES]) {
        expect(String(printedPoint({ valor: v })), `${name} ${String(v)}`).toBe(String(point({ valor: v })));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("the percentage label without numeric values scales each value on its own", () => {
    const printed = compile<(v: number[]) => string>(`(v) => ${valueTextCode("tasa", [], "d3.sum(v)")}`)();
    const reference = INTRINSICS.textoDelValor("sum", INTRINSICS.formatoDeValor("tasa", []) as never);
    for (const group of [[0.2], [0.004], [45], [-0.5, 0.1], [], [2000]]) expect(printed(group)).toBe(reference(group));
  });

  it("give formatoDeValor on 100,000 seeded random values", () => {
    const forms = [
      { name: "ventas", values: [1500] },
      { name: "ventas", values: [15] },
      { name: "tasa", values: [0.5] },
      { name: "tasa", values: [] },
    ].map((f) => ({
      reference: INTRINSICS.formatoDeValor(f.name, f.values),
      printed: compile<(d: { valor: number }) => unknown>(`(d) => ${valueTextCode(f.name, f.values, "d.valor")}`)(),
    }));
    randomValues(21, RANDOM_COUNT).forEach((v, i) => {
      const f = forms[i % forms.length];
      expect(String(f.printed({ valor: v }))).toBe(String(f.reference(v)));
    });
  });
});

describe("cartogram cells (textoDeCelda, tituloDeCelda)", () => {
  type Cell = { x: number; y: number; valor: number; etiqueta: string | null };
  function cellSets(): { ratio: boolean; cells: Cell[] }[] {
    const rnd = mulberry32(5);
    const sets: { ratio: boolean; cells: Cell[] }[] = [];
    const make = (values: number[], label: (i: number) => string | null): Cell[] =>
      values.map((valor, i) => ({ x: i % 5, y: Math.floor(i / 5), valor, etiqueta: label(i) }));
    const edgeValues = [0.5, 1, 9.95, 10, 999.95, 1000, 1e6, -1000, -9.95, 0];
    for (const values of [edgeValues, [1200, 3400], [12, 45, 99], [0.5, 3, 1500], [5, 50, 500]]) {
      for (const label of [(i: number) => `P${i}`, () => null, (i: number) => (i % 2 ? `P${i}` : null), (i: number) => (i % 3 ? "" : "A")]) {
        sets.push({ ratio: INTRINSICS.esRazon(make(values, label)), cells: make(values, label) });
      }
    }
    for (let s = 0; s < 200; s++) {
      const n = 1 + Math.floor(rnd() * 20);
      const scale = 10 ** Math.floor(rnd() * 6 - 1);
      const values = Array.from({ length: n }, () => Math.round(rnd() * scale * 1000) / 1000 * (rnd() < 0.2 ? -1 : 1));
      const ratioValues = Array.from({ length: n }, () => Math.round((0.2 + rnd() * 2) * 10000) / 10000);
      sets.push({ ratio: INTRINSICS.esRazon(make(values, () => null)), cells: make(values, (i) => (i % 4 ? `C${i}` : null)) });
      sets.push({ ratio: INTRINSICS.esRazon(make(ratioValues, () => null)), cells: make(ratioValues, (i) => `R${i}`) });
    }
    return sets;
  }

  it("cell text and title give the helpers on every cell", () => {
    let checked = 0;
    for (const { ratio, cells } of cellSets()) {
      const values = cells.map((c) => c.valor);
      const text = compile<(d: Cell) => string>(`(d) => ${cellFormatCode(ratio, values, "valor")}`)();
      const title = compile<(d: Cell) => string>(cellTitleCode(ratio, cells, { x: "x", y: "y", valor: "valor", etiqueta: "etiqueta" }))();
      const referenceText = INTRINSICS.textoDeCelda(ratio);
      const referenceTitle = INTRINSICS.tituloDeCelda(ratio);
      for (const cell of cells) {
        expect(text(cell)).toBe(referenceText(cell));
        expect(text(cell)).toBe(formatGridCartogramValue(cell.valor, ratio));
        expect(title(cell)).toBe(referenceTitle(cell));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("the ratio text gives formatGridCartogramValue on 100,000 seeded random values", () => {
    const rnd = mulberry32(17);
    const text = compile<(d: { valor: number }) => string>(`(d) => ${cellFormatCode(true, [], "valor")}`)();
    for (let i = 0; i < RANDOM_COUNT; i++) {
      const v = i % 2 ? rnd() * 3 : Math.round(rnd() * 3 * 1000) / 1000;
      expect(text({ valor: v })).toBe(formatGridCartogramValue(v, true));
    }
  });

  it("reads renamed fields with accessors", () => {
    const cells = [{ etiqueta: "A", valor: 5 }];
    expect(cellTitleCode(false, cells, { x: "col x", y: "fila", valor: "índice", etiqueta: "nombre" })).toBe(
      '(d) => d.nombre + ": " + (new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(d["índice"]) >= 10 ? 0 : 1 }).format(d["índice"]))',
    );
  });
});

describe("accessor", () => {
  it("uses dot access only for plain identifiers that are not reserved words", () => {
    expect(accessor("price")).toBe("d.price");
    expect(accessor("tasa éxito")).toBe('d["tasa éxito"]');
    expect(accessor("producto", "v[0]")).toBe("v[0].producto");
    expect(accessor("class")).toBe('d["class"]');
    expect(accessor('precio "neto"')).toBe('d["precio \\"neto\\""]');
  });
});

describe("date parse forms (conFechas)", () => {
  const SETS: { id: string; texts: string[]; exact: boolean; form: string }[] = [
    { id: "date only", texts: ["2024-01-01", "2024-03-31"], exact: true, form: "new Date(d.f)" },
    { id: "Z", texts: ["2024-01-01T10:20:30.000Z", "2024-02-01T00:00:00Z"], exact: true, form: "new Date(d.f)" },
    { id: "offset", texts: ["2024-01-01T10:20:30+05:30", "2024-01-01T10:20-0300"], exact: true, form: "new Date(d.f)" },
    { id: "local T", texts: ["2024-01-01T10:20", "2024-01-01T10:20:30", "2024-01-01T10:20:30.5"], exact: true, form: 'new Date(d.f + "Z")' },
    { id: "space", texts: ["2024-01-01 10:20:30", "2024-06-01 23:59"], exact: true, form: 'new Date(d.f.replace(" ", "T") + "Z")' },
    { id: "padded", texts: [" 2024-01-01"], exact: false, form: 'new Date(d.f.replace(" ", "T") + "Z")' },
  ];

  it("give parseIsoDateValue's time, and say when they do not", () => {
    for (const set of SETS) {
      const result = dateParseCode("f", set.texts);
      expect(result.exact, set.id).toBe(set.exact);
      expect(result.code).toBe(`d.f == null ? d.f : ${set.form}`);
      const parse = compile<(d: Row) => unknown>(`(d) => ${result.code}`)();
      expect(parse({ f: null })).toBeNull();
      if (!set.exact) continue;
      for (const t of set.texts) expect((parse({ f: t }) as Date).getTime()).toBe(parseIsoDateValue(t)?.getTime());
    }
  });

  it("random ISO texts of each shape parse to the same time", () => {
    const rnd = mulberry32(9);
    const shapes = [
      (d: Date) => d.toJSON(),
      (d: Date) => d.toJSON().slice(0, 10),
      (d: Date) => d.toJSON().slice(0, 19),
      (d: Date) => d.toJSON().slice(0, 16).replace("T", " "),
    ];
    for (const shape of shapes) {
      const texts = Array.from({ length: 500 }, () => shape(new Date(Date.UTC(1970, 0, 1) + Math.floor(rnd() * 60 * 365 * 86_400_000))));
      const result = dateParseCode("f", texts);
      expect(result.exact).toBe(true);
      const parse = compile<(d: Row) => Date>(`(d) => ${result.code}`)();
      for (const t of texts) expect(parse({ f: t }).getTime()).toBe(parseIsoDateValue(t)?.getTime());
    }
  });

  it("the filas line gives fechasComoTexto and conFechas on the same rows", () => {
    const rows: Row[] = [
      { fecha: new Date(Date.UTC(2024, 0, 1)), dia: "2024-01-02T10:00:00", n: 1 },
      { fecha: null, dia: null, n: 2 },
      { fecha: new Date(Date.UTC(2024, 0, 3)), dia: "2024-01-03T11:30:00", n: 3 },
    ];
    const steps = [
      { kind: "asText" as const, columns: ["fecha"] },
      { kind: "parseDates" as const, columns: ["dia"] },
    ];
    const result = filasPrepCode(rows, steps);
    expect(result.code).toBe(
      'datos.map((d) => ({ ...d, fecha: d.fecha instanceof Date ? d.fecha.toISOString() : d.fecha, dia: d.dia == null ? d.dia : new Date(d.dia + "Z") }))',
    );
    expect([...result.asText]).toEqual(["fecha"]);
    expect(result.parses).toBe(true);
    expect(result.exact).toBe(true);
    const printed = compile<Row[]>(result.code as string, "datos")(rows);
    const reference = INTRINSICS.conFechas(INTRINSICS.fechasComoTexto(rows, ["fecha"]), "dia");
    expect(printed).toEqual(reference);
    expect(filasPrepCode([{ fecha: "2024-01-01" }], [{ kind: "asText", columns: ["fecha"] }]).code).toBeNull();
  });

  it("a column named __proto__ is a computed key, so the line sets the field and not the prototype", () => {
    const row: Row = { n: 1 };
    Object.defineProperty(row, "__proto__", { value: new Date(Date.UTC(2024, 0, 1)), enumerable: true, writable: true, configurable: true });
    const result = filasPrepCode([row], [{ kind: "asText", columns: ["__proto__"] }]);
    expect(result.code).toBe('datos.map((d) => ({ ...d, ["__proto__"]: d.__proto__ instanceof Date ? d.__proto__.toISOString() : d.__proto__ }))');
    const [printed] = compile<Row[]>(result.code as string, "datos")([row]);
    expect(Object.prototype.hasOwnProperty.call(printed, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(printed)).toBe(Object.prototype);
    expect(printed.__proto__).toBe("2024-01-01T00:00:00.000Z");
  });
});

describe("dot-comparison points (resumirPorCategoria)", () => {
  const ROWS: Row[] = [
    { cat: "A", val: 3, grp: "x" }, { cat: "A", val: 4, grp: "y" }, { cat: "B", val: "7", grp: "x" },
    { cat: null, val: 1, grp: "x" }, { cat: "", val: 2, grp: "" }, { cat: "C", val: null, grp: null },
    { cat: "C", val: "abc", grp: "y" }, { cat: 5, val: 2, grp: "x" }, { cat: "A", val: 6, grp: "x" },
  ];
  const sortPoints = (points: Row[]) => [...points].sort((a, b) => d3.ascending(`${a.categoria}|${a.grupo}`, `${b.categoria}|${b.grupo}`));

  it("gives the helper's points on rows with blanks, text numbers and a numeric category", () => {
    for (const reducer of ["sum", "mean", "median", "min", "max"]) {
      for (const group of [undefined, "grp"]) {
        for (const rows of [ROWS, ROWS.filter((r) => typeof r.cat === "string" && typeof r.val === "number")]) {
          const code = pointsPrepCode({ rows, rowsName: "datos", cat: "cat", val: "val", reducer, group, inlineText: new Set() });
          const printed = compile<Row[]>(code, "datos")(rows);
          const reference = INTRINSICS.resumirPorCategoria(rows, "cat", "val", reducer, group) as Row[];
          expect(sortPoints(printed), `${reducer} ${group}`).toEqual(sortPoints(reference));
        }
      }
    }
  });

  it("filters a null or empty value when nothing else forces a filter", () => {
    for (const blank of [null, undefined, "", "  "]) {
      const rows: Row[] = [{ categoria: "a", valor: blank }, { categoria: "b", valor: 3 }];
      const code = pointsPrepCode({ rows, rowsName: "datos", cat: "categoria", val: "valor", reducer: "sum", inlineText: new Set() });
      expect(code).toContain(".filter(");
      const printed = compile<Row[]>(code, "datos")(rows);
      expect(printed).toEqual(INTRINSICS.resumirPorCategoria(rows, "categoria", "valor", "sum") as Row[]);
      expect(printed.map((p) => p.categoria)).toEqual(["b"]);
    }
  });

  it("folds the text conversion of a DATE category and group into the line", () => {
    const rows: Row[] = [
      { f: new Date(Date.UTC(2024, 0, 1)), v: 2, g: new Date(Date.UTC(2024, 5, 1)) },
      { f: new Date(Date.UTC(2024, 0, 1)), v: 3, g: new Date(Date.UTC(2024, 5, 2)) },
      { f: new Date(Date.UTC(2024, 0, 2)), v: 5, g: new Date(Date.UTC(2024, 5, 1)) },
    ];
    const canonical = INTRINSICS.fechasComoTexto(rows, ["f", "g"]);
    const code = pointsPrepCode({ rows: canonical, rowsName: "datos", cat: "f", val: "v", reducer: "sum", group: "g", inlineText: new Set(["f", "g"]) });
    expect(code).toBe(
      [
        "d3.rollups(",
        "  datos,",
        "  (v) => ({ categoria: v[0].f instanceof Date ? v[0].f.toISOString() : v[0].f, valor: d3.sum(v, (d) => d.v), grupo: v[0].g instanceof Date ? v[0].g.toISOString() : v[0].g }),",
        '  (d) => (d.f instanceof Date ? d.f.toISOString() : d.f) + "__" + (d.g instanceof Date ? d.g.toISOString() : d.g)',
        ").map(([, punto]) => punto)",
      ].join("\n"),
    );
    const printed = compile<Row[]>(code, "datos")(rows);
    expect(sortPoints(printed)).toEqual(sortPoints(INTRINSICS.resumirPorCategoria(canonical, "f", "v", "sum", "g") as Row[]));
  });
});

describe("cartogram cells line (celdasDelCartograma)", () => {
  it("renames when the rows are clean, and otherwise gives the helper's cells", () => {
    const clean: Row[] = [{ c: 1, f: 2, i: 0.5, n: "A" }, { c: 2, f: 2, i: 1.5, n: "B" }];
    expect(cellsPrepCode(clean, "datos", "c", "f", "i", "n")).toEqual({ rename: { x: "c", y: "f", valor: "i", etiqueta: "n" } });
    expect(cellsPrepCode(clean, "datos", "c", "f", "i", "n", false)).toHaveProperty("code");
    const dirty: Row[] = [...clean, { c: 3, f: "1", i: "2.5", n: null }, { c: null, f: 1, i: 1, n: 7 }, { c: 4, f: 1, i: "x", n: "D" }];
    for (const rows of [clean, dirty]) {
      for (const label of [undefined, "n"]) {
        const result = cellsPrepCode(rows, "datos", "c", "f", "i", label, false);
        if (!("code" in result)) throw new Error("expected a line");
        const printed = compile<Row[]>(result.code, "datos")(rows);
        const reference = INTRINSICS.celdasDelCartograma(rows, "c", "f", "i", label);
        expect(printed).toEqual(reference);
      }
    }
  });

  it("keeps the line when Plot would read the value column's name as a colour", () => {
    const named = (value: string): Row[] => [{ c: 1, f: 2, [value]: 0.5 }, { c: 2, f: 2, [value]: 1.5 }];
    const colours = ["red", "Gold", " RED ", "steelblue", "none", "currentColor", "transparent", "#abc", "#AABBCC80", "rgb(1,2,3)", "hsl(1, 2%, 3%)", "var(--x)", "color-mix(in srgb, red, blue)", "url(#p)"];
    for (const value of colours) expect(cellsPrepCode(named(value), "datos", "c", "f", value), value).toHaveProperty("code");
    for (const value of ["valor", "indice", "redes", "#xyz", "rgb", "golden"]) {
      expect(cellsPrepCode(named(value), "datos", "c", "f", value), value).toEqual({ rename: { x: "c", y: "f", valor: value, etiqueta: null } });
    }
  });
});

describe("order (ordenPorValor)", () => {
  const ORDER_ROWS: Row[] = [
    { cat: "B", val: 15, grp: "g1" }, { cat: "A", val: 10, grp: "g1" }, { cat: "A", val: 10, grp: "g2" },
    { cat: "D", val: 7, grp: "g1" }, { cat: "C", val: 7, grp: "g2" }, { cat: "E", val: -5, grp: "g1" }, { cat: "E", val: 9, grp: "g2" },
  ];
  const NEAR_TIE: Row[] = [
    { cat: "A", val: 0.1, grp: "x" }, { cat: "A", val: 0.2, grp: "y" }, { cat: "A", val: 0.3, grp: "x" },
    { cat: "B", val: 0.3, grp: "x" }, { cat: "B", val: 0.3, grp: "y" }, { cat: "C", val: 5, grp: "x" },
    { cat: "D", val: 1e16, grp: "x" }, { cat: "D", val: 1, grp: "y" }, { cat: "D", val: -1e16, grp: "x" }, { cat: "E", val: 0.5, grp: "x" },
  ];
  const GUARD: Row[] = [{ cat: "A", val: 3 }, { cat: "B", val: null }, { cat: "C", val: 9 }, { cat: "D", val: null }, { cat: null, val: 2 }];
  const BLANKS: Row[] = Array.from({ length: 40 }, (_, i) => ({
    cat: i === 5 ? null : i === 9 ? undefined : i === 20 ? "" : `Cat ${i % 11}`,
    val: i % 7 === 0 ? null : ((i * 37) % 101) - 20,
    grp: i % 5 === 0 ? null : `G${i % 3}`,
  }));
  const SETS = { ORDER_ROWS, NEAR_TIE, GUARD, BLANKS };

  function check(rows: Row[], reducer: string, dir: "asc" | "desc", colour?: string, dotComparison = false) {
    const expected = INTRINSICS.ordenPorValor(rows, "cat", "val", dotComparison ? "max" : reducer, dir, colour);
    const result = orderPrepCode({ rows, rowsName: "datos", cat: "cat", val: "val", reducer, dir, colour, dotComparison, expected });
    const printed = compile<unknown[]>(result.code, "datos")(rows);
    return { result, printed, expected };
  }

  it("the compiled expression gives the helper's list and matches is true", () => {
    for (const [id, rows] of Object.entries(SETS)) {
      for (const reducer of ["sum", "mean", "median", "min", "max"]) {
        for (const dir of ["asc", "desc"] as const) {
          for (const colour of [undefined, "grp"]) {
            if (colour && !("grp" in rows[0])) continue;
            const { result, printed, expected } = check(rows, reducer, dir, colour);
            expect(result.matches, `${id} ${reducer} ${dir} ${colour}`).toBe(true);
            expect(printed, `${id} ${reducer} ${dir} ${colour}`).toEqual(expected);
            expect(result.nullTail).toBe(rows.some((r) => r.cat == null));
          }
        }
      }
    }
  });

  it("dot comparison: one point per category and group, summed", () => {
    for (const rows of [ORDER_ROWS, NEAR_TIE, BLANKS]) {
      for (const colour of [undefined, "grp"]) {
        const points = (INTRINSICS.resumirPorCategoria(rows, "cat", "val", "sum", colour) as Row[]).map((p) => ({ cat: p.categoria, val: p.valor, grp: p.grupo }));
        for (const dir of ["asc", "desc"] as const) {
          const { result, printed, expected } = check(points, "max", dir, colour ? "grp" : undefined, true);
          expect(result.matches).toBe(true);
          expect(printed).toEqual(expected);
          expect(result.code).toContain("d3.sum(g, (d) => d.val)");
        }
      }
    }
  });

  it("prints the short form for plain sums, the long form for a near tie and the guard for a mean with gaps", () => {
    expect(check(ORDER_ROWS, "sum", "desc", "grp").result.code).toBe("d3.groupSort(datos, (g) => -d3.sum(g, (d) => d.val), (d) => d.cat)");
    expect(check(NEAR_TIE, "sum", "desc", "grp").result.code).toBe(
      "d3.groupSort(datos, (g) => -d3.sum(d3.rollup(g, (v) => d3.sum(v, (d) => d.val), (d) => d.grp).values()), (d) => d.cat)",
    );
    expect(check(GUARD, "mean", "desc").result.code).toBe(
      "[...d3.groupSort(datos.filter((d) => d.cat != null), (g) => -(d3.mean(g, (d) => d.val) ?? -Infinity), (d) => d.cat), ...new Set(datos.filter((d) => d.cat == null).map((d) => d.cat))]",
    );
    expect(check(GUARD, "mean", "asc").result.code).toContain("(d3.mean(g, (d) => d.val) ?? Infinity)");
  });

  it("reports a mismatch instead of throwing (±Infinity in the data)", () => {
    const rows: Row[] = [{ cat: "A", val: 1 }, { cat: "B", val: Infinity }, { cat: "C", val: 3 }];
    const { result, printed, expected } = check(rows, "sum", "desc");
    expect(result.matches).toBe(false);
    expect(printed).not.toEqual(expected);
  });
});

describe("tick thinning (etiquetasQueCaben)", () => {
  function labelsCase(count: number, length: number, withNulls: boolean): Row[] {
    const rows: Row[] = Array.from({ length: count }, (_, i) => ({ c: `${"L".repeat(Math.max(0, length - 3))}${String(i).padStart(3, "0")}` }));
    if (withNulls) rows.splice(3, 0, { c: null }, { c: undefined });
    return rows;
  }

  it("the compiled expression gives the helper's list at every width from 340 to 1600", () => {
    let checked = 0;
    for (const count of [5, 12, 30, 60, 90]) {
      for (const length of [4, 12, 30]) {
        for (const withNulls of [false, true]) {
          for (const margin of [36, 40, 64]) {
            const rows = labelsCase(count, length, withNulls);
            const values = rows.map((r) => r.c);
            const rotation = INTRINSICS.giroAutomatico(values);
            const present = values.filter((v) => v != null) as string[];
            const full = [...new Set(present)];
            const spacing = Math.max(1, getOrdinalTickSpacing(full, rotation));
            const nulls = withNulls ? ".filter((d) => d != null)" : "";
            const code = ticksCode({
              base: `d3.sort(new Set(datos.map((d) => d.c)${nulls}))`,
              count: `new Set(datos.map((d) => d.c)${nulls}).size`,
              margin,
              spacing,
              withNulls,
              fitsAtMinimum: ticksFitAtMinimum(full.length, margin, spacing),
            });
            const printed = code === undefined ? undefined : compile<unknown[] | undefined>(code, "width", "datos");
            for (let width = 340; width <= 1600; width += 7) {
              const expected = INTRINSICS.etiquetasQueCaben(values, width - margin, rotation);
              const got = printed ? printed(width, rows) : undefined;
              if (expected === undefined) {
                // Every label fits: Plot's default ticks, or the full list (identical markup).
                if (got !== undefined) expect(got).toEqual([...full].sort());
              } else {
                expect(got, `${count} ${length} ${withNulls} ${margin} ${width}`).toEqual(expected);
              }
              checked++;
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it("with order, the list follows orden", () => {
    const orden = [...Array.from({ length: 40 }, (_, i) => `Etiqueta ${String(39 - i).padStart(2, "0")}`), null];
    const values = [...orden].reverse();
    const full = orden.filter((v) => v !== null) as string[];
    const spacing = Math.max(1, getOrdinalTickSpacing(full, 0));
    const code = ticksCode({ base: "orden.filter((d) => d != null)", count: "orden.filter((d) => d != null).length", margin: 36, spacing, withNulls: true, fitsAtMinimum: ticksFitAtMinimum(full.length, 36, spacing) });
    const printed = compile<unknown[] | undefined>(code as string, "width", "orden");
    for (let width = 340; width <= 1600; width += 7) {
      const expected = INTRINSICS.etiquetasQueCaben(values, width - 36, 0, orden);
      const got = printed(width, orden);
      if (expected === undefined) expect(got).toBeUndefined();
      else expect(got).toEqual(expected);
    }
  });

  it("with blanks, the text counts the labels of the rows it is given, so it follows the data", () => {
    const margin = 44;
    const spacing = 28;
    const base = "d3.sort(new Set(datos.map((d) => d.c).filter((d) => d != null)))";
    const count = "new Set(datos.map((d) => d.c).filter((d) => d != null)).size";
    const code = ticksCode({ base, count, margin, spacing, withNulls: true, fitsAtMinimum: false }) as string;
    expect(code).toBe(
      "Math.floor((width - 44) / 28) >= new Set(datos.map((d) => d.c).filter((d) => d != null)).size ? undefined : d3.sort(new Set(datos.map((d) => d.c).filter((d) => d != null))).filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 44) / 28)) === 0)",
    );
    const printed = compile<unknown[] | undefined>(code, "width", "datos");
    let checked = 0;
    for (const count of [5, 12, 30, 31, 60, 80]) {
      const rows = labelsCase(count, 3, true);
      const values = rows.map((r) => r.c);
      for (let width = 340; width <= 2600; width += 3) {
        expect(printed(width, rows), `${count} labels at ${width}`).toEqual(INTRINSICS.etiquetasQueCaben(values, width - margin, 0));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(4000);
  });

  it("leaves the key out when every label fits at the minimum width", () => {
    expect(ticksCode({ base: "orden", margin: 36, spacing: 48, withNulls: false, fitsAtMinimum: ticksFitAtMinimum(6, 36, 48) })).toBeUndefined();
    expect(ticksCode({ base: "orden", margin: 40, spacing: 14, withNulls: false, fitsAtMinimum: false })).toBe(
      "orden.filter((d, i, a) => i % Math.ceil(a.length / Math.floor((width - 40) / 14)) === 0)",
    );
  });
});
