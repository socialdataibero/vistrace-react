import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { t } from "@/i18n";
import type { ColumnInfo } from "@/types/nodes";
import { buildCodeStepStarter } from "./CodeChartStep";
import { NESTED_STEP_NAMES, TRAILING_COMMENTS } from "./codeText.fixtures";
import {
  HEADER_KEYS,
  MAX_HEADER_NOTES,
  MAX_READ_SCAN_CHARS,
  SHOW_MISSING_FILAS_NOTE,
  STEP_NAMES,
  buildStarterHeader,
  checkCodeHeader,
  checkCodeText,
  codeStepNoteKey,
  describeCodeStepNote,
  findStepNameDeclarations,
  frameNotes,
  orderCodeStepNotes,
  REDUCED_NOTE_BELOW,
  SHOW_INVALID_MEASURES_NOTE,
  type CodeStepNote,
  codeTypeOf,
  describeCodeHeaderNote,
  findColumnReads,
  formatHeaderColumnName,
  parseFilas,
  readCodeHeader,
  visibleCodeHeaderNotes,
  type CodeHeaderNote,
  type CodeType,
  type HeaderColumn,
} from "./codeHeader";

const col = (name: string, type: string, extra: Partial<ColumnInfo> = {}): ColumnInfo => ({ name, type, nullable: true, ...extra });
const T = (name: string, declaredType: CodeType | null): HeaderColumn => ({ name, declaredType });

describe("HEADER_KEYS", () => {
  it("lists the seven keys in the standard's order", () => {
    expect(HEADER_KEYS).toEqual(["Forma", "Pregunta", "Filas", "Tablas", "SQL", "Ajustar", "No"]);
  });
});

describe("readCodeHeader — the 29 lines of the contract (§2.4)", () => {
  const rows: Array<[number, string, HeaderColumn[] | null]> = [
    [1, "// Filas: entidad (texto), valor (número); una fila por entidad", [T("entidad", "texto"), T("valor", "número")]],
    [2, "// Filas: grupo (texto), min, q1, mediana, q3, max (horas); una fila por grupo", [T("grupo", "texto"), T("min", null), T("q1", null), T("mediana", null), T("q3", null), T("max", null)]],
    [3, "// Filas: grupo (texto), categoria (Estudia, Trabaja o Ninguna), valor (% del grupo; cada grupo suma 100)", [T("grupo", "texto"), T("categoria", null), T("valor", null)]],
    [4, "// Filas: grupo (texto, en el orden en que se dibuja), valor (número), num (población), fragil (verdadero si el dato es poco preciso)", [T("grupo", "texto"), T("valor", "número"), T("num", null), T("fragil", null)]],
    [5, '// Filas: paso (texto, en orden), tipo ("total" o "paso"), inicio y fin (pesos; en un paso, dónde empieza y acaba la barra; en un total solo cuenta fin)', [T("paso", "texto"), T("tipo", null), T("inicio", null), T("fin", null)]],
    [6, "// Filas: anio (número; dos ediciones), serie (texto: Mujeres u Hombres), valor (porcentaje); una fila por serie y año", [T("anio", "número"), T("serie", "texto"), T("valor", null)]],
    [7, "// Filas: id (clave de la entidad), nombre (texto), valor (porcentaje o null), geometry (GeoJSON como texto); una fila por entidad", [T("id", null), T("nombre", "texto"), T("valor", null), T("geometry", "GeoJSON como texto")]],
    [8, "// Filas: fila (texto: la categoría), serie (uno de los dos grupos), valor (porcentaje); dos filas por categoría", [T("fila", "texto"), T("serie", null), T("valor", null)]],
    [9, "// Filas: origen (texto), destino (texto), personas (número, o null en la diagonal); una fila por par origen-destino", [T("origen", "texto"), T("destino", "texto"), T("personas", "número")]],
    [10, "// Filas: entidad (texto), anio (número), lugar (1 = primer lugar); una fila por entidad y año", [T("entidad", "texto"), T("anio", "número"), T("lugar", null)]],
    [11, "// Filas: entidad (texto), region (texto), x (hogares con internet, %), y (años de escolaridad); una fila por entidad", [T("entidad", "texto"), T("region", "texto"), T("x", null), T("y", null)]],
    [12, "// Filas: nombre (entidad), valor (porcentaje estimado), ee (error estándar, en puntos), num (población)", [T("nombre", null), T("valor", null), T("ee", null), T("num", null)]],
    [13, "// Filas: product (texto), price (número), region (texto); una fila por …", [T("product", "texto"), T("price", "número"), T("region", "texto")]],
    [14, '// Filas: "mes de venta" (fecha), "ventas, netas" (número); una fila por mes', [T("mes de venta", "fecha"), T("ventas, netas", "número")]],
    [15, "// Filas: cve_ent, entidad, valor", [T("cve_ent", null), T("entidad", null), T("valor", null)]],
    [16, "// Filas: activo (si/no), monto (numero), alta (Fecha)", [T("activo", "sí/no"), T("monto", "número"), T("alta", "fecha")]],
    [17, "//filas:entidad(TEXTO)", [T("entidad", "texto")]],
    [18, "// Filas:", []],
    [19, "// Filas: una fila por entidad", []],
    [20, "// Filas esperadas: 32", null],
    [21, "// Filas: cve (texto, clave de 2 dígitos), geometry (texto, GeoJSON)", [T("cve", "texto"), T("geometry", "texto")]],
    [22, "// Filas: punto (STRUCT(x DOUBLE, y DOUBLE)), etiqueta (texto)", [T("punto", null), T("etiqueta", "texto")]],
    [23, "// Filas: a (texto), a (número)", [T("a", "texto")]],
    [24, "// Filas: a (texto, b (número)", [T("a", "texto")]],
    [25, "const x = 1\n// Filas: a (texto)", null],
    [26, "// Filas: a (texto) y b (número)", [T("a", "texto"), T("b", "número")]],
    [27, "// Filas: x (número) // comentario", [T("x", "número")]],
    [28, "// Filas: d (date), p (DOUBLE), n (VARCHAR), dur (INTERVAL), q (real)", [T("d", "fecha"), T("p", "número"), T("n", "texto"), T("dur", null), T("q", "número")]],
    [29, "// Filas: inicio y fin", [T("inicio", null), T("fin", null)]],
  ];

  it.each(rows)("row %i", (_n, code, expected) => {
    expect(readCodeHeader(code).filas).toEqual(expected);
  });
});

describe("readCodeHeader — extra header cases", () => {
  it("reads a key after a one-line block comment", () => {
    expect(readCodeHeader("/* nota */\n// Filas: a (texto)").filas).toEqual([T("a", "texto")]);
  });

  it("does not read a key inside a block comment", () => {
    expect(readCodeHeader("/*\n// Filas: a (texto)\n*/").filas).toBeNull();
  });

  it("skips blank lines before the header", () => {
    expect(readCodeHeader("\n\n   \n// Filas: a (texto)\nPlot.plot({})").filas).toEqual([T("a", "texto")]);
  });

  it("keeps the first Filas line", () => {
    expect(readCodeHeader("// Filas: a (texto)\n// Filas: b (texto)").filas).toEqual([T("a", "texto")]);
  });

  it("parses \\r\\n line ends like \\n", () => {
    const lf = "// Forma: Barras\n// Filas: a (texto), b (número)\nPlot.plot({})";
    expect(readCodeHeader(lf.replace(/\n/g, "\r\n"))).toEqual(readCodeHeader(lf));
    expect(readCodeHeader(lf.replace(/\n/g, "\r\n")).filas).toEqual([T("a", "texto"), T("b", "número")]);
  });

  it("recognises keys case-insensitively and stores them canonically", () => {
    expect(readCodeHeader("// FORMA: Barras").keys.Forma).toBe("Barras");
  });

  it("keeps the SQL value whole (a :: cast is not a key separator)", () => {
    expect(readCodeHeader("// SQL: SELECT a::INT FROM input").keys.SQL).toBe("SELECT a::INT FROM input");
  });

  it("reads all seven keys, first line wins", () => {
    const code = [
      "// Forma: Barras",
      "// Pregunta: ¿Cuál?",
      "// Filas: a (texto)",
      "// Tablas: estados + indicador",
      "// SQL: SELECT a FROM input",
      "// Ajustar: el dominio",
      "// No: conteos",
      "// Forma: Otra",
      "Plot.plot({})",
    ].join("\n");
    expect(readCodeHeader(code).keys).toEqual({ Forma: "Barras", Pregunta: "¿Cuál?", Filas: "a (texto)", Tablas: "estados + indicador", SQL: "SELECT a FROM input", Ajustar: "el dominio", No: "conteos" });
  });

  it("reads the seven keys in any order (lead's amendment: «Tablas»)", () => {
    const code = [
      "// No: conteos",
      "// Tablas: estados + indicador, unidas por cve_ent con «Unir tablas»",
      "// SQL: SELECT a FROM input",
      "// Filas: a (texto)",
      "// Ajustar: el dominio",
      "// Pregunta: ¿Cuál?",
      "// Forma: Barras",
      "Plot.plot({})",
    ].join("\n");
    expect(readCodeHeader(code)).toEqual({
      keys: {
        Forma: "Barras",
        Pregunta: "¿Cuál?",
        Filas: "a (texto)",
        Tablas: "estados + indicador, unidas por cve_ent con «Unir tablas»",
        SQL: "SELECT a FROM input",
        Ajustar: "el dominio",
        No: "conteos",
      },
      filas: [T("a", "texto")],
    });
  });

  it("recognises «tablas» in lower case and stores it as «Tablas», value kept as free text", () => {
    expect(readCodeHeader("//tablas:  indicador (una sola) ; sin unir\nx()").keys).toEqual({ Tablas: "indicador (una sola) ; sin unir" });
  });

  it("keeps the first «Tablas» line and ignores a second one", () => {
    expect(readCodeHeader("// Tablas: indicador\n// Filas: a (texto)\n// Tablas: estados\nx()").keys.Tablas).toBe("indicador");
  });

  it("does not read «Tablas» as part of another key nor a longer word as «Tablas»", () => {
    expect(readCodeHeader("// Tablas esperadas: 2\nx()").keys).toEqual({});
    expect(readCodeHeader("// Tablasx: a\nx()").keys).toEqual({});
  });

  it("does not read lines that are not keys", () => {
    expect(readCodeHeader("/// Filas: a (texto)").filas).toBeNull();
    expect(readCodeHeader("// Nota: algo\n// Filas: a (texto)").filas).toEqual([T("a", "texto")]);
    expect(readCodeHeader("/*\n * Filas: a (texto)\n */").filas).toBeNull();
  });

  it("returns no keys and filas null for empty code", () => {
    expect(readCodeHeader("")).toEqual({ keys: {}, filas: null });
  });
});

describe("parseFilas", () => {
  it("keeps a quoted name that contains //", () => {
    expect(parseFilas('"a // b" (texto)')).toEqual([T("a // b", "texto")]);
  });

  it("keeps a // that follows a colon inside the description", () => {
    expect(parseFilas("x (ver http://x)")).toEqual([T("x", null)]);
  });

  it("ignores an item whose quoted name is not valid JSON", () => {
    expect(parseFilas('"a\\q" (texto), b (texto)')).toEqual([T("b", "texto")]);
  });
});

describe("codeTypeOf", () => {
  it.each(["INTEGER", "BIGINT", "HUGEINT", "UINTEGER", "DOUBLE", "DOUBLE PRECISION", "DECIMAL(10,2)", "double"])("%s → número", (type) => {
    expect(codeTypeOf({ name: "v", type })).toBe("número");
  });

  it.each(["VARCHAR", "VARCHAR(20)", "TEXT", "UUID", "varchar"])("%s → texto", (type) => {
    expect(codeTypeOf({ name: "v", type })).toBe("texto");
  });

  it("text named geometry or GeoJSON (any case), or with role geometry → GeoJSON como texto", () => {
    expect(codeTypeOf({ name: "geometry", type: "VARCHAR" })).toBe("GeoJSON como texto");
    expect(codeTypeOf({ name: "GeoJSON", type: "VARCHAR" })).toBe("GeoJSON como texto");
    expect(codeTypeOf({ name: "geojson", type: "VARCHAR" })).toBe("GeoJSON como texto");
    expect(codeTypeOf({ name: "shape", type: "VARCHAR", role: "geometry" })).toBe("GeoJSON como texto");
  });

  it.each(["DATE", "TIMESTAMP", "TIMESTAMP WITH TIME ZONE", "date"])("%s → fecha", (type) => {
    expect(codeTypeOf({ name: "v", type })).toBe("fecha");
  });

  it("BOOLEAN → sí/no", () => {
    expect(codeTypeOf({ name: "v", type: "BOOLEAN" })).toBe("sí/no");
  });

  it.each(["INTERVAL", "TIME", "BLOB", "VARCHAR[]", "STRUCT(a INTEGER)", ""])("%j → null", (type) => {
    expect(codeTypeOf({ name: "v", type })).toBeNull();
  });
});

describe("formatHeaderColumnName", () => {
  it("leaves plain identifiers as they are", () => {
    expect(formatHeaderColumnName("entidad")).toBe("entidad");
    expect(formatHeaderColumnName("año")).toBe("año");
  });

  it("quotes names with spaces or signs", () => {
    expect(formatHeaderColumnName("mes de venta")).toBe('"mes de venta"');
    expect(formatHeaderColumnName('a"b')).toBe('"a\\"b"');
  });

  it("writes U+2028 as the six-character escape", () => {
    const out = formatHeaderColumnName("a\u2028b");
    expect(out).toContain("\\u2028");
    expect(out).not.toContain("\u2028");
    expect(formatHeaderColumnName("a\u2029b")).toContain("\\u2029");
    expect(formatHeaderColumnName("a\u2029b")).not.toContain("\u2029");
  });

  it.each(["entidad", "año", "mes de venta", 'a"b', "a\u2028b", "a\u2029b"])("round trip %j", (name) => {
    expect(parseFilas(`${formatHeaderColumnName(name)} (texto)`)[0].name).toBe(name);
  });
});

describe("buildStarterHeader", () => {
  const forma = `// Forma: ${t("charts.catalog.verticalBar.label")}`;
  const grain = t("charts.codeStep.header.starterGrain");

  it("acceptance columns", () => {
    expect(buildStarterHeader([col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")])).toBe(
      `${forma}\n// Filas: product (texto), price (número), region (texto); ${grain}`,
    );
  });

  it("no columns: the body's fallback names", () => {
    expect(buildStarterHeader([])).toBe(`${forma}\n// Filas: categoria (texto), valor (número); ${grain}`);
  });

  it("quotes names that need it", () => {
    expect(buildStarterHeader([col('a"b', "VARCHAR"), col("x", "VARCHAR"), col("avg_price", "DOUBLE")])).toBe(
      `${forma}\n// Filas: "a\\"b" (texto), x (texto), avg_price (número); ${grain}`,
    );
  });

  it("maps every type and keeps unmapped raw names", () => {
    const columns = [col("cve_ent", "INTEGER"), col("entidad", "VARCHAR"), col("geometry", "VARCHAR"), col("creado", "TIMESTAMP"), col("activo", "BOOLEAN"), col("dur", "INTERVAL")];
    expect(buildStarterHeader(columns)).toBe(
      `${forma}\n// Filas: cve_ent (número), entidad (texto), geometry (GeoJSON como texto), creado (fecha), activo (sí/no), dur (INTERVAL); ${grain}`,
    );
  });

  it("prints only Forma and Filas, never «Tablas» nor the other keys (lead's amendment)", () => {
    const header = buildStarterHeader([col("entidad", "VARCHAR"), col("pct", "DOUBLE")]);
    expect(header.split("\n")).toHaveLength(2);
    expect(Object.keys(readCodeHeader(header).keys)).toEqual(["Forma", "Filas"]);
    expect(header).not.toMatch(/tablas/i);
  });

  it("the texts are the catalog's", () => {
    expect(forma).toBe("// Forma: Columnas");
    expect(grain).toBe("una fila por …");
  });
});

describe("findColumnReads", () => {
  const names = (code: string) => findColumnReads(code).map((read) => read.name);

  it("reads properties of arrow and function parameters", () => {
    expect(names("(d) => d.pct")).toEqual(["pct"]);
    expect(names("d => d.pct")).toEqual(["pct"]);
    expect(names("function (d) { return d.pct }")).toEqual(["pct"]);
    expect(names("(d, i) => d.pct + i")).toEqual(["pct"]);
    expect(names("(d) => d?.pct")).toEqual(["pct"]);
    expect(names("(d) => d.pct.toFixed(1)")).toEqual(["pct"]);
  });

  it("does not read method calls", () => {
    expect(names("(d) => d.toFixed(1)")).toEqual([]);
  });

  it("reads only the first property after a parameter", () => {
    expect(names("(f) => f.properties.pct")).toEqual(["properties"]);
  });

  it("reads channel strings", () => {
    expect(names('x: "pct"')).toEqual(["pct"]);
    expect(names("x: 'pct'")).toEqual(["pct"]);
  });

  it("skips a channel string with an escape", () => {
    expect(names('x: "a\\"b"')).toEqual([]);
  });

  it("never reads inside comments, strings or template literals", () => {
    expect(names("// (d) => d.pct\n/* x: \"pct\" */")).toEqual([]);
    expect(names("const s = \"(d) => d.pct\"; const u = 'x: \"pct\"';")).toEqual([]);
    expect(names("const s = `(d) => ${d.pct} x: \"pct\"`;")).toEqual([]);
  });

  it("reads the parameter inside a call of another object", () => {
    expect(names("(d) => Math.max(d.v)")).toEqual(["v"]);
  });

  it("skips reducer and channel names", () => {
    expect(names('Plot.groupX({ y: "count" }, { x: "region" })')).toEqual(["region"]);
    expect(names('sort: { x: "-y" }')).toEqual([]);
    expect(names('Plot.binX({ y: "sum" }, { x: "p25" })')).toEqual([]);
  });

  it("returns reads in code order with their index, first read of each name only", () => {
    const code = 'Plot.dot(datos, { x: "b", y: (d) => d.a, fill: (d) => d.b })';
    const reads = findColumnReads(code);
    expect(reads.map((r) => r.name)).toEqual(["b", "a"]);
    expect(reads[0].index).toBe(code.indexOf('x: "b"'));
    expect(reads[1].index).toBe(code.indexOf("d.a"));
  });

  it("is fast on long code with many parameters (one pass, not one scan per parameter)", () => {
    const parts: string[] = [];
    for (let i = 0; i < 3000; i += 1) parts.push(`(p${i}) => p${i}.v${i % 50};`);
    const code = parts.join("\n").padEnd(90000, " ");
    expect(code.length).toBeGreaterThanOrEqual(90000);
    const start = performance.now();
    const reads = findColumnReads(code);
    const elapsed = performance.now() - start;
    expect(reads.length).toBe(50);
    expect(elapsed).toBeLessThan(500);
  });
});

describe("checkCodeHeader — what it must never flag (§3.5)", () => {
  const MISSING: CodeHeaderNote[] = [{ kind: "missing-filas" }];

  it("F1 code without header → exactly one missing-filas note", () => {
    expect(checkCodeHeader('Plot.plot({ marks: [Plot.barY(datos, { x: "a", y: "b" })] })', [col("a", "VARCHAR"), col("b", "DOUBLE")])).toEqual(MISSING);
  });

  it("F2 the old starter text → exactly one missing-filas note", () => {
    const old = buildCodeStepStarter([col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")], [{ product: "Laptop", price: 10, region: "Norte" }, { product: "Mouse", price: 20, region: "Sur" }]);
    expect(old.startsWith(`// ${t("charts.codeStep.starterLine1")}\n// ${t("charts.codeStep.starterLine2")}\n`)).toBe(true);
    expect(checkCodeHeader(old, [col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")])).toEqual(MISSING);
  });

  it("F3 bracket reads and quoted names", () => {
    expect(checkCodeHeader('// Filas: "mes de venta" (fecha)\ndatos.map((d) => d["mes de venta"])', [col("mes de venta", "DATE")])).toEqual([]);
  });

  it("F4 destructuring and nested properties are not reads", () => {
    const code = [
      "// Filas: entidad (texto), geometry (GeoJSON como texto)",
      "const zonas = datos.map(({ geometry, ...d }) => ({ properties: d, geometry: JSON.parse(geometry) }));",
      "Plot.plot({ marks: [Plot.geo(zonas, { title: (f) => f.properties.entidad })] })",
    ].join("\n");
    expect(checkCodeHeader(code, [col("entidad", "VARCHAR"), col("geometry", "VARCHAR"), col("cve_ent", "INTEGER")])).toEqual([]);
  });

  it("F5 computed names are not columns", () => {
    const code = '// Filas: pct (número)\nconst filas = datos.map((d) => ({ ...d, tasa: d.pct / 100 }));\nPlot.barY(filas, { y: "tasa" })';
    expect(checkCodeHeader(code, [col("pct", "DOUBLE")])).toEqual([]);
  });

  it("F6 method calls and non-parameter objects are not reads", () => {
    const code = "// Filas: a (texto)\nconst f = (d) => d.toFixed(1);\nconst m = Math.max(1, 2);\nconst c = T.rojo;\nconst n = datos.length;";
    const columns = [col("a", "VARCHAR"), col("toFixed", "DOUBLE"), col("max", "DOUBLE"), col("rojo", "VARCHAR"), col("length", "DOUBLE")];
    expect(checkCodeHeader(code, columns)).toEqual([]);
  });

  it("F7 fill colours, label and title are not column reads", () => {
    const code = '// Filas: a (texto)\nPlot.plot({ title: "price", y: { label: "price" }, marks: [Plot.barY(datos, { x: "a", fill: "#14b8a6" })] })';
    expect(checkCodeHeader(code, [col("a", "VARCHAR"), col("price", "DOUBLE")])).toEqual([]);
  });

  it("F8 strings and comments that mention a column", () => {
    const code = "// Filas: a (texto)\nconst s = \"(d) => d.price\";\n// x: \"price\" and (d) => d.price\nconst u = 'x: \"price\"';\nPlot.plot({})";
    expect(checkCodeHeader(code, [col("a", "VARCHAR"), col("price", "DOUBLE")])).toEqual([]);
  });

  describe("F10 the new starter with its own columns", () => {
    const cases: Array<[string, ColumnInfo[], Record<string, unknown>[]]> = [
      ["acceptance columns with rows", [col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")], [{ product: "Laptop", price: 10, region: "Norte" }, { product: "Mouse", price: 20, region: "Sur" }]],
      ["acceptance columns without rows", [col("product", "VARCHAR"), col("price", "DOUBLE"), col("region", "VARCHAR")], []],
      ["no columns and no rows", [], []],
      ["quoted names", [col('a"b', "VARCHAR"), col("x", "VARCHAR"), col("avg_price", "DOUBLE")], []],
      ["every type", [col("cve_ent", "INTEGER"), col("entidad", "VARCHAR"), col("geometry", "VARCHAR"), col("creado", "TIMESTAMP"), col("activo", "BOOLEAN"), col("dur", "INTERVAL")], []],
    ];
    it.each(cases)("%s", (_label, columns, rows) => {
      const body = buildCodeStepStarter(columns, rows);
      expect(body).not.toBe("");
      expect(checkCodeHeader(`${buildStarterHeader(columns)}\n${body}`, columns)).toEqual([]);
    });
  });

  it("F11 recipe Filas lines (rows 2-12) against matching DuckDB types → no type-mismatch", () => {
    const lines = [
      "// Filas: grupo (texto), min, q1, mediana, q3, max (horas); una fila por grupo",
      "// Filas: grupo (texto), categoria (Estudia, Trabaja o Ninguna), valor (% del grupo; cada grupo suma 100)",
      "// Filas: grupo (texto, en el orden en que se dibuja), valor (número), num (población), fragil (verdadero si el dato es poco preciso)",
      '// Filas: paso (texto, en orden), tipo ("total" o "paso"), inicio y fin (pesos; en un paso, dónde empieza y acaba la barra; en un total solo cuenta fin)',
      "// Filas: anio (número; dos ediciones), serie (texto: Mujeres u Hombres), valor (porcentaje); una fila por serie y año",
      "// Filas: id (clave de la entidad), nombre (texto), valor (porcentaje o null), geometry (GeoJSON como texto); una fila por entidad",
      "// Filas: fila (texto: la categoría), serie (uno de los dos grupos), valor (porcentaje); dos filas por categoría",
      "// Filas: origen (texto), destino (texto), personas (número, o null en la diagonal); una fila por par origen-destino",
      "// Filas: entidad (texto), anio (número), lugar (1 = primer lugar); una fila por entidad y año",
      "// Filas: entidad (texto), region (texto), x (hogares con internet, %), y (años de escolaridad); una fila por entidad",
      "// Filas: nombre (entidad), valor (porcentaje estimado), ee (error estándar, en puntos), num (población)",
    ];
    const duck: Record<string, string> = { texto: "VARCHAR", número: "DOUBLE", fecha: "DATE", "sí/no": "BOOLEAN", "GeoJSON como texto": "VARCHAR" };
    for (const line of lines) {
      const filas = readCodeHeader(line).filas ?? [];
      expect(filas.length).toBeGreaterThan(0);
      const columns = filas.map((f) => col(f.name, f.declaredType ? duck[f.declaredType] : f.name === "fragil" ? "BOOLEAN" : "DOUBLE"));
      const notes = checkCodeHeader(`${line}\nPlot.plot({})`, columns);
      expect(notes.filter((n) => n.kind === "type-mismatch")).toEqual([]);
    }
  });

  it("F12 texto and GeoJSON como texto are compatible both ways", () => {
    expect(checkCodeHeader("// Filas: geometry (texto)\nPlot.plot({})", [col("geometry", "VARCHAR")])).toEqual([]);
    expect(checkCodeHeader("// Filas: shape (GeoJSON como texto)\nPlot.plot({})", [col("shape", "VARCHAR")])).toEqual([]);
  });

  it("F13 no columns to compare with → no notes", () => {
    expect(checkCodeHeader("// Filas: a (texto)\n(d) => d.b", [])).toEqual([]);
  });

  it("F14 reducer and channel names are never columns", () => {
    const code = '// Filas: region (texto)\nPlot.plot({ marks: [Plot.barY(datos, Plot.groupX({ y: "count" }, { x: "region", sort: { x: "-y" } }))] })';
    expect(checkCodeHeader(code, [col("count", "BIGINT"), col("region", "VARCHAR")])).toEqual([]);
  });

  it("F15 a trailing comment is not part of the list", () => {
    expect(checkCodeHeader("// Filas: x (número) // comentario\nPlot.plot({})", [col("x", "DOUBLE")])).toEqual([]);
  });

  it("F16 the read heuristic is skipped above MAX_READ_SCAN_CHARS", () => {
    const base = "// Filas: a (texto)\n(d) => d.b\n// ";
    const padded = (length: number) => base + "x".repeat(length - base.length);
    const columns = [col("a", "VARCHAR"), col("b", "VARCHAR")];
    expect(MAX_READ_SCAN_CHARS).toBe(60000);
    expect(padded(60001)).toHaveLength(60001);
    expect(checkCodeHeader(padded(60001), columns)).toEqual([]);
    expect(padded(60000)).toHaveLength(60000);
    expect(checkCodeHeader(padded(60000), columns)).toEqual([{ kind: "undeclared-column", column: "b" }]);
  });

  it.each([
    ["function and blanks", `function${" ".repeat(60000 - 9)}x`],
    ["open parentheses", "(".repeat(60000)],
    ["arrows", "a=>".repeat(20000)],
    ["arrow lists", "(a)=>".repeat(12000)],
    ["reads", "d.x ".repeat(15000)],
    ["channel strings", 'x:"'.repeat(20000)],
    ["declarations", "const a = 1, ".repeat(4615)],
    ["a line comment after code", `x // ${"a: 1, ".repeat(9999)}`],
  ])("the reads and the text checks of 60,000 characters of %s take less than 50 ms", (_name, text) => {
    const code = text.slice(0, 60000);
    const start = performance.now();
    findColumnReads(code);
    checkCodeText(code);
    expect(performance.now() - start).toBeLessThan(50);
  });
});

describe("checkCodeHeader — «Tablas» is never checked (lead's amendment)", () => {
  const columns = [col("entidad", "VARCHAR"), col("pct", "DOUBLE")];

  it("a «Tablas» line that names tables or columns not in the step gives no note", () => {
    const code = '// Tablas: estados + indicador, unidas por cve_ent con «Unir tablas»\n// Filas: entidad (texto), pct (número)\nPlot.plot({ marks: [Plot.barX(datos, { x: "pct", y: "entidad" })] })';
    expect(checkCodeHeader(code, columns)).toEqual([]);
  });

  it("a «Tablas» line does not stand in for «Filas»: still only the missing-filas note", () => {
    expect(checkCodeHeader("// Tablas: indicador\nPlot.plot({})", columns)).toEqual([{ kind: "missing-filas" }]);
  });
});

describe("checkCodeHeader — true positives", () => {
  it("unknown column without suggestion", () => {
    expect(checkCodeHeader("// Filas: entidad (texto), valro (número)\nPlot.plot({})", [col("entidad", "VARCHAR"), col("valor", "DOUBLE")])).toEqual([{ kind: "unknown-column", column: "valro" }]);
  });

  it("unknown column with a case-insensitive suggestion", () => {
    expect(checkCodeHeader("// Filas: Entidad (texto)\nPlot.plot({})", [col("entidad", "VARCHAR")])).toEqual([{ kind: "unknown-column", column: "Entidad", suggestion: "entidad" }]);
  });

  it("type mismatch: texto declared, número actual", () => {
    expect(checkCodeHeader("// Filas: price (texto)\nPlot.plot({})", [col("price", "DOUBLE")])).toEqual([{ kind: "type-mismatch", column: "price", declared: "texto", actual: "número" }]);
  });

  it("type mismatch: fecha declared, texto actual", () => {
    expect(checkCodeHeader("// Filas: fecha (fecha)\nPlot.plot({})", [col("fecha", "VARCHAR")])).toEqual([{ kind: "type-mismatch", column: "fecha", declared: "fecha", actual: "texto" }]);
  });

  it("undeclared column read through a channel string", () => {
    expect(checkCodeHeader('// Filas: product (texto)\nPlot.barY(datos, { x: "product", y: "price" })', [col("product", "VARCHAR"), col("price", "DOUBLE")])).toEqual([{ kind: "undeclared-column", column: "price" }]);
  });

  it("undeclared column read through a parameter", () => {
    expect(checkCodeHeader("// Filas: a (texto)\nconst f = (d) => d.region;", [col("a", "VARCHAR"), col("region", "VARCHAR")])).toEqual([{ kind: "undeclared-column", column: "region" }]);
  });

  it("caps at three notes, the first three in header order", () => {
    const notes = checkCodeHeader("// Filas: u1 (texto), u2 (texto), u3 (texto), u4 (texto), u5 (texto)\nPlot.plot({})", [col("a", "VARCHAR")]);
    expect(MAX_HEADER_NOTES).toBe(3);
    expect(notes).toEqual([
      { kind: "unknown-column", column: "u1" },
      { kind: "unknown-column", column: "u2" },
      { kind: "unknown-column", column: "u3" },
    ]);
  });

  it("orders unknown, then mismatch, then undeclared", () => {
    const code = "// Filas: b (texto), zz (texto)\nconst f = (d) => d.c + d.b;";
    expect(checkCodeHeader(code, [col("b", "DOUBLE"), col("c", "VARCHAR")])).toEqual([
      { kind: "unknown-column", column: "zz" },
      { kind: "type-mismatch", column: "b", declared: "texto", actual: "número" },
      { kind: "undeclared-column", column: "c" },
    ]);
  });

  it.each(["// Filas:", "// Filas: una fila por entidad"])("Filas with no column (%j) → exactly missing-filas", (line) => {
    expect(checkCodeHeader(`${line}\n(d) => d.zz`, [col("zz", "VARCHAR")])).toEqual([{ kind: "missing-filas" }]);
  });

  it("a (texto) y b (número) against two VARCHAR columns → mismatch on b", () => {
    expect(checkCodeHeader("// Filas: a (texto) y b (número)\nPlot.plot({})", [col("a", "VARCHAR"), col("b", "VARCHAR")])).toEqual([{ kind: "type-mismatch", column: "b", declared: "número", actual: "texto" }]);
  });

  it("DuckDB name declared: d (DOUBLE) against DATE → mismatch", () => {
    expect(checkCodeHeader("// Filas: d (DOUBLE)\nPlot.plot({})", [col("d", "DATE")])).toEqual([{ kind: "type-mismatch", column: "d", declared: "número", actual: "fecha" }]);
  });
});

describe("describeCodeHeaderNote", () => {
  it("missing-filas", () => {
    expect(describeCodeHeaderNote({ kind: "missing-filas" })).toBe(
      "Puedes escribir al inicio del código la línea «// Filas:» con las columnas que usa la gráfica y su tipo, por ejemplo: // Filas: entidad (texto), valor (número)",
    );
  });

  it("unknown-column without suggestion", () => {
    expect(describeCodeHeaderNote({ kind: "unknown-column", column: "valro" })).toBe("La columna «valro» de «// Filas:» no está en el paso anterior.");
  });

  it("unknown-column with suggestion", () => {
    expect(describeCodeHeaderNote({ kind: "unknown-column", column: "Entidad", suggestion: "entidad" })).toBe(
      "La columna «Entidad» de «// Filas:» no está en el paso anterior; ahí se llama «entidad».",
    );
  });

  it("type-mismatch", () => {
    expect(describeCodeHeaderNote({ kind: "type-mismatch", column: "price", declared: "texto", actual: "número" })).toBe("«price» llega como número, pero «// Filas:» dice texto.");
    expect(describeCodeHeaderNote({ kind: "type-mismatch", column: "g", declared: "número", actual: "GeoJSON como texto" })).toBe("«g» llega como GeoJSON como texto, pero «// Filas:» dice número.");
  });

  it("undeclared-column", () => {
    expect(describeCodeHeaderNote({ kind: "undeclared-column", column: "price" })).toBe("El código lee la columna «price», que no está en «// Filas:».");
  });
});

describe("visibleCodeHeaderNotes (lead's amendment)", () => {
  const notes: CodeHeaderNote[] = [
    { kind: "missing-filas" },
    { kind: "unknown-column", column: "a" },
    { kind: "type-mismatch", column: "b", declared: "texto", actual: "número" },
    { kind: "undeclared-column", column: "c" },
  ];

  it("drops only the missing-filas note when showMissingFilas is false", () => {
    expect(visibleCodeHeaderNotes(notes, false)).toEqual(notes.slice(1));
    expect(visibleCodeHeaderNotes([{ kind: "missing-filas" }], false)).toEqual([]);
  });

  it("returns the notes unchanged when showMissingFilas is true", () => {
    expect(visibleCodeHeaderNotes(notes, true)).toEqual(notes);
  });

  it("defaults to SHOW_MISSING_FILAS_NOTE", () => {
    expect(typeof SHOW_MISSING_FILAS_NOTE).toBe("boolean");
    expect(visibleCodeHeaderNotes(notes)).toEqual(visibleCodeHeaderNotes(notes, SHOW_MISSING_FILAS_NOTE));
  });

  it("does not change its input", () => {
    const copy = notes.slice();
    visibleCodeHeaderNotes(notes, false);
    expect(notes).toEqual(copy);
  });
});

describe("review fixes: cost on hostile lines and hand-written NFD names", () => {
  it("a key line with a long run of spaces is read in linear time (review H1)", () => {
    const code = `// Filas: a${" ".repeat(200000)}b (texto)\nx()`;
    const start = performance.now();
    const header = readCodeHeader(code);
    const elapsed = performance.now() - start;
    expect(header.keys.Filas?.startsWith("a ")).toBe(true);
    expect(header.keys.Filas?.endsWith("b (texto)")).toBe(true);
    expect(elapsed).toBeLessThan(200);
  });

  it("a «Tablas» line with a long run of spaces is read in linear time (the new key in the key expression)", () => {
    const code = `// Tablas: a${" ".repeat(200000)}b\n// Filas: x (texto)\nx()`;
    const start = performance.now();
    const header = readCodeHeader(code);
    const elapsed = performance.now() - start;
    expect(header.keys.Tablas?.startsWith("a ")).toBe(true);
    expect(header.keys.Tablas?.endsWith("b")).toBe(true);
    expect(header.filas).toEqual([T("x", "texto")]);
    expect(elapsed).toBeLessThan(200);
  });

  it("a long run of spaces before the colon of «Tablas» is read in linear time", () => {
    const code = `// tablas${" ".repeat(200000)}: indicador\nx()`;
    const start = performance.now();
    expect(readCodeHeader(code).keys.Tablas).toBe("indicador");
    expect(performance.now() - start).toBeLessThan(200);
  });

  it("a key value keeps exactly what follows the colon (the trimmed line already has no trailing blanks)", () => {
    expect(readCodeHeader("// Forma:   Barras  \t\nx()").keys.Forma).toBe("Barras");
    expect(readCodeHeader("// Forma:\t\nx()").keys.Forma).toBe("");
    expect(readCodeHeader("// SQL: SELECT a ,  b FROM input").keys.SQL).toBe("SELECT a ,  b FROM input");
  });

  it("`function` followed by a long run of blanks is scanned in linear time (review H2)", () => {
    const code = `function${" ".repeat(MAX_READ_SCAN_CHARS)}x`;
    const start = performance.now();
    expect(findColumnReads(code)).toEqual([]);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(50);
  });

  it("function parameters are still collected, with or without a name", () => {
    expect(findColumnReads("function (d) { return d.pct }").map((r) => r.name)).toEqual(["pct"]);
    expect(findColumnReads("function valor(d) { return d.pct }").map((r) => r.name)).toEqual(["pct"]);
    expect(findColumnReads("function\n  valor\n  (d, i) { return d.pct + i }").map((r) => r.name)).toEqual(["pct"]);
  });

  it("a name written in NFD (letter + combining mark) is read as a column (review H3)", () => {
    const nfd = "año"; // «año» typed as n + combining tilde
    expect(readCodeHeader(`// Filas: ${nfd} (número)`).filas).toEqual([{ name: nfd, declaredType: "número" }]);
    expect(parseFilas(`${nfd} (texto) y valor (número)`)).toEqual([
      { name: nfd, declaredType: "texto" },
      { name: "valor", declaredType: "número" },
    ]);
    expect(checkCodeHeader(`// Filas: ${nfd} (número)\nx()`, [{ name: nfd, type: "DOUBLE", nullable: true }])).toEqual([]);
    expect(formatHeaderColumnName(nfd)).toBe(nfd);
    expect(parseFilas(`${formatHeaderColumnName(nfd)} (texto)`)[0].name).toBe(nfd);
  });

  it("the code's reads of an NFD column and NFD row parameters are found (review H3)", () => {
    const nfd = "año";
    expect(findColumnReads(`(d) => d.${nfd}`).map((r) => r.name)).toEqual([nfd]);
    expect(findColumnReads(`(filá) => filá.pct`).map((r) => r.name)).toEqual(["pct"]);
    expect(checkCodeHeader(`// Filas: pct (número)\n(d) => d.${nfd}`, [{ name: "pct", type: "DOUBLE", nullable: true }, { name: nfd, type: "DOUBLE", nullable: true }])).toEqual([
      { kind: "undeclared-column", column: nfd },
    ]);
  });
});

describe("checkCodeText, rule 3: names the step gives are not declared", () => {
  const RUNTIME = fs.readFileSync(path.resolve(process.cwd(), "public/chart-sandbox/runtime.js"), "utf8");

  it("STEP_NAMES is an exact copy of NOMBRES in runtime.js", () => {
    const list = /const NOMBRES = \[([\s\S]*?)\];/.exec(RUNTIME)?.[1] ?? "";
    const names = Array.from(list.matchAll(/"([^"]+)"/g), (m) => m[1]);
    expect(names).toHaveLength(35);
    expect(STEP_NAMES).toEqual(names);
  });

  const reserved = (code: string) => {
    const note = checkCodeText(code).find((n) => n.kind === "reserved-name");
    return note && note.kind === "reserved-name" ? note.names : [];
  };

  it.each([
    ["const rA = 3, dist = 4, ancho = rA + dist + 5", "ancho", 1],
    ["const datos = datos.filter((d) => d.x)", "datos", 1],
    ["const { columnas } = algo", "columnas", 1],
    ["const [w, alto] = [1, 2]", "alto", 1],
    ["function alto() { return 3 }", "alto", 1],
    ["const a = 1,\n  alto = 2", "alto", 2],
    ["let x\nlet height = 3", "height", 2],
    ["const g = (datos) => datos.length", "datos", 1],
    ["function f() { const T = 1; return T }", "T", 1],
    ["chart = {\n  const ancho = 3\n  return ancho\n}", "ancho", 2],
    ["function escala(datos) { return datos }\nreturn Plot.plot({})", "datos", 1],
    ["const a = 1\nclass T {}\nreturn Plot.plot({})", "T", 2],
  ])("marks %j: «%s» on line %i", (code, name, line) => {
    expect(reserved(code)).toEqual([{ name, line }]);
  });

  it.each([
    "function (datos, width, height) { return Plot.plot({ width }) }",
    "(datos, ancho, alto) => Plot.plot({ width: ancho })",
    "function chart(data) { return Plot.plot({}) }",
    "function f(alto) { return alto }",
    "for (const d of datos) {}",
    "Plot.plot({ width, height: height - 80, alto: 3 })",
    'const s = "const datos = 1"\n// const width = 3',
    "const a = 1\nalto = 2",
    "const a = datos\n  .map((d) => d)\nconst width2 = 1",
    "const { a = width } = {}",
    "const sankey = d3.sankey()",
    "const contenedor = document.createElement(\"div\")",
    "const M = 4\nfunction wrap(text, width) { return text }\nreturn Plot.plot({})",
    "const M = 1\nfunction BarChart(data, { width = 640, height = 400 } = {}) { return 1 }\nreturn BarChart(datos)",
    "async function (datos) { return 1 }",
    'svg.attr("class", "eje")\nconst o = { class: 1 }\nconst k = o.class',
    "class Escala { punto() { return 1 } }",
  ])("does not mark %j", (code) => {
    expect(checkCodeText(code)).toEqual([]);
  });

  it("one note lists every name once, at its first declaration", () => {
    expect(checkCodeText("const ancho = 1\nconst datos2 = 2\nconst T = 3\nconst ancho2 = ancho")).toEqual([
      { kind: "reserved-name", names: [{ name: "ancho", line: 1 }, { name: "T", line: 3 }] },
    ]);
  });

  it.each(NESTED_STEP_NAMES.map((fixture) => ({ ...fixture, label: `${fixture.recipe} l. ${fixture.line} ${fixture.name}` })))(
    "approved recipe $label: found inside a function and given no note",
    ({ name, text }) => {
      const code = `function envoltura() {\n${text}\n}`;
      const found = findStepNameDeclarations(code).filter((d) => d.name === name);
      expect(found.length).toBeGreaterThan(0);
      expect(found.every((d) => d.depth > 0)).toBe(true);
      expect(checkCodeText(code)).toEqual([]);
    },
  );

  it("the fixtures hold the 38 nested declarations of 14 approved recipes", () => {
    expect(NESTED_STEP_NAMES).toHaveLength(38);
    expect(new Set(NESTED_STEP_NAMES.map((f) => f.recipe)).size).toBe(14);
  });

  it("deeply nested declarations are read in linear time", () => {
    const unit = "const a = (() => { const b = (() => {";
    const code = unit.repeat(Math.ceil(200000 / unit.length));
    const start = performance.now();
    findStepNameDeclarations(code);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe("checkCodeText, rule 4: code inside a // comment", () => {
  it.each([
    ["const x = {\n  height: Math.max(60, 3), // sin filas margin: 0, marginLeft: 2, style: ESTILO,\n}", 2],
    ["Plot.plot({\n  width, height, // alto del paso style: ESTILO,\n})", 2],
  ])("marks %j on line %i", (code, line) => {
    expect(checkCodeText(code)).toEqual([{ kind: "swallowed-code", line }]);
  });

  it.each([
    "const techo = 3 // tope de y: un poco más que el mayor valor, nunca más de 100",
    'const o = { x: { label: "Edad" }, // orden de los datos: Plot ordenaría el texto\n}',
    "const k = 1 // x: años, y: porcentaje",
    "const k = 1 // x: edad, y: porcentaje",
    "const k = 1 // x: anio, y: pct",
    'const p = { ns: "http://www.w3.org/2000/svg", tag: "rect", fill: T.rojo, }',
    "// style: ESTILO, width: 3,",
    'const u = "http://a.b" // nota',
    "const s = `a // b: 1, c: 2,`",
  ])("does not mark %j", (code) => {
    expect(checkCodeText(code)).toEqual([]);
  });

  it.each(TRAILING_COMMENTS.map((fixture) => ({ ...fixture, label: `${fixture.recipe} l. ${fixture.line}` })))(
    "approved recipe $label: a comment at the end of a line of code gives no note",
    ({ text }) => {
      expect(checkCodeText(text)).toEqual([]);
    },
  );

  it("only the first line is noted, and nothing above the length limit", () => {
    const line = "  width, height, // alto style: ESTILO,";
    expect(checkCodeText(`f({\n${line}\n${line}\n})`)).toEqual([{ kind: "swallowed-code", line: 2 }]);
    const long = `f({\n${line}\n})\n${" ".repeat(MAX_READ_SCAN_CHARS)}`;
    expect(checkCodeText(long)).toEqual([]);
  });

  it("line numbers count \\r\\n as one break", () => {
    expect(checkCodeText("const a = 1\r\nconst alto = 2")).toEqual([{ kind: "reserved-name", names: [{ name: "alto", line: 2 }] }]);
  });
});

describe("the notes of the step together", () => {
  const unknown = (column: string): CodeStepNote => ({ kind: "unknown-column", column });

  it("orders by priority and keeps three: names, unknown columns, a swallowed comment, types, undeclared", () => {
    const notes: CodeStepNote[] = [
      { kind: "undeclared-column", column: "z" },
      { kind: "swallowed-code", line: 4 },
      unknown("a"),
      unknown("b"),
      { kind: "reserved-name", names: [{ name: "ancho", line: 1 }, { name: "datos", line: 2 }] },
    ];
    expect(orderCodeStepNotes(notes).map((n) => n.kind)).toEqual(["reserved-name", "unknown-column", "unknown-column"]);
    expect(orderCodeStepNotes([{ kind: "type-mismatch", column: "a", declared: "texto", actual: "número" }, { kind: "swallowed-code", line: 2 }]).map((n) => n.kind)).toEqual([
      "swallowed-code",
      "type-mismatch",
    ]);
  });

  it("seven unknown columns give three notes, as before", () => {
    const notes = "abcdefg".split("").map(unknown);
    expect(orderCodeStepNotes(notes)).toEqual(notes.slice(0, MAX_HEADER_NOTES));
  });

  it("texts of the new notes", () => {
    expect(describeCodeStepNote({ kind: "reserved-name", names: [{ name: "alto", line: 7 }] })).toBe(
      "La línea 7 declara «alto», un nombre que ya da el paso, y así lo tapa. Usa otro nombre.",
    );
    expect(describeCodeStepNote({ kind: "reserved-name", names: [{ name: "alto", line: 7 }, { name: "datos", line: 9 }] })).toBe(
      "El código declara nombres que ya da el paso, y así los tapa: «alto» (línea 7), «datos» (línea 9). Usa otros nombres.",
    );
    const five = ["a", "b", "c", "d", "e"].map((name, i) => ({ name, line: i + 1 }));
    expect(describeCodeStepNote({ kind: "reserved-name", names: five })).toBe(
      "El código declara nombres que ya da el paso, y así los tapa: «a» (línea 1), «b» (línea 2), «c» (línea 3), y 2 más. Usa otros nombres.",
    );
    expect(describeCodeStepNote({ kind: "swallowed-code", line: 12 })).toBe(
      "En la línea 12 parece haber código dentro de un comentario «//»: si lo es, lo que sigue a «//» en ese renglón no corre.",
    );
    expect(describeCodeStepNote(unknown("x"))).toBe(describeCodeHeaderNote(unknown("x") as CodeHeaderNote));
  });

  it("each note has its own React key", () => {
    expect(codeStepNoteKey(unknown("x"))).toBe("unknown-column:x");
    expect(codeStepNoteKey({ kind: "swallowed-code", line: 3 })).toBe("swallowed-code:3");
    expect(codeStepNoteKey({ kind: "reserved-name", names: [] })).toBe("reserved-name:");
  });
});

describe("the notes from the frame's numbers (rule 2 and problem 7)", () => {
  it("a shrink below 75 % gives a note with the percent rounded down; 75 % and above give none", () => {
    expect(REDUCED_NOTE_BELOW).toBe(0.75);
    expect(frameNotes({ reduction: 0.749 })).toEqual([{ kind: "reduced", percent: 74 }]);
    expect(frameNotes({ reduction: 0.4 })).toEqual([{ kind: "reduced", percent: 40, atMinimum: true }]);
    expect(frameNotes({ reduction: 0.401 })).toEqual([{ kind: "reduced", percent: 40 }]);
    expect(frameNotes({ reduction: 0.75 })).toEqual([]);
    expect(frameNotes({ reduction: 0.78 })).toEqual([]);
    expect(frameNotes({})).toEqual([]);
    expect(frameNotes(null)).toEqual([]);
  });

  it("invalid measures give a note only when there are some, and only while the note is on", () => {
    expect(frameNotes({ invalidMeasures: 0 }, true)).toEqual([]);
    expect(frameNotes({ invalidMeasures: 1 }, true)).toEqual([{ kind: "invalid-measures", count: 1 }]);
    expect(frameNotes({ invalidMeasures: 12 }, true)).toEqual([{ kind: "invalid-measures", count: 12 }]);
    expect(frameNotes({ invalidMeasures: 12 }, false)).toEqual([]);
    expect(frameNotes({ invalidMeasures: 12 })).toEqual(SHOW_INVALID_MEASURES_NOTE ? [{ kind: "invalid-measures", count: 12 }] : []);
  });

  it("texts of the notes of the frame", () => {
    expect(describeCodeStepNote({ kind: "invalid-measures", count: 1 })).toBe(
      "Un elemento del dibujo tiene una medida inválida (NaN, Infinity o negativa). Suele salir de un cálculo sobre una lista vacía o sobre valores vacíos.",
    );
    expect(describeCodeStepNote({ kind: "invalid-measures", count: 12 })).toBe(
      "12 elementos del dibujo tienen medidas inválidas (NaN, Infinity o negativas). Suelen salir de un cálculo sobre una lista vacía o sobre valores vacíos.",
    );
    expect(describeCodeStepNote({ kind: "reduced", percent: 74 })).toBe(
      "La gráfica se redujo a 74 % para caber en el paso y su letra quedó chica. Agranda el paso para verla a su tamaño; si su alto no descuenta título, subtítulo, leyenda y pie, descuéntalos (por ejemplo, height - 80).",
    );
  });

  it("at the minimum shrink the note says it still does not fit, not that it was reduced to fit", () => {
    const text = describeCodeStepNote({ kind: "reduced", percent: 40, atMinimum: true });
    expect(text).toContain("aun así no cabe");
    expect(text).not.toContain("para caber");
    expect(text).toContain("puede verse cortada");
    expect(text).not.toContain("se ve cortada");
  });

  it("the four examples of the contract", () => {
    const kinds = (notes: CodeStepNote[]) => orderCodeStepNotes(notes).map((n) => n.kind);
    // 1. A step name, an unknown column and a chart shrunk to 70 %.
    expect(kinds([{ kind: "reduced", percent: 70 }, { kind: "unknown-column", column: "x" }, { kind: "reserved-name", names: [{ name: "alto", line: 1 }] }])).toEqual([
      "reserved-name",
      "unknown-column",
      "reduced",
    ]);
    // 2. Two names (one note), two unknown columns, a swallowed comment and four NaN.
    const second = orderCodeStepNotes([
      { kind: "unknown-column", column: "a" },
      { kind: "unknown-column", column: "b" },
      { kind: "reserved-name", names: [{ name: "ancho", line: 1 }, { name: "datos", line: 2 }] },
      { kind: "swallowed-code", line: 5 },
      ...frameNotes({ invalidMeasures: 4 }, true),
    ]);
    expect(second.map((n) => n.kind)).toEqual(["reserved-name", "invalid-measures", "unknown-column"]);
    expect(second[2]).toEqual({ kind: "unknown-column", column: "a" });
    // 3. Seven unknown columns: three notes.
    expect(orderCodeStepNotes("abcdefg".split("").map((column) => ({ kind: "unknown-column" as const, column })))).toHaveLength(3);
    // 4. A chart shrunk to 82 % and nothing else: no note.
    expect(orderCodeStepNotes(frameNotes({ reduction: 0.82 }))).toEqual([]);
  });
});
