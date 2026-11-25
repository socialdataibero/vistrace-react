import type * as PlotModule from "@observablehq/plot";
import type { Callee, ChartProgram, Expr, PlotFactory } from "./ast";
import { INTRINSICS } from "./helpers/intrinsics";

/**
 * Walks a ChartProgram in the page. It never parses text and can only call a closed whitelist: the Plot
 * factories below, `Math.max` and the helpers of INTRINSICS.
 */

export interface ProgramEnv {
  Plot: typeof PlotModule;
  datos: Record<string, unknown>[];
  width: number;
  height: number;
}

type Fn = (...args: unknown[]) => unknown;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function plotTable(Plot: typeof PlotModule): Record<PlotFactory, Fn> {
  const table = {
    plot: Plot.plot,
    barY: Plot.barY,
    barX: Plot.barX,
    groupX: Plot.groupX,
    groupY: Plot.groupY,
    group: Plot.group,
    binX: Plot.binX,
    rectY: Plot.rectY,
    ruleX: Plot.ruleX,
    ruleY: Plot.ruleY,
    tip: Plot.tip,
    pointerX: Plot.pointerX,
    line: Plot.line,
    areaY: Plot.areaY,
    dot: Plot.dot,
    dodgeX: Plot.dodgeX,
    dodgeY: Plot.dodgeY,
    boxY: Plot.boxY,
    tickX: Plot.tickX,
    cell: Plot.cell,
    text: Plot.text,
    link: Plot.link,
  };
  return table as unknown as Record<PlotFactory, Fn>;
}

function put(target: Record<string, unknown>, key: string, value: unknown): void {
  if (FORBIDDEN_KEYS.has(key)) throw new Error(`forbidden key: ${key}`);
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

function has(table: object, name: string): boolean {
  return Object.prototype.hasOwnProperty.call(table, name);
}

/** Evaluates the sections, then `plot`, then INTRINSICS.comoEnCrearGrafica(result). */
export function runChartProgram(program: ChartProgram, env: ProgramEnv): HTMLElement | SVGSVGElement {
  const plot = plotTable(env.Plot);
  const scope = new Map<string, unknown>([
    ["datos", env.datos],
    ["width", env.width],
    ["height", env.height],
  ]);

  function resolve(callee: Callee): Fn {
    switch (callee.ns) {
      case "Plot":
        if (!has(plot, callee.name) || typeof plot[callee.name] !== "function") {
          throw new Error(`Plot function not allowed: ${String(callee.name)}`);
        }
        return plot[callee.name];
      case "Math":
        if ((callee.name as string) !== "max") throw new Error("Math function not allowed");
        return Math.max as Fn;
      case "helper":
        if (!has(INTRINSICS, callee.name)) throw new Error(`helper not allowed: ${String(callee.name)}`);
        return INTRINSICS[callee.name] as unknown as Fn;
      default:
        throw new Error("callee not allowed");
    }
  }

  function evaluate(expr: Expr): unknown {
    switch (expr.kind) {
      case "lit":
        return expr.value;
      case "ref":
        if (!scope.has(expr.name)) throw new Error(`unknown reference: ${expr.name}`);
        return scope.get(expr.name);
      case "arr":
        return expr.items.map(evaluate);
      case "obj": {
        const out: Record<string, unknown> = {};
        for (const entry of expr.entries) {
          if ("spread" in entry) {
            const source = evaluate(entry.spread);
            if (source === null || source === undefined) continue;
            if (typeof source !== "object") throw new Error("cannot spread a non-object");
            for (const key of Reflect.ownKeys(source)) {
              if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue;
              put(out, key as string, (source as Record<string, unknown>)[key as string]);
            }
          } else {
            put(out, entry.key, evaluate(entry.value));
          }
        }
        return out;
      }
      case "call": {
        const fn = resolve(expr.callee);
        return fn(...expr.args.map(evaluate));
      }
      case "sub": {
        const left = evaluate(expr.left);
        const right = evaluate(expr.right);
        if (typeof left !== "number" || typeof right !== "number") {
          throw new TypeError("subtraction needs numbers");
        }
        return left - right;
      }
      case "cond":
        return evaluate(expr.test) ? evaluate(expr.then) : evaluate(expr.else);
      default:
        throw new Error("unknown expression");
    }
  }

  for (const section of program.sections) {
    for (const statement of section.statements) {
      if (scope.has(statement.name)) throw new Error(`repeated name: ${statement.name}`);
      scope.set(statement.name, evaluate(statement.value));
    }
  }
  const result = evaluate(program.plot) as HTMLElement | SVGSVGElement;
  return INTRINSICS.comoEnCrearGrafica(result);
}
