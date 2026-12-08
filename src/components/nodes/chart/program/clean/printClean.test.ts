import { describe, expect, it } from "vitest";
import { carr, ccall, ccode, chainDoc, cobj, clit, cref, group, indent, brk, ternaryDoc, type CleanChart, type CleanExpr } from "./cleanAst";
import { printCleanChart } from "./printClean";

const s = clit;

function barChart(extraMarks: CleanExpr[] = [], xEntries: Record<string, CleanExpr> = {}): CleanExpr {
  return ccall("plot", cobj({
    width: cref("width"),
    height: cref("height"),
    marginBottom: s(59),
    marginLeft: s(44),
    style: cobj({ fontSize: s("10px") }),
    grid: s(true),
    x: cobj({ ...xEntries, tickRotate: s(-45), label: s(null) }),
    y: cobj({ label: s("price") }),
    marks: carr([
      ccall("barY", cref("datos"), ccall("groupX", cobj({ y: s("mean") }), cobj({ x: s("product"), y: s("price"), fill: s("#14b8a6") }))),
      ...extraMarks,
      ccall("ruleY", carr([s(0)]), cobj({ stroke: s("#94a3b8") })),
    ]),
  }));
}

const tip = ccall("tip", cref("datos"), ccall("pointerX", ccall("groupX", cobj({ y: s("mean") }), cobj({ x: s("product"), y: s("price") }))));

describe("printCleanChart layout", () => {
  it("prints the acceptance example", () => {
    const text = printCleanChart({ prep: [], plot: barChart([tip]) });
    expect(text).toBe(`Plot.plot({
  width,
  height,
  marginBottom: 59,
  marginLeft: 44,
  style: { fontSize: "10px" },
  grid: true,
  x: { tickRotate: -45, label: null },
  y: { label: "price" },
  marks: [
    Plot.barY(datos, Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price",
      fill: "#14b8a6"
    })),
    Plot.tip(datos, Plot.pointerX(Plot.groupX({ y: "mean" }, {
      x: "product",
      y: "price"
    }))),
    Plot.ruleY([0], { stroke: "#94a3b8" })
  ]
})`);
  });

  it("prints a prep line, a domain reference and a text mark that breaks its arguments", () => {
    const orden = ccode('d3.groupSort(datos, (g) => -d3.mean(g, (d) => d.price), (d) => d.product)');
    const textMark = ccall(
      "text",
      cref("datos"),
      ccall(
        "groupX",
        cobj({
          y: s("mean"),
          text: ccode('(v) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(d3.mean(v))'),
        }),
        cobj({ x: s("product"), y: s("price"), text: s("price"), dy: s(-4), lineAnchor: s("bottom") }),
      ),
    );
    const chart: CleanChart = {
      prep: [{ name: "orden", value: orden }],
      plot: barChart([textMark], { domain: cref("orden") }),
    };
    const text = printCleanChart(chart);
    expect(text.split("\n")[0]).toBe(`const orden = ${orden.kind === "code" ? orden.text : ""};`);
    expect(text).toContain("  x: { domain: orden, tickRotate: -45, label: null },");
    expect(text).toContain(`    Plot.text(datos, Plot.groupX(
      {
        y: "mean",
        text: (v) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(d3.mean(v))
      },
      { x: "product", y: "price", text: "price", dy: -4, lineAnchor: "bottom" }
    )),`);
  });

  it("prints the barcode with a code value longer than 80 columns unbroken", () => {
    const long = 'new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format';
    const text = printCleanChart({
      prep: [],
      plot: ccall("plot", cobj({
        width: cref("width"),
        x: cobj({ label: s("salario"), tickFormat: ccode(long) }),
        marks: carr([ccall("tickX", cref("datos"), cobj({ x: s("salario"), y: s("nivel"), stroke: s("#14b8a6") }))]),
      })),
    });
    expect(text).toBe(`Plot.plot({
  width,
  x: {
    label: "salario",
    tickFormat: ${long}
  },
  marks: [
    Plot.tickX(datos, { x: "salario", y: "nivel", stroke: "#14b8a6" })
  ]
})`);
  });

  it("keeps a short object flat and always breaks marks, even a single short one", () => {
    const text = printCleanChart({ prep: [], plot: ccall("plot", cobj({ marks: carr([ccall("dot", cref("datos"))]) })) });
    expect(text).toBe("Plot.plot({\n  marks: [\n    Plot.dot(datos)\n  ]\n})");
  });

  it("prints an empty marks array flat and empty objects and arrays", () => {
    expect(printCleanChart({ prep: [], plot: ccall("plot", cobj({ marks: carr([]), x: cobj([]) })) })).toBe(
      "Plot.plot({ marks: [], x: {} })",
    );
  });

  it("hugs the last object of a call and prints a string first argument", () => {
    const text = printCleanChart({
      prep: [],
      plot: ccall("plot", cobj({ marks: carr([ccall("dodgeY", s("middle"), cobj({ x: s("salario"), fill: s("nivel") }))]) })),
    });
    expect(text).toContain('Plot.dodgeY("middle", { x: "salario", fill: "nivel" })');
  });

  it("prints spreads", () => {
    const text = printCleanChart({
      prep: [],
      plot: ccall("plot", cobj([{ spread: ccall("binX", cobj({ y: s("count") }), cobj({ x: s("v") })) }, { key: "fill", value: s("red") }])),
    });
    expect(text).toBe('Plot.plot({ ...Plot.binX({ y: "count" }, { x: "v" }), fill: "red" })');
  });

  it("prints a fixed multi-line puntos expression as given and two prep lines in order", () => {
    const puntos = ccode("datos.map((d) => ({\n  x: d.a,\n  y: d.b\n}))");
    const text = printCleanChart({
      prep: [
        { name: "puntos", value: puntos },
        { name: "orden", value: ccode("d3.sort(puntos)") },
      ],
      plot: ccall("plot", cobj({ marks: carr([ccall("dot", cref("puntos"))]) })),
    });
    expect(text).toBe(`const puntos = datos.map((d) => ({
  x: d.a,
  y: d.b
}));
const orden = d3.sort(puntos);
Plot.plot({
  marks: [
    Plot.dot(puntos)
  ]
})`);
  });

  it("breaks a prep array that does not fit", () => {
    const items = Array.from({ length: 8 }, (_, i) => s(`categoria numero ${i}`));
    const text = printCleanChart({ prep: [{ name: "celdas", value: carr(items) }], plot: ccall("plot", cobj({})) });
    expect(text.startsWith('const celdas = [\n  "categoria numero 0",\n')).toBe(true);
    expect(text).toContain('  "categoria numero 7"\n];\nPlot.plot({})');
  });
});

describe("printCleanChart long code lines", () => {
  const chartWithTitle = (title: CleanExpr): CleanChart => ({
    prep: [],
    plot: ccall("plot", cobj({ marks: carr([ccall("cell", cref("datos"), cobj({ x: s("columna"), title }))]) })),
  });
  const format = (field: string) =>
    chainDoc('new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 })', `.format(${field})`);
  const doc = (field: string) => ["(d) => ", ternaryDoc(`Math.abs(${field}) >= 1000`, `"mucho"`, format(field))];

  it("keeps a code line of up to 120 columns whole, past the 80 of the rest", () => {
    const code = ccode(["(d) => ", ternaryDoc("d.v >= 1000", `"mucho"`, format("d.v"))]);
    const text = printCleanChart(chartWithTitle(code));
    const line = text.split("\n").find((l) => l.includes("title: "));
    expect(line).toBe(`      title: ${code.kind === "code" ? code.text : ""}`);
    expect((line ?? "").length).toBeGreaterThan(80);
    expect((line ?? "").length).toBeLessThanOrEqual(120);
  });

  it("breaks a longer line at the marked points, the outer ones first", () => {
    const text = printCleanChart(chartWithTitle(ccode(doc("d.valorDeLaCeldaConUnNombreLargo"))));
    expect(text).toContain(`      title: (d) => Math.abs(d.valorDeLaCeldaConUnNombreLargo) >= 1000
        ? "mucho"
        : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(d.valorDeLaCeldaConUnNombreLargo)
    })`);
    const longer = printCleanChart(chartWithTitle(ccode(doc(`d["${"x".repeat(50)}"]`))));
    expect(longer).toContain(`        : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 })
          .format(d["${"x".repeat(50)}"])
    })`);
  });

  it("counts what follows the code on its line", () => {
    const body = "x".repeat(100);
    const code = ccode(group(`"${body}"`, indent(brk(" "), "+ 1")));
    const plot = (key: string) => printCleanChart({ prep: [], plot: ccall("plot", cobj({ [key]: code, b: s(1) })) });
    expect(plot("a")).toContain(`  a: "${body}" + 1,\n`);
    expect(plot("abcdefghijklmn")).toContain(`  abcdefghijklmn: "${body}"\n    + 1,\n`);
  });

  it("never breaks inside a string literal, whatever it holds", () => {
    const literal = JSON.stringify(`${"a ? b : c.format(d).filter(e) ".repeat(5)}`);
    const text = printCleanChart(chartWithTitle(ccode(`(d) => ${literal}`)));
    expect(text).toContain(`      title: (d) => ${literal}\n`);
  });
});

describe("printCleanChart shorthand", () => {
  it("uses the shorthand only when the key equals the reference name", () => {
    const text = printCleanChart({
      prep: [],
      plot: ccall("plot", cobj({ width: cref("width"), height: cref("height"), margin: cref("height"), x: cref("datos") })),
    });
    expect(text).toBe("Plot.plot({ width, height, margin: height, x: datos })");
  });

  it("keeps the shorthand when the object breaks", () => {
    const wide = printCleanChart({ prep: [], plot: ccall("plot", cobj({ width: cref("width"), a: s("x".repeat(90)) })) });
    expect(wide).toBe(`Plot.plot({\n  width,\n  a: "${"x".repeat(90)}"\n})`);
  });
});

describe("printCleanChart validation", () => {
  const plotWith = (entries: Parameters<typeof cobj>[0]): CleanChart => ({ prep: [], plot: ccall("plot", cobj(entries)) });

  it.each(["__proto__", "constructor", "prototype"])("throws on the key %j", (key) => {
    expect(() => printCleanChart(plotWith([{ key, value: s(1) }]))).toThrow();
  });

  it("throws on a reference outside the union", () => {
    const bad = { kind: "ref", name: "otra" } as unknown as CleanExpr;
    expect(() => printCleanChart(plotWith({ x: bad }))).toThrow();
    expect(() => printCleanChart({ prep: [{ name: "orden", value: bad }], plot: ccall("plot", cobj({})) })).toThrow();
  });

  it("throws on more than two prep lines", () => {
    const prep = [
      { name: "filas", value: s(1) },
      { name: "puntos", value: s(2) },
      { name: "orden", value: s(3) },
    ] as CleanChart["prep"];
    expect(() => printCleanChart({ prep, plot: ccall("plot", cobj({})) })).toThrow();
  });

  it("throws on a prep name outside the union, an invalid callee and a non-finite number", () => {
    expect(() => printCleanChart({ prep: [{ name: "x" as never, value: s(1) }], plot: ccall("plot", cobj({})) })).toThrow();
    expect(() => printCleanChart({ prep: [], plot: ccall("plot; evil()" as never, cobj({})) })).toThrow();
    expect(() => printCleanChart(plotWith({ a: s(Number.NaN) }))).toThrow();
  });

  it("removes line terminators from header lines", () => {
    const text = printCleanChart({ prep: [], plot: ccall("plot", cobj({})) }, ["uno\ndos\r tres ", "cuatro"]);
    expect(text).toBe("// unodostres\n// cuatro\nPlot.plot({})");
  });

  it("prints no header when none is given", () => {
    expect(printCleanChart({ prep: [], plot: ccall("plot", cobj({})) }, [])).toBe("Plot.plot({})");
  });

  it("is deterministic", () => {
    const chart: CleanChart = { prep: [], plot: barChart([tip]) };
    expect(printCleanChart(chart)).toBe(printCleanChart(chart));
  });
});

describe("printCleanChart escaping", () => {
  const awkward = ['a"b', "x\ny", "</script>", "`${x}`", "*/", "\\", "tab\there", " ", "«ñ»", "a b"];

  it.each(awkward)("round-trips the string %j as a literal and as a key", (value) => {
    const text = printCleanChart({ prep: [{ name: "celdas", value: cobj([{ key: value, value: s(value) }]) }], plot: ccall("plot", cobj({})) });
    const line = text.split("\nPlot.plot")[0];
    const parsed = new Function(`${line}\nreturn celdas;`)() as Record<string, string>;
    expect(Object.keys(parsed)).toEqual([value]);
    expect(parsed[value]).toBe(value);
  });
});
