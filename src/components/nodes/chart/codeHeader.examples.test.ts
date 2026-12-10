import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { t } from "@/i18n";
import { charts } from "@/i18n/es/charts";
import { getInputPortCount, getInputPortOffsetPercent, resolveTargetInputIndex } from "@/lib/inputPorts";
import { getUpstreamNodes } from "@/engine/dag";
import type { ColumnInfo } from "@/types/nodes";
import { installChartSandbox, type ChartSandbox } from "@/test/chartSandboxRuntime";
import { installJsdomStubs } from "./goldens/jsdomStubs";
import { checkCodeHeader, checkCodeText, readCodeHeader } from "./codeHeader";
import { buildCodeStepStarterWithHeader } from "./CodeChartStep";

/**
 * The three examples of the published standard (docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md, section 4) follow the
 * standard themselves: each has a «Filas» line, the checker gives no note against the columns it declares, and each
 * draws in the chart sandbox runtime the equivalence suites use.
 */
const DOC = fs.readFileSync(path.resolve(process.cwd(), "docs/ESTANDAR-GRAFICAS-DESDE-CODIGO.md"), "utf8");
const BLOCKS = Array.from(DOC.matchAll(/```js\n([\s\S]*?)\n```/g), (match) => match[1]);

const SIZE = { width: 640, height: 400 };

const column = (name: string, type: string): ColumnInfo => ({ name, type, nullable: true });

const TABLE_COLUMNS: ColumnInfo[] = [column("entidad", "VARCHAR"), column("pct", "DOUBLE")];
const TABLE_ROWS: Record<string, unknown>[] = [
  { entidad: "Aguascalientes", pct: 45.1 },
  { entidad: "Morelos", pct: 24.9 },
  { entidad: "Zacatecas", pct: 61.3 },
];

const square = (shift: number) =>
  JSON.stringify({
    type: "Polygon",
    coordinates: [[[-100 + shift, 20], [-100 + shift, 21], [-99 + shift, 21], [-99 + shift, 20], [-100 + shift, 20]]],
  });
const MAP_COLUMNS: ColumnInfo[] = [
  column("cve_ent", "INTEGER"),
  column("entidad", "VARCHAR"),
  column("pct", "DOUBLE"),
  column("geometry", "VARCHAR"),
];
const MAP_ROWS: Record<string, unknown>[] = [
  { cve_ent: 1, entidad: "Aguascalientes", pct: 45.1, geometry: square(0) },
  { cve_ent: 2, entidad: "Baja California", pct: null, geometry: square(2) },
];

const EXAMPLES = [
  { name: "barras con Plot", columns: TABLE_COLUMNS, rows: TABLE_ROWS, title: "Porcentaje por entidad de la región Sur-Sureste" },
  { name: "coropleta", columns: MAP_COLUMNS, rows: MAP_ROWS, title: "Porcentaje por entidad" },
  { name: "figura con d3", columns: TABLE_COLUMNS, rows: TABLE_ROWS, title: "Las diez entidades con el porcentaje más alto" },
];

describe("the examples of the published standard", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  it("the document has exactly three js blocks", () => {
    expect(BLOCKS).toHaveLength(3);
  });

  describe.each(EXAMPLES.map((example, index) => ({ ...example, index })))("example $index: $name", ({ index, columns, rows, title }) => {
    it("has a «Filas» line in its header", () => {
      expect(readCodeHeader(BLOCKS[index] ?? "").filas).not.toBeNull();
    });

    it("gives no note against the columns it declares", () => {
      expect(checkCodeHeader(BLOCKS[index] ?? "", columns)).toEqual([]);
    });

    it("draws in the sandbox runtime", async () => {
      const block = BLOCKS[index] ?? "";
      const restore = installJsdomStubs(SIZE);
      try {
        const { answer, html } = await sandbox.draw({
          codigo: block,
          datos: rows,
          columnas: columns.map(({ name, type }) => ({ name, type })),
          totalFilas: rows.length,
          size: SIZE,
        });
        expect(answer).toMatchObject({ tipo: "dibujada" });
        expect(html).toContain("<svg");
        expect(html).toContain(title);
      } finally {
        restore();
      }
    });
  });
});

describe("example 1 (bars) stays legible with one bar per entity", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  it("with the 32 entities and the step's default height, each bar gets at least 18 px", async () => {
    const size = { width: 640, height: 279 };
    const rows = Array.from({ length: 32 }, (_, i) => ({ entidad: `Entidad ${i + 1}`, pct: 90 - i * 2 }));
    const restore = installJsdomStubs(size);
    try {
      const { answer, html } = await sandbox.draw({
        codigo: BLOCKS[0] ?? "",
        datos: rows,
        columnas: TABLE_COLUMNS.map(({ name, type }) => ({ name, type })),
        totalFilas: rows.length,
        size,
      });
      expect(answer).toMatchObject({ tipo: "dibujada" });
      const svgHeight = Number(/<svg[^>]*\sheight="(\d+(?:\.\d+)?)"/.exec(html)?.[1]);
      expect(svgHeight).toBeGreaterThanOrEqual(18 * rows.length);
    } finally {
      restore();
    }
  });

  it("with the 8 states of one region and the step's default height, the rows do not make it taller than the step", async () => {
    const size = { width: 640, height: 279 };
    const rows = Array.from({ length: 8 }, (_, i) => ({ entidad: `Entidad ${i + 1}`, pct: 60 - i * 5 }));
    const restore = installJsdomStubs(size);
    try {
      const { answer, html } = await sandbox.draw({
        codigo: BLOCKS[0] ?? "",
        datos: rows,
        columnas: TABLE_COLUMNS.map(({ name, type }) => ({ name, type })),
        totalFilas: rows.length,
        size,
      });
      expect(answer).toMatchObject({ tipo: "dibujada" });
      const svgHeight = Number(/<svg[^>]*\sheight="(\d+(?:\.\d+)?)"/.exec(html)?.[1]);
      expect(svgHeight).toBeGreaterThanOrEqual(18 * rows.length);
      expect(svgHeight).toBeLessThanOrEqual(size.height);
    } finally {
      restore();
    }
  });

  it("keeps one region (8 states, not 32): its query, question, title and subtitle say Sur-Sureste", () => {
    const block = BLOCKS[0] ?? "";
    expect(readCodeHeader(block).keys.SQL).toBe(
      "SELECT entidad, pct FROM input WHERE anio = 2020 AND sexo = 'Total' AND region = 'Sur-Sureste' AND pct IS NOT NULL ORDER BY pct DESC",
    );
    expect(readCodeHeader(block).keys.Pregunta).toContain("región Sur-Sureste");
    expect(block).toContain('title: titulo("Porcentaje por entidad de la región Sur-Sureste")');
    expect(block).toMatch(/subtitle: subtitulo\("Región Sur-Sureste · /);
  });

  it("§3 gives the bar formula that the example uses: the step's height minus the texts, at least 18 px per row", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("`height: Math.max(height - 80, 18 * datos.length + 40)`");
    expect(BLOCKS[0]).toContain("height: Math.max(height - 80, 18 * datos.length + 40),");
  });

  it("§3 says the frame shrinks a tall chart only down to 40 % (runtime.js REDUCCION_MINIMA) and the rest scrolls", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("pero no a menos del 40 % de su tamaño");
    expect(flat).toContain("el resto se ve desplazándose dentro del paso");
    expect(flat).not.toContain("se reduce entera para caber,");
  });

  it("§2 says when a third join repeats <nombre>_right: the left already has both <nombre> and <nombre>_right (join.ts renames only a name the left has)", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("Si la izquierda ya trae `<nombre>` y `<nombre>_right` y la derecha trae otra `<nombre>`");
  });
});

/**
 * What the standard and the help say about the steps must be something a person can do on the canvas and true of
 * the frame (review of 2026-12-08: H1, H3, H4 of the step's review).
 */
describe("the standard and the help describe what the canvas and the frame really do", () => {
  const help = (key: "ruleInput") => t(`charts.codeStep.help.${key}`);

  it("a «Consulta SQL» has one input on the canvas, so no example or rule asks for two (input1/input2)", () => {
    expect(getInputPortCount("sql")).toBe(1);
    expect(getInputPortCount("join")).toBe(2);
    for (const block of BLOCKS) {
      const sql = readCodeHeader(block).keys.SQL ?? "";
      expect(sql).toMatch(/\binput\b/);
      expect(sql).not.toMatch(/\binput\d/);
    }
    expect(DOC).not.toMatch(/input[12]/);
    expect(DOC).not.toMatch(/conecta las dos a una «Consulta SQL»/);
    expect(DOC).toContain("«Unir tablas»");
    expect(help("ruleInput")).not.toMatch(/Une[^.;]*«Consulta SQL»/);
    expect(help("ruleInput")).toContain("«Unir tablas»");
  });

  it("the row limit: a JavaScript step hands over every row it produces but also receives at most 250, so it is no way around the limit", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(DOC).not.toContain("si viene de una consulta");
    expect(flat).not.toContain("salvo después de un paso JavaScript");
    expect(flat).toContain("Este paso recibe **un solo paso anterior** y como máximo **250 filas** (el paso te avisa cuando recibe menos de las que hay).");
    expect(flat).toContain(
      "Un paso JavaScript entrega todas las filas que produce, pero él también recibe como máximo 250 filas de su paso anterior: no sirve para pasar más de 250 filas de una tabla.",
    );
    expect(help("ruleInput")).toBe(
      "Este paso recibe un solo paso anterior y hasta 250 filas. Une dos tablas antes con «Unir tablas»; agrupa y filtra en una «Consulta SQL».",
    );
    expect(help("ruleInput")).not.toContain("JavaScript");
  });

  it("§2 names one way for charts with many marks (one JSON text cell per group), and says it is not the normal way", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("Solo para gráficas que necesitan muchas marcas, y no como forma normal:");
    expect(flat).toContain("una fila por estado con sus municipios como texto JSON");
    expect(flat).toContain("léela en el código con `JSON.parse`");
  });

  it("§2 states the names after «Unir tablas»: the right join column is dropped and a repeated name arrives as <nombre>_right", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("`<nombre>_right`");
    expect(flat).toContain("sin su columna de unión");
    expect(flat).toContain("la de la primera unión queda sin sufijo y la de la segunda llega con `_right`");
  });

  it("§2 says when two joins of the same table give a suffix-free first copy, and warns that a third name clash repeats <nombre>_right (join.ts never checks it)", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).not.toContain("Si unes dos veces la misma tabla, la de la primera unión");
    expect(flat).toContain("Si unes dos veces la misma tabla a una que no comparte nombres de columna con ella");
    expect(flat).toContain("el nombre `<nombre>_right` se repite: quita antes esa columna de la derecha con una «Consulta SQL»");
  });

  it("§2 says a «Consulta SQL» may name other tables of the account, and «Unir tablas» stays the house way", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("Una «Consulta SQL» también puede nombrar, además de `input`, otras tablas de tu cuenta");
    expect(flat).toContain("`estados_1`");
    expect(flat).toContain("la misma tabla dos veces");
    expect(flat).toContain("depende de ese nombre de tabla");
    expect(flat).toContain("la forma de la casa sigue siendo «Unir tablas»");
  });

  it("fetch exists in the frame but cannot connect: the standard says there is no network", () => {
    expect(DOC).not.toMatch(/no existen[^.:]*`fetch`/);
    expect(DOC).toContain("no hay red");
  });

  it("the left table of «Unir tablas» is the one on the upper input (input 1), whether the connection is dropped on the step or on a port", () => {
    // The upper input is input index 0, and its tooltip says «entrada 1».
    expect(getInputPortOffsetPercent(2, 0)).toBeLessThan(getInputPortOffsetPercent(2, 1));
    expect(t("nodes.shell.portInputN", { n: 1 })).toContain("entrada 1");
    // Dropped on the step: the first connection takes the free upper input, the second the lower one.
    expect(resolveTargetInputIndex({ targetNodeId: "j", targetNodeType: "join", edges: [] })).toBe(0);
    expect(resolveTargetInputIndex({ targetNodeId: "j", targetNodeType: "join", edges: [{ id: "e1", fromNodeId: "a", toNodeId: "j", toInputIndex: 0 }] })).toBe(1);
    // Dropped on a port: that port decides, even when it is the first connection.
    expect(resolveTargetInputIndex({ targetNodeId: "j", targetNodeType: "join", edges: [], explicitInputIndex: 1 })).toBe(1);
    // «Unir tablas» takes its first upstream step as the left table; upstream steps are ordered by input index.
    const edges = [
      { id: "e2", fromNodeId: "consulta", toNodeId: "j", toInputIndex: 1 },
      { id: "e1", fromNodeId: "estados", toNodeId: "j", toInputIndex: 0 },
    ];
    expect(getUpstreamNodes("j", edges)[0]).toBe("estados");
    // So the standard names the upper input, not the order of connecting.
    expect(DOC).not.toContain("la primera tabla que le conectas es la izquierda");
    expect(DOC).not.toContain("conéctala primero");
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain("la tabla izquierda es la que llega a su entrada de arriba (la entrada 1)");
    expect(flat).toContain("`estados` a la entrada de arriba: es la tabla izquierda");
  });

  it("every example has a «Tablas» line; the choropleth says which two tables and how they are joined", () => {
    expect(readCodeHeader(BLOCKS[0] ?? "").keys.Tablas).toBe("indicador");
    expect(readCodeHeader(BLOCKS[1] ?? "").keys.Tablas).toBe("estados + indicador, unidas por cve_ent con «Unir tablas» (todas las filas de estados)");
    expect(readCodeHeader(BLOCKS[2] ?? "").keys.Tablas).toBe("indicador");
    for (const block of BLOCKS) {
      const lines = block.split("\n");
      const filas = lines.findIndex((line) => line.startsWith("// Filas:"));
      expect(lines[filas + 1]).toMatch(/^\/\/ Tablas: /);
      expect(lines[filas + 2]).toMatch(/^\/\/ SQL: /);
    }
  });

  it("the template of the standard and of the help have the «Tablas» line between Filas and SQL, and seven keys are counted", () => {
    const line = "// Tablas: <de qué tabla o tablas salen las filas; si son dos, cómo se unen>";
    const docTemplate = /```text\n([\s\S]*?)\n```/.exec(DOC)?.[1] ?? "";
    for (const template of [docTemplate, t("charts.codeStep.help.template")]) {
      const lines = template.split("\n");
      const index = lines.indexOf(line);
      expect(index).toBeGreaterThan(0);
      expect(lines[index - 1]).toMatch(/^\/\/ Filas: /);
      expect(lines[index + 1]).toMatch(/^\/\/ SQL: /);
      expect(lines).toHaveLength(7);
    }
    expect(DOC).not.toMatch(/\bseis\b/);
    expect(DOC.replace(/\s+/g, " ")).toContain("de las siete claves");
  });

  it("§1 says which query goes in «SQL» and which in «Tablas» when the rows need one query before «Unir tablas» and one after it", () => {
    const flat = DOC.replace(/\s+/g, " ");
    expect(flat).toContain(
      "Si las filas necesitan dos consultas, una antes de «Unir tablas» y otra después, cuenta en `Tablas` todo el camino y escribe ahí completa la consulta que no va en `SQL`.",
    );
    expect(flat).toContain(
      "Si hay dos consultas, una antes de «Unir tablas» y otra después, en `SQL` va la que filtra y agrupa los datos; la otra va completa en `Tablas`.",
    );
    const section = flat.slice(flat.indexOf("## 1. Encabezado"), flat.indexOf("## 2. Los datos"));
    expect(section).toContain("escribe ahí completa la consulta que no va en `SQL`");
    expect(section).toContain("en `SQL` va la que filtra y agrupa los datos");
  });

  it("the queries of the bar and d3 examples leave out empty values (a null would be drawn as 0)", () => {
    expect(readCodeHeader(BLOCKS[0] ?? "").keys.SQL).toContain("AND pct IS NOT NULL");
    expect(readCodeHeader(BLOCKS[2] ?? "").keys.SQL).toContain("AND pct IS NOT NULL");
  });
});

/** The eight rules of the 127-form sweep (dev-local PROPUESTA-ESTANDAR.md), adopted on 2026-12-10. */
describe("the eight rules of the sweep, in the standard and its examples", () => {
  let sandbox: ChartSandbox;
  beforeAll(() => {
    sandbox = installChartSandbox();
  });
  afterAll(() => sandbox.dispose());

  const drawWith = async (codigo: string, columns: ColumnInfo[], rows: Record<string, unknown>[]) => {
    const restore = installJsdomStubs(SIZE);
    try {
      return await sandbox.draw({
        codigo,
        datos: rows,
        columnas: columns.map(({ name, type }) => ({ name, type })),
        totalFilas: rows.length,
        size: SIZE,
      });
    } finally {
      restore();
    }
  };

  it.each(EXAMPLES.map((example, index) => ({ ...example, index })))("example $index ($name) draws with zero rows and says so", async ({ index, columns }) => {
    const { answer, html } = await drawWith(BLOCKS[index] ?? "", columns, []);
    expect(answer).toMatchObject({ tipo: "dibujada" });
    expect(html).toContain("Sin filas para dibujar.");
  });

  it("no example gets a text note (rules 3 and 4)", () => {
    for (const block of BLOCKS) expect(checkCodeText(block)).toEqual([]);
  });

  it("every example has an «Ajustar» line naming the year its WHERE fixes; the d3 one also names the LIMIT 10", () => {
    for (const block of BLOCKS) expect(readCodeHeader(block).keys.Ajustar ?? "").toContain("2020");
    expect(readCodeHeader(BLOCKS[2] ?? "").keys.Ajustar ?? "").toContain("LIMIT 10");
  });

  it("the choropleth's caption says «en gris, sin dato» only when a row has no value", async () => {
    const full = MAP_ROWS.map((row) => ({ ...row, pct: 50 }));
    const withAll = await drawWith(BLOCKS[1] ?? "", MAP_COLUMNS, full);
    expect(withAll.answer).toMatchObject({ tipo: "dibujada" });
    expect(withAll.html).not.toContain("en gris, sin dato");
    const withGap = await drawWith(BLOCKS[1] ?? "", MAP_COLUMNS, MAP_ROWS);
    expect(withGap.html).toContain("en gris, sin dato");
  });

  it("the step's starter, built from real rows, draws with zero rows (it needs no line for zero rows)", async () => {
    const starter = buildCodeStepStarterWithHeader(TABLE_COLUMNS, TABLE_ROWS);
    expect(starter).not.toBe("");
    const { answer } = await drawWith(starter, TABLE_COLUMNS, []);
    expect(answer).toMatchObject({ tipo: "dibujada" });
  });

  it("the document states one key phrase of each rule and none of the old wording", () => {
    const flat = DOC.replace(/\s+/g, " ");
    for (const phrase of [
      "funcionar con **cero filas**",
      "`height` es el alto de todo el paso",
      "ni arriba, ni dentro de una función, ni como parámetro",
      "Un comentario `//` llega hasta el final del renglón",
      "dicen solo lo que el dibujo muestra",
      "se calcula de las filas",
      "`MAX_COLOR` es 3",
      "Las tablas de la carpeta `datos` del proyecto son de muestra",
      "Sin la guarda de cero filas vale solo si dibuja con cero filas",
      "o `estados_1` si ese nombre ya existe",
    ]) {
      expect(flat).toContain(phrase);
    }
    for (const old of ["por ahora, mientras cargan", "`width` y `height` tal cual", "catálogo de datos", "datos de ejemplo"]) {
      expect(flat).not.toContain(old);
    }
  });

  it("the help of the step says the zero-rows line in plain words and no text of the step mentions a catalog", () => {
    const rulePlot = t("charts.codeStep.help.rulePlot");
    expect(rulePlot).toContain("if (!datos.length)");
    expect(rulePlot).not.toContain("guarda");
    const texts: string[] = [];
    const collect = (value: unknown) => {
      if (typeof value === "string") texts.push(value);
      else if (value && typeof value === "object") Object.values(value).forEach(collect);
    };
    collect(charts.codeStep);
    expect(texts.length).toBeGreaterThan(10);
    for (const text of texts) expect(text).not.toContain("catálogo");
  });
});
