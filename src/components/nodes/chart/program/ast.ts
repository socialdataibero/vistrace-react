import type { HelperName } from "./helpers/catalog";

export type Lit = string | number | boolean | null | undefined;

export type PlotFactory =
  | "plot"
  | "barY"
  | "barX"
  | "groupX"
  | "groupY"
  | "group"
  | "binX"
  | "rectY"
  | "ruleX"
  | "ruleY"
  | "tip"
  | "pointerX"
  | "line"
  | "areaY"
  | "dot"
  | "dodgeX"
  | "dodgeY"
  | "boxY"
  | "tickX"
  | "cell"
  | "text"
  | "link";

export type Callee =
  | { ns: "Plot"; name: PlotFactory }
  | { ns: "Math"; name: "max" }
  | { ns: "helper"; name: HelperName };

export type ObjEntry = { key: string; value: Expr } | { spread: Expr };

export type Expr =
  | { kind: "lit"; value: Lit }
  | { kind: "ref"; name: string }
  | { kind: "arr"; items: Expr[] }
  | { kind: "obj"; entries: ObjEntry[] }
  | { kind: "call"; callee: Callee; args: Expr[] }
  | { kind: "sub"; left: Expr; right: Expr }
  | { kind: "cond"; test: Expr; then: Expr; else: Expr };

export interface Stmt {
  name: string;
  value: Expr;
}

/** Comments are already translated. */
export interface Section {
  comments: string[];
  statements: Stmt[];
}

export interface ChartProgram {
  header: string[];
  sections: Section[];
  /** The `Plot.plot` call. */
  plot: Expr;
}
