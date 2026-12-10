import { describe, expect, it } from "vitest";
import type { ColumnInfo } from "@/types/nodes";
import {
  SANDBOX_CHANNEL,
  SANDBOX_URL,
  SANDBOX_VERSION,
  buildDrawMessage,
  buildHelloMessage,
  parseSandboxMessage,
  prepareRows,
  temporalTextForSavedCode,
} from "./sandboxProtocol";

const msg = (fields: Record<string, unknown>) => ({ canal: SANDBOX_CHANNEL, v: SANDBOX_VERSION, ...fields });

describe("builders", () => {
  it("builds hola and dibujar as the runtime expects them", () => {
    expect(SANDBOX_URL).toBe("/chart-sandbox/index.html");
    expect(buildHelloMessage()).toEqual({ canal: "vistrace-grafica", v: 1, tipo: "hola" });
    const columns = [{ name: "a", type: "INTEGER", extra: 1 }] as unknown as ColumnInfo[];
    expect(buildDrawMessage({ id: "x", code: "c", rows: [{ a: 1 }], columns, totalRows: 9 })).toEqual({
      canal: "vistrace-grafica",
      v: 1,
      tipo: "dibujar",
      id: "x",
      codigo: "c",
      datos: [{ a: 1 }],
      columnas: [{ name: "a", type: "INTEGER" }],
      totalFilas: 9,
    });
    expect(buildDrawMessage({ id: "x", code: "c", rows: [], columns: [], totalRows: Number.NaN }).totalFilas).toBe(0);
  });
});

describe("parseSandboxMessage: the two numbers of «dibujada»", () => {
  const drawn = (extra: Record<string, unknown>) => parseSandboxMessage(msg({ tipo: "dibujada", id: "d1", avisos: [], ...extra }));

  it("keeps a shrink factor from 0.4 to 1", () => {
    expect(drawn({ reduccion: 0.83 })).toEqual({ tipo: "dibujada", id: "d1", avisos: [], reduccion: 0.83 });
    expect(drawn({ reduccion: 1 })).toEqual({ tipo: "dibujada", id: "d1", avisos: [], reduccion: 1 });
  });

  it.each([0.39, 1.01, Number.NaN, Number.POSITIVE_INFINITY, "0.8", null])("leaves out the shrink factor %s", (reduccion) => {
    expect(drawn({ reduccion })).toEqual({ tipo: "dibujada", id: "d1", avisos: [] });
  });

  it("keeps a whole count of invalid measures, capped at 1000", () => {
    expect(drawn({ medidasInvalidas: 3 })).toEqual({ tipo: "dibujada", id: "d1", avisos: [], medidasInvalidas: 3 });
    expect(drawn({ medidasInvalidas: 5000 })).toEqual({ tipo: "dibujada", id: "d1", avisos: [], medidasInvalidas: 1000 });
  });

  it.each([-1, 2.5, "3"])("leaves out the count %s", (medidasInvalidas) => {
    expect(drawn({ medidasInvalidas })).toEqual({ tipo: "dibujada", id: "d1", avisos: [] });
  });
});

describe("parseSandboxMessage", () => {
  it("accepts every tipo the sandbox sends", () => {
    expect(parseSandboxMessage(msg({ tipo: "lista" }))).toEqual({ tipo: "lista" });
    expect(parseSandboxMessage(msg({ tipo: "clic" }))).toEqual({ tipo: "clic" });
    expect(parseSandboxMessage(msg({ tipo: "dibujada", id: "d1", avisos: ["w"] }))).toEqual({
      tipo: "dibujada",
      id: "d1",
      avisos: ["w"],
    });
    expect(parseSandboxMessage(msg({ tipo: "error", id: "d1", clase: "sintaxis", mensaje: "bad", linea: 3, nombre: "waffleY" }))).toEqual({
      tipo: "error",
      id: "d1",
      clase: "sintaxis",
      mensaje: "bad",
      linea: 3,
      nombre: "waffleY",
    });
    expect(parseSandboxMessage(msg({ tipo: "rueda", deltaX: 1, deltaY: -2, deltaMode: 0, ctrlKey: true, metaKey: false, x: 5, y: 6 }))).toEqual({
      tipo: "rueda",
      deltaX: 1,
      deltaY: -2,
      deltaMode: 0,
      ctrlKey: true,
      metaKey: false,
      x: 5,
      y: 6,
    });
  });

  it("rejects wrong channel, version, shape or tipo", () => {
    expect(parseSandboxMessage(null)).toBeNull();
    expect(parseSandboxMessage("lista")).toBeNull();
    expect(parseSandboxMessage([])).toBeNull();
    expect(parseSandboxMessage({ v: 1, tipo: "lista" })).toBeNull();
    expect(parseSandboxMessage({ canal: "otro", v: 1, tipo: "lista" })).toBeNull();
    expect(parseSandboxMessage({ canal: SANDBOX_CHANNEL, tipo: "lista" })).toBeNull();
    expect(parseSandboxMessage({ canal: SANDBOX_CHANNEL, v: 2, tipo: "lista" })).toBeNull();
    expect(parseSandboxMessage({ canal: SANDBOX_CHANNEL, v: "1", tipo: "lista" })).toBeNull();
    expect(parseSandboxMessage(msg({ tipo: "hola" }))).toBeNull();
    expect(parseSandboxMessage(msg({ tipo: "dibujar" }))).toBeNull();
    expect(parseSandboxMessage(msg({ tipo: "nuevo" }))).toBeNull();
    expect(parseSandboxMessage(msg({}))).toBeNull();
  });

  it("parses dibujada without marco, and ignores a marco that arrives", () => {
    expect(parseSandboxMessage(msg({ tipo: "dibujada", id: "d", avisos: [] }))).toEqual({ tipo: "dibujada", id: "d", avisos: [] });
    const withFrame = parseSandboxMessage(msg({ tipo: "dibujada", id: "d", marco: { titulo: "T", pie: "P" }, avisos: ["w"] }));
    expect(withFrame).toEqual({ tipo: "dibujada", id: "d", avisos: ["w"] });
    expect(withFrame).not.toHaveProperty("marco");
  });

  it("caps warnings, message and name", () => {
    const long = "x".repeat(5000);
    const drawn = parseSandboxMessage(msg({ tipo: "dibujada", id: "d", avisos: [...Array(30).fill(long), 7] }));
    expect(drawn).toMatchObject({ tipo: "dibujada" });
    if (drawn?.tipo !== "dibujada") throw new Error("expected dibujada");
    expect(drawn.avisos).toHaveLength(20);
    expect(drawn.avisos.every((item) => item.length === 300)).toBe(true);

    const noWarnings = parseSandboxMessage(msg({ tipo: "dibujada", id: "d", avisos: "no" }));
    expect(noWarnings).toEqual({ tipo: "dibujada", id: "d", avisos: [] });

    const error = parseSandboxMessage(msg({ tipo: "error", id: "d", clase: "sintaxis", mensaje: long, nombre: long }));
    if (error?.tipo !== "error") throw new Error("expected error");
    expect(error.mensaje).toHaveLength(2000);
    expect(error.nombre).toHaveLength(60);
  });

  it("drops bad lines and ids and maps an unknown clase to ejecucion", () => {
    for (const linea of [0, -1, 1.5, 100001, "3", Number.NaN]) {
      const parsed = parseSandboxMessage(msg({ tipo: "error", id: "d", clase: "ejecucion", mensaje: "m", linea }));
      expect(parsed).not.toHaveProperty("linea");
    }
    expect(parseSandboxMessage(msg({ tipo: "error", id: "d", clase: "ejecucion", mensaje: "m", linea: 100000 }))).toHaveProperty("linea", 100000);
    expect(parseSandboxMessage(msg({ tipo: "error", id: "d", clase: "rara", mensaje: 5 }))).toEqual({ tipo: "error", id: "d", clase: "ejecucion", mensaje: "" });
    for (const id of ["", "x".repeat(101), 3, undefined]) {
      expect(parseSandboxMessage(msg({ tipo: "error", id, clase: "ejecucion", mensaje: "m" }))).toHaveProperty("id", null);
      expect(parseSandboxMessage(msg({ tipo: "dibujada", id, avisos: [] }))).toHaveProperty("id", null);
    }
    expect(parseSandboxMessage(msg({ tipo: "error", id: "x".repeat(100), clase: "ejecucion", mensaje: "m" }))).toHaveProperty("id", "x".repeat(100));
  });

  it("clamps wheel numbers and nulls the non-finite ones", () => {
    const parsed = parseSandboxMessage(msg({ tipo: "rueda", deltaX: 1e9, deltaY: -1e9, deltaMode: Infinity, ctrlKey: "yes", metaKey: 1, x: "4", y: Number.NaN }));
    expect(parsed).toEqual({ tipo: "rueda", deltaX: 10000, deltaY: -10000, deltaMode: null, ctrlKey: false, metaKey: false, x: null, y: null });
  });
});

describe("prepareRows", () => {
  const columns = [
    { name: "n", type: "BIGINT" },
    { name: "d", type: "DOUBLE" },
    { name: "f", type: "DATE" },
    { name: "ts", type: "timestamp with time zone" },
    { name: "s", type: "VARCHAR" },
  ] as ColumnInfo[];

  it("converts bigint, numeric text and ISO dates by declared type", () => {
    const rows = [{ n: BigInt(7), d: "3.5", f: "2020-01-02", ts: "2020-01-01 10:30:00", s: "12" }];
    const prepared = prepareRows(rows, columns);
    expect(prepared[0].n).toBe(7);
    expect(prepared[0].d).toBe(3.5);
    expect(prepared[0].f).toBeInstanceOf(Date);
    expect((prepared[0].f as Date).toISOString()).toBe("2020-01-02T00:00:00.000Z");
    expect((prepared[0].ts as Date).toISOString()).toBe("2020-01-01T10:30:00.000Z");
    expect(prepared[0].s).toBe("12");
  });

  it("leaves other values untouched", () => {
    const rows = [{ n: "abc", d: "1,5", f: "ayer", ts: null, s: "x" }, { n: 4, d: null, f: 5, ts: undefined, s: BigInt(1) }];
    const prepared = prepareRows(rows, columns);
    expect(prepared).toBe(rows);
    expect(prepared[0]).toEqual({ n: "abc", d: "1,5", f: "ayer", ts: null, s: "x" });
  });

  it("returns the same array when nothing changes and never mutates the input", () => {
    const untouched = [{ s: "a" }];
    expect(prepareRows(untouched, [{ name: "s", type: "VARCHAR" }] as ColumnInfo[])).toBe(untouched);
    expect(prepareRows(untouched, [])).toBe(untouched);

    const row = { n: "5", s: "a" };
    const other = { n: 6, s: "b" };
    const rows = [row, other];
    const prepared = prepareRows(rows, columns);
    expect(prepared).not.toBe(rows);
    expect(row.n).toBe("5");
    expect(rows[0]).toBe(row);
    expect(prepared[0]).toEqual({ n: 5, s: "a" });
    expect(prepared[1]).toBe(other);
  });

  describe("temporalText: canonical", () => {
    const canonical = { temporalText: "canonical" } as const;
    const dateColumns = [{ name: "f", type: "DATE" }, { name: "ts", type: "TIMESTAMP" }] as ColumnInfo[];

    it("converts only Date.toJSON() text", () => {
      const rows = [{ f: "2024-01-15T00:00:00.000Z", ts: "2024-03-01T10:30:00.000Z" }];
      const prepared = prepareRows(rows, dateColumns, canonical);
      expect(prepared[0].f).toBeInstanceOf(Date);
      expect((prepared[0].ts as Date).toISOString()).toBe("2024-03-01T10:30:00.000Z");
    });

    it("leaves any other text as it arrived, and the same array", () => {
      const rows = [{ f: "2024-01-15", ts: "2024-03-01 10:30:00" }];
      expect(prepareRows(rows, dateColumns, canonical)).toBe(rows);
      expect(prepareRows(rows, dateColumns)[0].f).toBeInstanceOf(Date);
    });

    it("decides per column: one non-canonical text keeps the whole column as text", () => {
      const rows = [{ f: "2024-01-15T00:00:00.000Z" }, { f: "2024-02-15" }, { f: null }];
      expect(prepareRows(rows, dateColumns, canonical)).toBe(rows);
    });

    it("leaves numeric columns as they arrived (the catalog drew them so), and ignores Date objects", () => {
      const when = new Date(Date.UTC(2024, 0, 15));
      const rows = [{ f: when, n: "3", b: BigInt(7) }];
      const columns = [{ name: "f", type: "DATE" }, { name: "n", type: "DOUBLE" }, { name: "b", type: "BIGINT" }] as ColumnInfo[];
      expect(prepareRows(rows, columns, canonical)).toBe(rows);
      expect(prepareRows(rows, columns, { temporalText: "lenient" })[0]).toEqual({ f: when, n: 3, b: 7 });
    });
  });
});

describe("temporalTextForSavedCode", () => {
  it("gives the page's data to the code the catalog generated and the usual conversion to any other saved code", () => {
    expect(temporalTextForSavedCode("const g = Plot.plot({});\nreturn comoEnCrearGrafica(g);")).toBe("canonical");
    expect(temporalTextForSavedCode("return Plot.lineY(datos, { x: \"s\", y: \"val\" }).plot();")).toBe("lenient");
    expect(temporalTextForSavedCode("")).toBe("lenient");
  });
});
