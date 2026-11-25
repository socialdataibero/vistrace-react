import type {
  Callee,
  Expr,
  Lit,
  ObjEntry,
  PlotFactory,
  Section,
  Stmt,
} from "./ast";
import type { HelperName } from "./helpers/catalog";

export function lit(value: Lit): Expr {
  return { kind: "lit", value };
}

export function ref(name: string): Expr {
  return { kind: "ref", name };
}

export function arr(items: Expr[]): Expr {
  return { kind: "arr", items };
}

export function spread(expr: Expr): ObjEntry {
  return { spread: expr };
}

/** Accepts an entry list or a record (entries keep insertion order). */
export function obj(entries: ObjEntry[] | Record<string, Expr>): Expr {
  if (Array.isArray(entries)) return { kind: "obj", entries };
  return {
    kind: "obj",
    entries: Object.entries(entries).map(([key, value]) => ({ key, value })),
  };
}

function callTo(callee: Callee, args: Expr[]): Expr {
  return { kind: "call", callee, args };
}

/** `call(callee, ...args)`, plus `call.plot`, `call.math`, `call.helper`. */
export const call = Object.assign(
  (callee: Callee, ...args: Expr[]): Expr => callTo(callee, args),
  {
    plot: (name: PlotFactory, ...args: Expr[]): Expr =>
      callTo({ ns: "Plot", name }, args),
    math: (name: "max", ...args: Expr[]): Expr =>
      callTo({ ns: "Math", name }, args),
    helper: (name: HelperName, ...args: Expr[]): Expr =>
      callTo({ ns: "helper", name }, args),
  },
);

export function sub(left: Expr, right: Expr): Expr {
  return { kind: "sub", left, right };
}

export function cond(test: Expr, thenExpr: Expr, elseExpr: Expr): Expr {
  return { kind: "cond", test, then: thenExpr, else: elseExpr };
}

export function stmt(name: string, value: Expr): Stmt {
  return { name, value };
}

export function section(comments: string[], statements: Stmt[]): Section {
  return { comments, statements };
}
