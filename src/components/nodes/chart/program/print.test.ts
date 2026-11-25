import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { chartTheme } from "../chartTheme";
import type { ChartProgram, Expr } from "./ast";
import { arr, call, cond, lit, obj, ref, section, spread, stmt, sub } from "./build";
import { HELPER_NAMES } from "./helpers/catalog";
import { helperSource } from "./helpers/sources";
import { printChartProgram } from "./print";

/** A tiny program: one section with the given statements, a trivial Plot call. */
function tiny(statements: [string, Expr][], plot: Expr = call.plot("plot", obj({ marks: arr([]) }))): ChartProgram {
  return { header: [], sections: [section([], statements.map(([n, v]) => stmt(n, v)))], plot };
}

/** The program text before the helpers. */
function mainPart(program: ChartProgram): string {
  return printChartProgram(program).split("\n\n" + "// " + t("charts.codegen.rules"))[0];
}

const BASE = chartTheme.colors.base;

function verticalBar(): ChartProgram {
  const plot = call.plot(
    "plot",
    obj({
      width: ref("anchoGrafica"),
      height: ref("altoGrafica"),
      marginLeft: ref("margenIzquierdo"),
      marginBottom: call.helper("margenParaEtiquetas", ref("categorias"), ref("giro")),
      grid: lit(true),
      style: obj({ fontSize: lit("10px"), background: lit("transparent") }),
      x: obj({
        tickRotate: ref("giro"),
        label: lit(null),
        tickFormat: call.helper("formatoDeNumeros", ref("categoria"), ref("categorias")),
        ticks: call.helper("etiquetasQueCaben", ref("categorias"), ref("anchoDelEje"), ref("giro"), ref("orden")),
      }),
      y: obj({ label: ref("valor"), tickFormat: call.helper("formatoDeNumeros", ref("valor"), ref("valores")) }),
      marks: arr([
        call.plot(
          "barY",
          ref("datos"),
          call.plot("groupX", obj({ y: lit("sum") }), obj({ x: ref("categoria"), y: ref("valor"), fill: lit(BASE) })),
        ),
        call.plot(
          "text",
          ref("datos"),
          call.plot(
            "groupX",
            obj({ y: lit("sum"), text: ref("textoDeBarra") }),
            obj({ x: ref("categoria"), y: ref("valor"), text: ref("valor"), dy: lit(-4), lineAnchor: lit("bottom") }),
          ),
        ),
        call.plot(
          "tip",
          ref("datos"),
          call.plot(
            "pointerX",
            call.plot("groupX", obj({ y: lit("sum") }), obj({ x: ref("categoria"), y: ref("valor") })),
          ),
        ),
        call.plot("ruleY", arr([lit(0)]), obj({ stroke: lit(chartTheme.colors.zeroLine) })),
      ]),
    }),
  );
  return {
    header: ["Cabecera uno.", "Cabecera dos."],
    sections: [
      section(["Columnas."], [stmt("categoria", lit("estado")), stmt("valor", lit("ventas"))]),
      section(
        ["Tamaño."],
        [
          stmt("anchoGrafica", call.math("max", lit(340), ref("width"))),
          stmt("anchoDelEje", sub(ref("anchoGrafica"), ref("margenIzquierdo"))),
        ],
      ),
      section(
        ["Ajustes."],
        [
          stmt("categorias", call.helper("columna", ref("datos"), ref("categoria"))),
          stmt("textoDeBarra", call.helper("textoDelValor", lit("sum"), call.helper("formatoDeValor", ref("valor"), ref("valores")))),
          stmt("colorDeGrupo", cond(ref("porGrupo"), ref("grupo"), lit(BASE))),
        ],
      ),
    ],
    plot,
  };
}

const EXPECTED_MAIN = `// Cabecera uno.
// Cabecera dos.

// Columnas.
const categoria = "estado";
const valor = "ventas";

// Tamaño.
const anchoGrafica = Math.max(340, width);
const anchoDelEje = anchoGrafica - margenIzquierdo;

// Ajustes.
const categorias = columna(datos, categoria);
const textoDeBarra = textoDelValor(
  "sum",
  formatoDeValor(valor, valores)
);
const colorDeGrupo = porGrupo ? grupo : "${BASE}";

const grafica = Plot.plot({
  width: anchoGrafica,
  height: altoGrafica,
  marginLeft: margenIzquierdo,
  marginBottom: margenParaEtiquetas(categorias, giro),
  grid: true,
  style: { fontSize: "10px", background: "transparent" },
  x: {
    tickRotate: giro,
    label: null,
    tickFormat: formatoDeNumeros(categoria, categorias),
    ticks: etiquetasQueCaben(
      categorias,
      anchoDelEje,
      giro,
      orden
    )
  },
  y: {
    label: valor,
    tickFormat: formatoDeNumeros(valor, valores)
  },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "sum" }, {
      x: categoria,
      y: valor,
      fill: "${BASE}"
    })),
    Plot.text(datos, Plot.groupX(
      { y: "sum", text: textoDeBarra },
      {
        x: categoria,
        y: valor,
        text: valor,
        dy: -4,
        lineAnchor: "bottom"
      }
    )),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "sum" }, {
      x: categoria,
      y: valor
    }))),
    Plot.ruleY([0], { stroke: "${chartTheme.colors.zeroLine}" })
  ]
});
return comoEnCrearGrafica(grafica);`;

describe("printChartProgram layout", () => {
  it("prints a full vertical-bar program exactly (hugging, one argument per line, forced marks)", () => {
    expect(mainPart(verticalBar())).toBe(EXPECTED_MAIN);
  });

  it("is deterministic and ends without a newline", () => {
    const a = printChartProgram(verticalBar());
    const b = printChartProgram(verticalBar());
    expect(a).toBe(b);
    expect(a.endsWith("\n")).toBe(false);
    expect(a.endsWith("}")).toBe(true);
  });

  it("keeps every line of the program at 64 columns or less", () => {
    for (const line of mainPart(verticalBar()).split("\n")) expect(line.length).toBeLessThanOrEqual(64);
  });

  it("prints no trailing commas, and uses two-space indentation", () => {
    const text = mainPart(verticalBar());
    expect(text).not.toMatch(/,\n\s*[}\])]/);
    for (const line of text.split("\n")) expect((line.length - line.trimStart().length) % 2).toBe(0);
  });

  it("always breaks the marks array, one mark per line, even when it would fit", () => {
    const program = tiny([], call.plot("plot", obj({ marks: arr([call.plot("ruleY", arr([lit(0)]))]) })));
    expect(mainPart(program)).toBe(
      ["const grafica = Plot.plot({", "  marks: [", "    Plot.ruleY([0])", "  ]", "});", "return comoEnCrearGrafica(grafica);"].join("\n"),
    );
  });

  it("prints an empty marks array inline", () => {
    expect(mainPart(tiny([]))).toBe("const grafica = Plot.plot({ marks: [] });\nreturn comoEnCrearGrafica(grafica);");
  });

  it("prints objects and arrays inline when they fit, and one entry per line when they do not", () => {
    const small = tiny([["a", obj({ x: lit(1), y: arr([lit(2), lit(3)]) })]]);
    expect(mainPart(small)).toContain("const a = { x: 1, y: [2, 3] };");
    const long = tiny([
      ["a", obj({ primeraClave: lit("un texto bastante largo"), segundaClave: lit("otro texto bastante largo") })],
      ["b", arr([lit("un texto bastante largo uno"), lit("un texto bastante largo dos"), lit("tres")])],
    ]);
    const text = mainPart(long);
    expect(text).toContain('const a = {\n  primeraClave: "un texto bastante largo",\n  segundaClave: "otro texto bastante largo"\n};');
    expect(text).toContain('const b = [\n  "un texto bastante largo uno",\n  "un texto bastante largo dos",\n  "tres"\n];');
  });

  it("puts one argument per line when the last argument cannot be hugged", () => {
    const program = tiny([
      ["a", call.helper("textoDelValor", lit("sum"), call.helper("formatoDeValor", ref("valorDeLaBarra"), ref("valoresDeBarras")))],
    ]);
    expect(mainPart(program)).toContain(
      'const a = textoDelValor(\n  "sum",\n  formatoDeValor(valorDeLaBarra, valoresDeBarras)\n);',
    );
  });

  it("breaks a call whose head does not fit, one argument per line", () => {
    const program = tiny([
      ["a", call.helper("etiquetasQueCaben", ref("categoriasDelEje"), ref("anchoDelEjeGrande"), ref("giroDelEje"), ref("orden"))],
    ]);
    expect(mainPart(program)).toContain(
      "const a = etiquetasQueCaben(\n  categoriasDelEje,\n  anchoDelEjeGrande,\n  giroDelEje,\n  orden\n);",
    );
  });

  it("prints a conditional inline, and on three lines when it does not fit", () => {
    const inline = tiny([["a", cond(ref("x"), lit(1), lit(2))]]);
    expect(mainPart(inline)).toContain("const a = x ? 1 : 2;");
    const long = tiny([
      ["a", cond(ref("unaCondicionMuyLarga"), lit("un valor bastante largo"), lit("otro valor bastante largo"))],
    ]);
    expect(mainPart(long)).toContain(
      'const a = unaCondicionMuyLarga\n  ? "un valor bastante largo"\n  : "otro valor bastante largo";',
    );
  });

  it("prints spreads and quotes object keys that are not identifiers", () => {
    const program = tiny([["a", obj([{ key: "con espacio", value: lit(1) }, { key: "ok_1", value: lit(2) }, spread(ref("otro"))])]]);
    expect(mainPart(program)).toContain('const a = { "con espacio": 1, ok_1: 2, ...otro };');
  });

  it("prints values literally: null, undefined, booleans and numbers", () => {
    const program = tiny([["a", arr([lit(null), lit(undefined), lit(true), lit(false), lit(-45), lit(0.5), lit(-0)])]]);
    expect(mainPart(program)).toContain("const a = [null, undefined, true, false, -45, 0.5, 0];");
  });

  it("parenthesises a conditional used as an operand of a subtraction", () => {
    const program = tiny([["a", sub(cond(ref("x"), lit(1), lit(2)), sub(ref("y"), ref("z")))]]);
    expect(mainPart(program)).toContain("const a = (x ? 1 : 2) - (y - z);");
  });
});

describe("printChartProgram comments and sections", () => {
  it("prints the header and the section comments with line terminators removed", () => {
    const program: ChartProgram = {
      header: ["uno\r\ndos tres cuatro"],
      sections: [section(["a\nb"], [stmt("valor", lit(1))])],
      plot: call.plot("plot", obj({ marks: arr([]) })),
    };
    const text = mainPart(program);
    expect(text.startsWith("// unodostrescuatro\n\n// ab\nconst valor = 1;")).toBe(true);
  });

  it("skips sections without statements and separates the others with one blank line", () => {
    const program: ChartProgram = {
      header: [],
      sections: [section(["vacía"], []), section(["a"], [stmt("uno", lit(1))]), section(["b"], [stmt("dos", lit(2))])],
      plot: call.plot("plot", obj({ marks: arr([]) })),
    };
    const text = mainPart(program);
    expect(text).not.toContain("vacía");
    expect(text.startsWith("// a\nconst uno = 1;\n\n// b\nconst dos = 2;\n\nconst grafica")).toBe(true);
  });
});

describe("printChartProgram helpers", () => {
  it("prints the helpers of the program with their dependencies, in HELPER_ORDER, each after its comment", () => {
    const program = tiny([["a", call.helper("margenParaCifras", ref("valores"))], ["b", call.helper("formatoDeValor", ref("v"), ref("w"))]]);
    const text = printChartProgram(program);
    const printed = HELPER_NAMES.filter((name) => text.includes(`function ${name}(`));
    expect(printed).toEqual([
      "margenParaCifras",
      "margenParaCifraCompacta",
      "formatoDeNumeros",
      "formatoDeCifra",
      "formatoDeValor",
      "comoEnCrearGrafica",
    ]);
    expect(text).toContain(`\n\n// ${t("charts.codegen.rules")}\n\n// ${t("charts.codegen.helpers.margenParaCifras")}\nfunction margenParaCifras(`);
    for (const name of printed) {
      expect(text).toContain(`// ${t(`charts.codegen.helpers.${name}`)}\n${helperSource(name)}`);
    }
  });

  it("always prints comoEnCrearGrafica, since the code ends with a call to it", () => {
    const text = printChartProgram(tiny([]));
    expect(text).toContain("return comoEnCrearGrafica(grafica);");
    expect(text).toContain("function comoEnCrearGrafica(grafica) {");
    expect(text).not.toContain("function columna(");
  });

  it("separates the helpers with exactly one blank line", () => {
    const text = printChartProgram(tiny([["a", call.helper("columna", ref("datos"), ref("categoria"))]]));
    expect(text).not.toMatch(/\n\n\n/);
    expect(text).toMatch(/\}\n\n\/\/ [^\n]+\nfunction comoEnCrearGrafica/);
  });
});

describe("printChartProgram escaping", () => {
  const awkward = ['a"b', "x\ny", "</script>", "`${x}`", "*/", "\\", "tab\there", " ", "«ñ»"];

  it.each(awkward)("round-trips the string %j through the printed code", (value) => {
    const text = mainPart(tiny([["texto", lit(value)]]));
    const line = text.split("\n").find((l) => l.startsWith("const texto = "));
    expect(line).toBeDefined();
    expect(new Function(`${line}\nreturn texto;`)()).toBe(value);
  });

  it("prints a key that needs quotes as a JSON string", () => {
    const text = mainPart(tiny([["a", obj({ 'a"b': lit(1) })]]));
    expect(text).toContain('const a = { "a\\"b": 1 };');
  });

  it("throws on the prototype keys", () => {
    for (const key of ["__proto__", "constructor", "prototype"]) {
      expect(() => printChartProgram(tiny([["a", obj([{ key, value: lit(1) }])]]))).toThrow();
    }
  });

  it("throws on a reference that is not an identifier", () => {
    expect(() => printChartProgram(tiny([["a", ref("a b")]]))).toThrow();
    expect(() => printChartProgram(tiny([["a", ref("a(); b")]]))).toThrow();
  });
});

describe("printChartProgram statement names", () => {
  it.each(["Valor", "valor1", "valor_1", "1valor", "", "va-lor"])("rejects the invalid name %j", (name) => {
    expect(() => printChartProgram(tiny([[name, lit(1)]]))).toThrow();
  });

  it.each(["const", "return", "function", "await", "undefined", "new", "class", "let"])(
    "rejects the reserved word %j",
    (name) => {
      expect(() => printChartProgram(tiny([[name, lit(1)]]))).toThrow();
    },
  );

  it.each(["datos", "width", "height", "ancho", "alto", "columnas", "punto", "titulo", "pie", "data", "container"])(
    "rejects the name %j that the runtime injects",
    (name) => {
      expect(() => printChartProgram(tiny([[name, lit(1)]]))).toThrow();
    },
  );

  it("rejects the name of a helper, the name grafica and repeated names", () => {
    expect(() => printChartProgram(tiny([["columna", lit(1)]]))).toThrow();
    expect(() => printChartProgram(tiny([["grafica", lit(1)]]))).toThrow();
    expect(() => printChartProgram(tiny([["a", lit(1)], ["a", lit(2)]]))).toThrow();
  });

  it("accepts the names the generator uses", () => {
    const names = ["categoria", "valor", "anchoGrafica", "altoGrafica", "margenIzquierdo", "filas", "porGrupo", "textoDeBarra"];
    expect(() => printChartProgram(tiny(names.map((n): [string, Expr] => [n, lit(1)])))).not.toThrow();
  });
});

describe("printed programs compile in the runtime body form", () => {
  it("compiles the full vertical-bar program, helpers included", () => {
    const code = printChartProgram(verticalBar());
    const names = ["Plot", "d3", "datos", "data", "width", "ancho", "height", "alto"];
    expect(() => new Function(...names, `return (async function () {\n${code}\n}).call(this)`)).not.toThrow();
  });

  it("compiles a program that uses every helper", () => {
    const calls = HELPER_NAMES.map((name, i): [string, Expr] => [`uso${"abcdefghijklmnopqrstuvwxyzABCDEF"[i]}`, call.helper(name)]);
    const code = printChartProgram(tiny(calls));
    for (const name of HELPER_NAMES) expect(code).toContain(`function ${name}(`);
    expect(() => new Function("Plot", "d3", "datos", "width", "height", `return (async function () {\n${code}\n}).call(this)`)).not.toThrow();
  });
});
