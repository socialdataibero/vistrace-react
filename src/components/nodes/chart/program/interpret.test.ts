import * as Plot from "@observablehq/plot";
import * as d3 from "d3";
import { describe, expect, it } from "vitest";
import type { Callee, ChartProgram, Expr } from "./ast";
import { arr, call, cond, lit, obj, ref, section, spread, stmt, sub } from "./build";
import { runChartProgram, type ProgramEnv } from "./interpret";
import { printCleanChart } from "./clean/printClean";
import { resolveChartProgram } from "./clean/resolve";
import { tidyChart } from "./clean/tidy";

const DATOS = [
  { categoria: "norte", valor: 1500, grupo: "a" },
  { categoria: "sur", valor: 2300, grupo: "b" },
  { categoria: "este", valor: 900, grupo: "a" },
  { categoria: "oeste", valor: 4100, grupo: "b" },
];

const ENV: ProgramEnv = { Plot, datos: DATOS, width: 400, height: 220 };

function program(statements: [string, Expr][], plot: Expr): ChartProgram {
  return { sections: [section(statements.map(([n, v]) => stmt(n, v)))], plot };
}

function emptyPlot(): Expr {
  return call.plot("plot", obj({ marks: arr([]) }));
}

/** A program that draws a bar chart with a few helpers and the size of the environment. */
function barProgram(): ChartProgram {
  return {
    sections: [
      section([stmt("categoria", lit("categoria")), stmt("valor", lit("valor"))]),
      section([
        stmt("anchoGrafica", call.math("max", lit(340), ref("width"))),
        stmt("altoGrafica", call.math("max", lit(220), ref("height"))),
        stmt("categorias", call.helper("columna", ref("datos"), ref("categoria"))),
        stmt("valores", call.helper("columna", ref("datos"), ref("valor"))),
        stmt("margenIzquierdo", call.helper("margenParaCifras", ref("valores"))),
        stmt("anchoDelEje", sub(ref("anchoGrafica"), ref("margenIzquierdo"))),
        stmt("giro", call.helper("giroAutomatico", ref("categorias"))),
      ]),
    ],
    plot: call.plot(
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
          ticks: call.helper("etiquetasQueCaben", ref("categorias"), ref("anchoDelEje"), ref("giro")),
        }),
        y: obj({ label: ref("valor"), tickFormat: call.helper("formatoDeNumeros", ref("valor"), ref("valores")) }),
        marks: arr([
          call.plot(
            "barY",
            ref("datos"),
            call.plot("groupX", obj({ y: lit("sum") }), obj({ x: ref("categoria"), y: ref("valor"), fill: lit("#14b8a6") })),
          ),
          call.plot("ruleY", arr([lit(0)]), obj({ stroke: lit("#94a3b8") })),
        ]),
      }),
    ),
  };
}

describe("runChartProgram", () => {
  it("evaluates the statements in order and then the Plot call", () => {
    const element = runChartProgram(barProgram(), ENV);
    expect(element.querySelectorAll("rect").length).toBeGreaterThanOrEqual(4);
    expect(element.getAttribute("width")).toBe("400");
    expect(element.getAttribute("height")).toBe("220");
  });

  it("draws what the same Plot call draws when written by hand", () => {
    const element = runChartProgram(
      program([], call.plot("plot", obj({ width: lit(300), height: lit(120), marks: arr([call.plot("ruleY", arr([lit(0)]))]) }))),
      ENV,
    );
    const direct = Plot.plot({ width: 300, height: 120, marks: [Plot.ruleY([0])] });
    expect(element.outerHTML).toBe(direct.outerHTML);
  });

  it("draws what the clean code printed for it draws, run as the frame runs a body", () => {
    const interpreted = runChartProgram(barProgram(), ENV);
    const code = printCleanChart(tidyChart(resolveChartProgram(barProgram(), { datos: DATOS, lenient: DATOS })));
    expect(code.startsWith("Plot.plot({\n  width,\n  height,\n")).toBe(true);
    const run = new Function("Plot", "d3", "datos", "width", "height", `return (${code})`);
    const printed = run(Plot, d3, DATOS, 400, 220) as SVGSVGElement;
    // The clean code leaves out `background: transparent`, which draws nothing.
    expect(interpreted.style.background).toBe("transparent");
    expect(printed.style.background).toBe("");
    printed.style.background = "transparent";
    expect(printed.outerHTML).toBe(interpreted.outerHTML);
  });

  it("applies the compact legend CSS of comoEnCrearGrafica", () => {
    const element = runChartProgram(
      program([], call.plot("plot", obj({ color: obj({ legend: lit(true) }), marks: arr([call.plot("dot", ref("datos"), obj({ x: lit("valor"), y: lit("valor"), fill: lit("grupo") }))]) }))),
      ENV,
    );
    expect(element.querySelector(".plot-d6a7b5-swatches-wrap")).not.toBeNull();
    expect(element.innerHTML).toContain("font-size: 9px !important");
  });

  it("resolves datos, width and height", () => {
    const seen: unknown[] = [];
    const env: ProgramEnv = { Plot, datos: DATOS, width: 123, height: 45 };
    const result = runChartProgram(
      program([["a", arr([ref("width"), ref("height")])]], call.plot("plot", obj({ width: ref("width"), height: ref("height"), marks: arr([]) }))),
      env,
    );
    seen.push(result.getAttribute("width"), result.getAttribute("height"));
    expect(seen).toEqual(["123", "45"]);
  });

  it("drops a null mark, as Plot does", () => {
    const withNull = runChartProgram(
      program([["porGrupo", lit(false)]], call.plot("plot", obj({ width: lit(200), marks: arr([cond(ref("porGrupo"), call.plot("ruleY", arr([lit(0)])), lit(null))]) }))),
      ENV,
    );
    const without = Plot.plot({ width: 200, marks: [] });
    expect(withNull.outerHTML).toBe(without.outerHTML);
  });

  it("evaluates only the chosen branch of a conditional", () => {
    expect(() => runChartProgram(program([["a", cond(lit(true), lit(1), ref("noExiste"))]], emptyPlot()), ENV)).not.toThrow();
    expect(() => runChartProgram(program([["a", cond(lit(false), lit(1), ref("noExiste"))]], emptyPlot()), ENV)).toThrow();
  });

  it("copies the own keys of a spread", () => {
    const element = runChartProgram(
      program([["base", obj({ width: lit(210), height: lit(90) })]], call.plot("plot", obj([spread(ref("base")), { key: "marks", value: arr([]) }]))),
      ENV,
    );
    expect(element.getAttribute("width")).toBe("210");
    expect(element.getAttribute("height")).toBe("90");
  });

  it("subtracts numbers, and needs numbers", () => {
    const element = runChartProgram(program([["a", sub(lit(500), lit(60))]], call.plot("plot", obj({ width: ref("a"), marks: arr([]) }))), ENV);
    expect(element.getAttribute("width")).toBe("440");
    expect(() => runChartProgram(program([["a", sub(lit("500"), lit(60))]], emptyPlot()), ENV)).toThrow(TypeError);
    expect(() => runChartProgram(program([["a", sub(lit(500), lit(null))]], emptyPlot()), ENV)).toThrow(TypeError);
  });

  it("calls a helper through its intrinsic", () => {
    const element = runChartProgram(
      program([["m", call.helper("margenParaCifras", arr([lit(1500)]))]], call.plot("plot", obj({ marginLeft: ref("m"), marks: arr([call.plot("ruleY", arr([lit(0)]))]) }))),
      ENV,
    );
    expect(element.tagName.toLowerCase()).toBe("svg");
  });
});

describe("runChartProgram refuses what is not whitelisted", () => {
  it("throws on a reference to a name that does not exist", () => {
    expect(() => runChartProgram(program([["a", ref("noExiste")]], emptyPlot()), ENV)).toThrow(/unknown reference/);
    expect(() => runChartProgram(program([], call.plot("plot", obj({ width: ref("noExiste"), marks: arr([]) }))), ENV)).toThrow();
  });

  it("throws on a reference to a statement that comes later", () => {
    expect(() => runChartProgram(program([["a", ref("b")], ["b", lit(1)]], emptyPlot()), ENV)).toThrow();
  });

  it("throws on the globals and on Plot or d3 as values", () => {
    for (const name of ["Plot", "d3", "window", "document", "globalThis", "Function", "constructor", "__proto__", "toString"]) {
      expect(() => runChartProgram(program([["a", ref(name)]], emptyPlot()), ENV)).toThrow();
    }
  });

  it("throws on a repeated statement name", () => {
    expect(() => runChartProgram(program([["a", lit(1)], ["a", lit(2)]], emptyPlot()), ENV)).toThrow(/repeated/);
    expect(() => runChartProgram(program([["datos", lit(1)]], emptyPlot()), ENV)).toThrow(/repeated/);
  });

  it("throws on a Plot callee outside the list", () => {
    for (const name of ["constructor", "toString", "valueOf", "__proto__", "hasOwnProperty", "version", "pie", "legend", "formatIsoDate"]) {
      const callee = { ns: "Plot", name } as unknown as Callee;
      expect(() => runChartProgram(program([["a", call(callee)]], emptyPlot()), ENV)).toThrow();
    }
  });

  it("looks the Plot factories up only in its own table, not in env.Plot", () => {
    const poisoned = { ...Plot, pie: () => "never" } as unknown as ProgramEnv["Plot"];
    const callee = { ns: "Plot", name: "pie" } as unknown as Callee;
    expect(() => runChartProgram(program([["a", call(callee)]], emptyPlot()), { ...ENV, Plot: poisoned })).toThrow();
  });

  it("throws on a Math callee other than max, and on an unknown namespace", () => {
    for (const name of ["min", "random", "constructor", "floor"]) {
      const callee = { ns: "Math", name } as unknown as Callee;
      expect(() => runChartProgram(program([["a", call(callee, lit(1))]], emptyPlot()), ENV)).toThrow();
    }
    for (const ns of ["window", "d3", "Object", "globalThis"]) {
      const callee = { ns, name: "max" } as unknown as Callee;
      expect(() => runChartProgram(program([["a", call(callee, lit(1))]], emptyPlot()), ENV)).toThrow();
    }
  });

  it("throws on a helper that is not in the catalog", () => {
    for (const name of ["constructor", "toString", "hasOwnProperty", "__proto__", "eval", "noExiste"]) {
      const callee = { ns: "helper", name } as unknown as Callee;
      expect(() => runChartProgram(program([["a", call(callee)]], emptyPlot()), ENV)).toThrow();
    }
  });

  it("throws on the keys __proto__, constructor and prototype", () => {
    for (const key of ["__proto__", "constructor", "prototype"]) {
      const bad = obj([{ key, value: lit(1) }]);
      expect(() => runChartProgram(program([["a", bad]], emptyPlot()), ENV)).toThrow(/forbidden key/);
      expect(() => runChartProgram(program([], call.plot("plot", obj([{ key, value: lit(1) }]))), ENV)).toThrow();
    }
  });

  it("throws when a spread brings a prototype key, and never pollutes Object.prototype", () => {
    const hostile: Record<string, unknown>[] = [];
    Object.defineProperty(hostile, "__proto__", { value: { polluted: true }, enumerable: true });
    const env: ProgramEnv = { ...ENV, datos: hostile };
    expect(() => runChartProgram(program([["a", obj([spread(ref("datos"))])]], emptyPlot()), env)).toThrow(/forbidden key/);
    expect(() => runChartProgram(program([["a", obj([spread(ref("datos"))])]], emptyPlot()), ENV)).not.toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("does not run an unknown expression kind", () => {
    const bad = { kind: "eval", code: "1" } as unknown as Expr;
    expect(() => runChartProgram(program([["a", bad]], emptyPlot()), ENV)).toThrow();
  });
});
