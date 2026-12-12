import type { ChartProgram, Expr, Stmt } from "../ast";
import { INTRINSICS } from "../helpers/intrinsics";
import type { HelperName } from "../helpers/catalog";
import { getOrdinalTickSpacing } from "@/lib/chartBarUtils";
import { carr, ccall, ccode, clit, cobj, cref, type CleanChart, type CleanEntry, type CleanExpr, type CodeDoc, type PrepName } from "./cleanAst";
import {
  accessor,
  axisFormatDoc,
  cellFormatDoc,
  cellTitleDoc,
  cellsPrepCode,
  dateFormatDoc,
  filasPrepCode,
  numberFormatDoc,
  orderPrepCode,
  pointsPrepDoc,
  ticksDoc,
  ticksFitAtMinimum,
  valueTextDoc,
} from "./specialise";

/**
 * The resolver: it evaluates today's program with the in-page intrinsics on the page's rows and
 * writes the result as a clean tree. Every helper call becomes a literal, a missing key or a specialised expression.
 * Nothing it prints depends on the size: the program is evaluated at the page's minimum (340 x 220) only because its
 * statements need a number there.
 */

type Row = Record<string, unknown>;
type CallExpr = Extract<Expr, { kind: "call" }>;

export interface ResolveEnv {
  /** The rows as the page draws them (canonical preparation). Numbers are computed on them. */
  datos: Row[];
  /** The rows as the frame receives them (lenient preparation). The data lines are decided on them. */
  lenient: Row[];
}

/** Results of the exactness checks made while resolving (null: the check did not apply). Read by the tests. */
export interface ResolveChecks {
  /** The printed `orden` form gives ordenPorValor's list. */
  orderMatches: boolean | null;
  /** Every printed date parse form gives parseIsoDateValue's time. */
  datesExact: boolean | null;
}

const NOMINAL = { width: 340, height: 220 };
const SIZE_STATEMENTS = new Set(["anchoGrafica", "altoGrafica"]);
const PREP_ORDER: PrepName[] = ["filas", "puntos", "celdas", "orden"];
const OMIT = Symbol("omit");
type Out = CleanExpr | typeof OMIT;

export function resolveChartProgram(program: ChartProgram, env: ResolveEnv): CleanChart {
  return resolveChartProgramWithChecks(program, env).chart;
}

export function resolveChartProgramWithChecks(
  program: ChartProgram,
  env: ResolveEnv,
): { chart: CleanChart; checks: ResolveChecks } {
  return new Resolver(program, env).run();
}

class Resolver {
  private readonly stmts = new Map<string, Stmt>();
  private readonly values = new Map<string, unknown>();
  private readonly columnConsts = new Map<string, string>();
  private current: string | null = null;

  private readonly prep = new Map<PrepName, CleanExpr>();
  private readonly prepDone = new Set<PrepName>();
  private readonly checks: ResolveChecks = { orderMatches: null, datesExact: null };

  /** filas: the text-converted columns, whether a parse is printed, whether the line is printed at all. */
  private asText: ReadonlySet<string> = new Set();
  private filasParses = false;
  private filasPrinted = false;
  /** Reads of `filas` elsewhere than in `puntos` (they keep the line from folding into `puntos`). */
  private filasUses = 0;
  private ordenNullTail = false;
  /** Field names the cartogram marks read when `celdas` only renames columns. */
  private cellRename: { x: string; y: string; valor: string; etiqueta: string | null } | null = null;

  constructor(
    private readonly program: ChartProgram,
    private readonly env: ResolveEnv,
  ) {
    this.values.set("datos", env.datos);
    this.values.set("width", NOMINAL.width);
    this.values.set("height", NOMINAL.height);
    for (const s of program.sections[0]?.statements ?? []) {
      if (s.value.kind === "lit" && typeof s.value.value === "string") this.columnConsts.set(s.name, s.value.value);
    }
  }

  run(): { chart: CleanChart; checks: ResolveChecks } {
    for (const section of this.program.sections) {
      for (const s of section.statements) {
        this.stmts.set(s.name, s);
        this.current = s.name;
        this.values.set(s.name, this.evaluate(s.value));
      }
    }
    this.current = null;
    const plot = this.out(this.program.plot);
    if (plot === OMIT) throw new Error("The plot resolved to nothing");
    this.foldFilasIntoPuntos();
    const prep = PREP_ORDER.filter((name) => this.prep.has(name)).map((name) => ({ name, value: this.prep.get(name) as CleanExpr }));
    return { chart: { prep, plot }, checks: this.checks };
  }

  // ------------------------------------------------------------------ evaluation (the page's arithmetic)

  private evaluate(expr: Expr): unknown {
    switch (expr.kind) {
      case "lit":
        return expr.value;
      case "ref":
        if (!this.values.has(expr.name)) throw new Error(`Unknown name: ${expr.name}`);
        return this.values.get(expr.name);
      case "arr":
        return expr.items.map((item) => this.evaluate(item));
      case "obj": {
        const out: Row = {};
        for (const en of expr.entries) {
          if ("spread" in en) Object.assign(out, this.evaluate(en.spread) as Row);
          else out[en.key] = this.evaluate(en.value);
        }
        return out;
      }
      case "call": {
        const args = expr.args.map((a) => this.evaluate(a));
        if (expr.callee.ns === "Math") {
          if (this.current === null || !SIZE_STATEMENTS.has(this.current)) {
            throw new Error(`Math.${expr.callee.name} outside the size statements`);
          }
          return Math.max(...(args as number[]));
        }
        if (expr.callee.ns === "helper") {
          // With no rows yet the cartogram has no cells; the text is then the generic one instead of the page's error.
          if (expr.callee.name === "celdasDelCartograma" && this.env.datos.length === 0) return [];
          return (INTRINSICS[expr.callee.name] as (...a: unknown[]) => unknown)(...args);
        }
        throw new Error("A Plot call cannot be evaluated");
      }
      case "sub":
        return (this.evaluate(expr.left) as number) - (this.evaluate(expr.right) as number);
      case "cond":
        return this.evaluate(expr.test) ? this.evaluate(expr.then) : this.evaluate(expr.else);
    }
  }

  // ------------------------------------------------------------------ program shape

  private stmtCall(name: string): CallExpr {
    const s = this.stmts.get(name);
    if (!s || s.value.kind !== "call") throw new Error(`The statement ${name} is not a call`);
    return s.value;
  }

  /** The column behind a column constant or a string literal. */
  private columnOf(expr: Expr): string {
    if (expr.kind === "lit" && typeof expr.value === "string") return expr.value;
    if (expr.kind === "ref" && this.columnConsts.has(expr.name)) return this.columnConsts.get(expr.name) as string;
    throw new Error("Not a column");
  }

  private stringArg(expr: Expr | undefined): string {
    if (!expr || expr.kind !== "lit" || typeof expr.value !== "string") throw new Error("Not a string literal");
    return expr.value;
  }

  private refName(expr: Expr | undefined): string {
    if (!expr || expr.kind !== "ref") throw new Error("Not a name");
    return expr.name;
  }

  /** For a value array `columna(<rows>, <const>)`: its column and the name of its rows. */
  private arraySource(expr: Expr): { column: string; rows: string } {
    const call = this.stmtCall(this.refName(expr));
    if (call.callee.ns !== "helper" || call.callee.name !== "columna") throw new Error("Not a value array");
    return { column: this.columnOf(call.args[1]), rows: this.refName(call.args[0]) };
  }

  // ------------------------------------------------------------------ preparation lines

  /** The printed name of a rows statement; `count` records a read of `filas` outside `puntos`. */
  private rowsText(name: string, count = true): "datos" | "filas" {
    if (name === "datos") return "datos";
    if (name !== "filas") throw new Error(`Unknown rows: ${name}`);
    this.prepareFilas();
    if (!this.filasPrinted) return "datos";
    if (count) this.filasUses++;
    return "filas";
  }

  private prepareFilas(): void {
    if (this.prepDone.has("filas")) return;
    this.prepDone.add("filas");
    const steps: { kind: "asText" | "parseDates"; columns: string[] }[] = [];
    let e: Expr = this.stmtCall("filas");
    while (e.kind === "call" && e.callee.ns === "helper") {
      if (e.callee.name === "conFechas") steps.unshift({ kind: "parseDates", columns: [this.columnOf(e.args[1])] });
      else if (e.callee.name === "fechasComoTexto") {
        const list = e.args[1];
        if (list.kind !== "arr") throw new Error("fechasComoTexto without a list");
        steps.unshift({ kind: "asText", columns: list.items.map((item) => this.columnOf(item)) });
      } else throw new Error(`Unexpected helper in filas: ${e.callee.name}`);
      e = e.args[0];
    }
    const filas = filasPrepCode(this.env.lenient, steps);
    this.asText = filas.asText;
    this.filasParses = filas.parses;
    if (filas.parses) this.checks.datesExact = filas.exact;
    if (filas.code === null) return;
    this.filasPrinted = true;
    this.prep.set("filas", ccode(filas.code));
  }

  private puntosCode(inline: boolean): CodeDoc {
    const call = this.stmtCall("puntos");
    const rowsName = this.refName(call.args[0]);
    return pointsPrepDoc({
      rows: this.values.get(rowsName) as Row[],
      rowsName: inline ? "datos" : this.rowsText(rowsName, false),
      cat: this.columnOf(call.args[1]),
      val: this.columnOf(call.args[2]),
      reducer: this.stringArg(call.args[3]),
      group: call.args[4] ? this.columnOf(call.args[4]) : undefined,
      inlineText: inline ? this.asText : new Set(),
    });
  }

  private preparePuntos(): void {
    if (this.prepDone.has("puntos")) return;
    this.prepDone.add("puntos");
    this.prep.set("puntos", ccode(this.puntosCode(false)));
  }

  /** When `filas` only converts text and only `puntos` reads it, the conversion moves into `puntos`, so the text keeps
   * at most two `const` lines. */
  private foldFilasIntoPuntos(): void {
    if (!this.prep.has("puntos") || !this.filasPrinted || this.filasUses > 0 || this.filasParses) return;
    this.prep.delete("filas");
    this.filasPrinted = false;
    this.prep.set("puntos", ccode(this.puntosCode(true)));
  }

  private prepareOrden(): void {
    if (this.prepDone.has("orden")) return;
    this.prepDone.add("orden");
    const call = this.stmtCall("orden");
    const rowsRef = this.refName(call.args[0]);
    const dotComparison = rowsRef === "puntos";
    if (dotComparison) this.preparePuntos();
    const dir = this.stringArg(call.args[4]);
    if (dir !== "asc" && dir !== "desc") throw new Error(`Unknown order: ${dir}`);
    const order = orderPrepCode({
      rows: this.values.get(rowsRef) as Row[],
      rowsName: dotComparison ? "puntos" : this.rowsText(rowsRef),
      cat: this.columnOf(call.args[1]),
      val: this.columnOf(call.args[2]),
      reducer: this.stringArg(call.args[3]),
      dir,
      colour: call.args[5] ? this.columnOf(call.args[5]) : undefined,
      dotComparison,
      expected: this.values.get("orden") as unknown[],
    });
    this.ordenNullTail = order.nullTail;
    this.checks.orderMatches = order.matches;
    this.prep.set("orden", ccode(order.doc));
  }

  private prepareCeldas(): void {
    if (this.prepDone.has("celdas")) return;
    this.prepDone.add("celdas");
    const call = this.stmtCall("celdas");
    const rowsRef = this.refName(call.args[0]);
    const label = call.args[4] ? this.columnOf(call.args[4]) : undefined;
    const args = [this.columnOf(call.args[1]), this.columnOf(call.args[2]), this.columnOf(call.args[3])] as const;
    // Only cells read from `datos` may become a rename; `filas` is named only when the line is needed.
    const cells =
      rowsRef === "datos"
        ? cellsPrepCode(this.env.lenient, "datos", ...args, label)
        : cellsPrepCode(this.env.lenient, this.rowsText(rowsRef), ...args, label, false);
    if ("rename" in cells) this.cellRename = cells.rename;
    else this.prep.set("celdas", ccode(cells.doc));
  }

  /** The field names the cartogram's value functions read. */
  private cellFields(): { x: string; y: string; valor: string; etiqueta: string } {
    const r = this.cellRename;
    return r ? { x: r.x, y: r.y, valor: r.valor, etiqueta: r.etiqueta ?? "" } : { x: "x", y: "y", valor: "valor", etiqueta: "etiqueta" };
  }

  // ------------------------------------------------------------------ the clean tree

  private literalOf(value: unknown): Out {
    if (value === undefined) return OMIT;
    if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return clit(value);
    }
    // Arrays would print data, and functions have no literal: both are resolver bugs.
    throw new Error(`No literal for a value of type ${typeof value}`);
  }

  private helperOut(expr: CallExpr & { callee: { ns: "helper" } }): Out {
    const name: HelperName = expr.callee.name;
    const value = this.evaluate(expr);
    switch (name) {
      case "giroAutomatico":
      case "margenParaCifras":
      case "margenParaCifraCompacta":
      case "margenParaNombres":
      case "margenParaEtiquetas":
      case "mostrarLeyenda":
      case "esRazon":
      case "varianzaAlta":
        return this.literalOf(value);
      case "formatoDeEje":
      case "formatoDeNumeros":
      case "formatoDeFechas": {
        if (value === undefined) return OMIT;
        const values = this.evaluate(expr.args[name === "formatoDeFechas" ? 0 : 1]) as unknown[];
        const text =
          name === "formatoDeFechas"
            ? dateFormatDoc(values)
            : name === "formatoDeNumeros"
              ? numberFormatDoc(this.columnOf(expr.args[0]), values)
              : axisFormatDoc(this.columnOf(expr.args[0]), values);
        if (text === undefined) throw new Error(`No format text where ${name} gives a format`);
        return ccode(text);
      }
      case "etiquetasQueCaben":
        return this.ticksOut(expr);
      case "unicos": {
        const source = this.arraySource(expr.args[0]);
        return ccode(`new Set(${this.rowsText(source.rows)}.map((d) => ${accessor(source.column)}))`);
      }
      case "textoDelValor": {
        const reducer = this.stringArg(expr.args[0]);
        const format = this.valueFormatArgs(expr.args[1]);
        return ccode(["(v) => ", valueTextDoc(format.column, format.values, `d3.${reducer}(v)`)]);
      }
      case "textoDelPunto": {
        const format = this.valueFormatArgs(expr.args[0]);
        return ccode(["(d) => ", valueTextDoc(format.column, format.values, "d.valor")]);
      }
      case "textoDeCelda": {
        const cells = this.values.get("celdas") as { valor: number }[];
        const text = cellFormatDoc(Boolean(this.evaluate(expr.args[0])), cells.map((c) => c.valor), this.cellFields().valor);
        return ccode(["(d) => ", text]);
      }
      case "tituloDeCelda": {
        const cells = this.values.get("celdas") as { etiqueta: string | null; valor: number }[];
        const labelled = this.stmtCall("celdas").args[4] !== undefined;
        return ccode(cellTitleDoc(Boolean(this.evaluate(expr.args[0])), cells, this.cellFields(), labelled));
      }
      default:
        throw new Error(`Helper in the plot: ${name}`);
    }
  }

  private valueFormatArgs(expr: Expr): { column: string; values: unknown[] } {
    if (expr.kind !== "call" || expr.callee.ns !== "helper" || expr.callee.name !== "formatoDeValor") {
      throw new Error("Not formatoDeValor");
    }
    return { column: this.columnOf(expr.args[0]), values: this.evaluate(expr.args[1]) as unknown[] };
  }

  /** etiquetasQueCaben(values, anchoDelEje, giro[, orden]) as the tick expression of `width`. */
  private ticksOut(expr: CallExpr): Out {
    const values = this.evaluate(expr.args[0]) as unknown[];
    const present = values.filter((v) => v !== null && v !== undefined);
    if (present.length === 0 || !present.every((v) => typeof v === "string")) return OMIT;
    const rotation = this.evaluate(expr.args[2]) as number;
    const withOrder = expr.args[3] !== undefined;
    let base: string;
    let count: string;
    let full: unknown[];
    if (withOrder) {
      this.prepareOrden();
      base = this.ordenNullTail ? "orden.filter((d) => d != null)" : "orden";
      count = `${base}.length`;
      full = (this.values.get("orden") as unknown[]).filter((v) => v !== null && v !== undefined);
    } else {
      const source = this.arraySource(expr.args[0]);
      const nulls = values.length !== present.length ? ".filter((d) => d != null)" : "";
      // The rows are named before the fit test: that read counts as a use of `filas`, which keeps it out of `puntos`.
      const labels = `new Set(${this.rowsText(source.rows)}.map((d) => ${accessor(source.column)})${nulls})`;
      base = `d3.sort(${labels})`;
      count = `${labels}.size`;
      full = [...new Set(present)];
    }
    const spacing = Math.max(1, getOrdinalTickSpacing(full.map(String), rotation));
    const spaceName = this.refName(expr.args[1]);
    const vertical = spaceName === "altoDelEje";
    const space = this.stmts.get(spaceName)?.value;
    if (!space || space.kind !== "sub") throw new Error("The tick space is not anchoGrafica or altoGrafica minus a margin");
    const margin = this.evaluate(space.right) as number;
    const text = ticksDoc({
      base,
      count,
      margin,
      spacing,
      withNulls: values.length !== present.length || (withOrder && this.ordenNullTail),
      fitsAtMinimum: ticksFitAtMinimum(full.length, margin, spacing, vertical ? NOMINAL.height : NOMINAL.width),
      size: vertical ? "height" : "width",
    });
    return text === undefined ? OMIT : ccode(text);
  }

  private refOut(name: string): Out {
    if (this.columnConsts.has(name)) return clit(this.columnConsts.get(name) as string);
    switch (name) {
      case "anchoGrafica":
        return cref("width");
      case "altoGrafica":
        return cref("height");
      case "datos":
        return cref("datos");
      case "filas":
        return cref(this.rowsText("filas"));
      case "puntos":
        this.preparePuntos();
        return cref("puntos");
      case "celdas":
        this.prepareCeldas();
        return this.cellRename ? cref("datos") : cref("celdas");
      case "orden":
        this.prepareOrden();
        return cref("orden");
      case "textoDeBarra":
      case "textoDePunto":
        return this.out((this.stmts.get(name) as Stmt).value);
      default:
        return this.literalOf(this.values.get(name));
    }
  }

  private out(expr: Expr, key?: string): Out {
    switch (expr.kind) {
      case "lit":
        return expr.value === undefined ? OMIT : clit(expr.value);
      case "ref":
        return this.refOut(expr.name);
      case "arr": {
        const items: CleanExpr[] = [];
        for (const item of expr.items) {
          const o = this.out(item);
          if (o === OMIT) continue;
          if (key === "marks" && o.kind === "lit" && o.value === null) continue;
          items.push(o);
        }
        return carr(items);
      }
      case "obj": {
        const entries: CleanEntry[] = [];
        for (const en of expr.entries) {
          if ("spread" in en) {
            const v = this.out(en.spread);
            if (v !== OMIT) entries.push({ spread: v });
            continue;
          }
          const v = this.out(en.value, en.key);
          if (v !== OMIT) entries.push({ key: en.key, value: v });
        }
        return cobj(entries);
      }
      case "call": {
        if (expr.callee.ns === "helper") return this.helperOut(expr as CallExpr & { callee: { ns: "helper" } });
        if (expr.callee.ns === "Math") throw new Error("Math call in the plot");
        const args: CleanExpr[] = [];
        for (const a of expr.args) {
          const o = this.out(a);
          if (o !== OMIT) args.push(o);
        }
        const first = expr.args[0];
        const renamed = this.cellRename && first?.kind === "ref" && first.name === "celdas" ? this.renameCellFields(args) : args;
        return ccall(expr.callee.name, renamed);
      }
      case "cond":
        return this.out(this.evaluate(expr.test) ? expr.then : expr.else, key);
      case "sub":
        // anchoDelEje only feeds the tick expression; printing it would make the text depend on the size.
        throw new Error("A subtraction in the plot");
    }
  }

  /** A mark on `celdas` that reads `datos` directly: its channel names become the real columns. */
  private renameCellFields(args: CleanExpr[]): CleanExpr[] {
    const map = this.cellFields() as Record<string, string>;
    const last = args[args.length - 1];
    if (!last || last.kind !== "obj") return args;
    const entries = last.entries.map((en): CleanEntry => {
      if (
        "key" in en &&
        ["x", "y", "fill", "text"].includes(en.key) &&
        en.value.kind === "lit" &&
        typeof en.value.value === "string" &&
        Object.prototype.hasOwnProperty.call(map, en.value.value)
      ) {
        return { key: en.key, value: clit(map[en.value.value]) };
      }
      return en;
    });
    return [...args.slice(0, -1), cobj(entries)];
  }
}
