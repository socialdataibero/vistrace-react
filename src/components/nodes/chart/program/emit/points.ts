import type { Expr, ObjEntry, Stmt } from "../ast";
import {
  P, e, h, k, n, s, has, arrayRef, arrayStmt, rowsRef, fillOrBase, reducerLit, axisWidthStmt, rotationStmt,
  legendValue, legendOption, formatExpr, ticksExpr, yArrayStmt, orderStmt, zeroRule, isNumericRole, xIsTextOrUnknown, barcodeMode,
  BASE, ZERO,
  arr, cond, lit, obj, ref, stmt, type EmitCtx, type PlotParts,
} from "./common";

/** Scatterplot and bubble-chart: two quantitative axes. */
export function emitScatter(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x"), yArrayStmt(c)];
  const colour = legendValue(c, "color");
  if (colour.stmt) auto.push(colour.stmt);
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  const ticks = xIsTextOrUnknown(c);
  if (ticks) auto.push(axisWidthStmt(false));

  const xEntries: ObjEntry[] = [e("label", k(c, "x")), e("tickFormat", formatExpr(c, "x", arrayRef(c, "x")))];
  if (ticks) xEntries.push(e("ticks", ticksExpr(arrayRef(c, "x"), n(0), false)));

  const dotOptions: ObjEntry[] = [e("x", k(c, "x")), e("y", k(c, "y")), e("fill", fillOrBase(c))];
  if (c.chart === "bubble-chart") dotOptions.push(e("r", k(c, "size")));

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: n(36),
    grid: c.resolved.grid,
    x: obj(xEntries),
    y: obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    color: has(c, "color") ? legendOption(colour.leg, ref("margenIzquierdo")) : undefined,
    marks: [P("dot", rowsRef(c), obj(dotOptions))],
  };
}

/** Dot-comparison: one point per category (and per colour), already reduced. */
export function emitDotComparison(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [];
  const colour = legendValue(c, "color");
  auto.push(arrayStmt(c, "x"), arrayStmt(c, "y"));
  if (colour.stmt) auto.push(colour.stmt);
  const reduceArgs: Expr[] = [rowsRef(c), k(c, "x"), k(c, "y"), reducerLit(c)];
  if (has(c, "color")) reduceArgs.push(k(c, "color"));
  auto.push(stmt("puntos", h("resumirPorCategoria", ...reduceArgs)));
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  const ticks = !isNumericRole(c, "x");
  if (ticks) auto.push(axisWidthStmt(false));
  auto.push(rotationStmt(c, h("giroAutomatico", arrayRef(c, "x"))));
  const order = orderStmt(c, ref("puntos"), s("categoria"), s("valor"), s("max"), has(c, "color") ? s("grupo") : undefined);
  if (order) auto.push(order);
  if (c.resolved.showValues) {
    auto.push(stmt("textoDePunto", h("textoDelPunto", h("formatoDeValor", k(c, "y"), arrayRef(c, "y")))));
  }

  const xEntries: ObjEntry[] = [];
  if (order) xEntries.push(e("domain", ref("orden")));
  xEntries.push(
    e("tickRotate", ref("giro")),
    e("label", lit(null)),
    e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x"))),
  );
  if (ticks) xEntries.push(e("ticks", ticksExpr(arrayRef(c, "x"), ref("giro"), Boolean(order))));

  const marks: Expr[] = [
    zeroRule("ruleY", false),
    P("dot", ref("puntos"), obj([e("x", s("categoria")), e("y", s("valor")), e("fill", has(c, "color") ? s("grupo") : s(BASE))])),
  ];
  if (c.resolved.showValues) {
    marks.push(
      P("text", ref("puntos"), obj([e("x", s("categoria")), e("y", s("valor")), e("text", ref("textoDePunto")), e("dy", n(-8))])),
    );
  }
  const tipOptions: ObjEntry[] = [e("x", s("categoria")), e("y", s("valor"))];
  if (has(c, "color")) tipOptions.push(e("fill", s("grupo")));
  marks.push(P("tip", ref("puntos"), P("pointerX", obj(tipOptions))));

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: h("margenParaEtiquetas", arrayRef(c, "x"), ref("giro")),
    grid: c.resolved.grid,
    x: obj(xEntries),
    y: obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    color: has(c, "color") ? legendOption(colour.leg, ref("margenIzquierdo")) : undefined,
    marks,
  };
}

/** Beeswarm: dots dodged along X. */
export function emitBeeswarm(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x")];
  let color: Expr | undefined;
  if (has(c, "color")) {
    if (isNumericRole(c, "color")) {
      color = obj([e("scheme", s("greens")), e("legend", lit(true))]);
    } else {
      const colour = legendValue(c, "color");
      if (colour.stmt) auto.push(colour.stmt);
      color = legendOption(colour.leg, n(36));
    }
  }
  return {
    auto,
    marginLeft: n(36),
    marginBottom: n(36),
    grid: c.resolved.grid,
    x: obj([e("label", k(c, "x")), e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x")))]),
    color,
    marks: [
      P("dot", rowsRef(c), P("dodgeY", obj([e("x", k(c, "x")), e("fill", fillOrBase(c)), e("anchor", s(c.anchor))]))),
    ],
  };
}

/** Box-plot: the distribution of Y for each category. */
export function emitBoxPlot(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x"), arrayStmt(c, "y")];
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  const ticks = !isNumericRole(c, "x");
  if (ticks) auto.push(axisWidthStmt(false));
  auto.push(rotationStmt(c, h("giroAutomatico", arrayRef(c, "x"))));

  const xEntries: ObjEntry[] = [
    e("tickRotate", ref("giro")),
    e("label", k(c, "x")),
    e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x"))),
  ];
  if (ticks) xEntries.push(e("ticks", ticksExpr(arrayRef(c, "x"), ref("giro"), false)));

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: h("margenParaEtiquetas", arrayRef(c, "x"), ref("giro")),
    grid: c.resolved.grid,
    x: obj(xEntries),
    y: obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    marks: [P("boxY", rowsRef(c), obj([e("x", k(c, "x")), e("y", k(c, "y"))]))],
  };
}

/** Faceted-dodge: one panel per group (the facet) with dodged dots. */
export function emitFacetedDodge(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x"), arrayStmt(c, "facet")];
  const colour = legendValue(c, "color");
  if (colour.stmt) auto.push(colour.stmt);
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "x"))));
  auto.push(rotationStmt(c, h("giroAutomatico", arrayRef(c, "facet"))));

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: h("margenParaEtiquetas", arrayRef(c, "facet"), ref("giro")),
    grid: c.resolved.grid,
    fx: obj([e("label", lit(null)), e("tickRotate", ref("giro"))]),
    x: obj([e("axis", lit(null))]),
    y: obj([e("label", k(c, "x")), e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x")))]),
    color: legendOption(colour.leg, ref("margenIzquierdo")),
    marks: [
      P(
        "dot",
        rowsRef(c),
        P("dodgeX", s("middle"), obj([e("fx", k(c, "facet")), e("y", k(c, "x")), e("fill", has(c, "color") ? k(c, "color") : k(c, "facet"))])),
      ),
    ],
  };
}

/** Barcode-strip-plot: one tick per value, optionally by category and by group. */
export function emitBarcode(c: EmitCtx): PlotParts {
  const mode = barcodeMode(c.config, c.columns);
  const hasY = has(c, "y");
  const auto: Stmt[] = [arrayStmt(c, "x")];
  if (hasY) auto.push(arrayStmt(c, "y"));
  if (mode === "runtime") auto.push(arrayStmt(c, "color"));
  if (hasY) auto.push(stmt("margenIzquierdo", h("margenParaNombres", arrayRef(c, "y"))));
  if (mode === "runtime") auto.push(stmt("porGrupo", h("mostrarLeyenda", arrayRef(c, "color"))));

  const left: Expr = hasY ? ref("margenIzquierdo") : n(36);
  const xEntries: ObjEntry[] = [];
  if (c.resolved.grid) xEntries.push(e("grid", lit(true)));
  xEntries.push(e("label", k(c, "x")), e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x"))));

  let y: Expr | undefined;
  if (mode !== "simple") {
    y = obj([
      e("domain", h("unicos", arrayRef(c, "y"))),
      e("reverse", lit(true)),
      e("label", lit(null)),
      e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y"))),
    ]);
  }

  const marks: Expr[] = [];
  if (mode === "simple") {
    marks.push(P("tickX", rowsRef(c), obj([e("x", k(c, "x")), e("stroke", s(BASE))])));
  } else if (mode === "category") {
    marks.push(P("tickX", rowsRef(c), obj([e("x", k(c, "x")), e("y", k(c, "y")), e("stroke", s(BASE))])));
  } else {
    marks.push(cond(ref("porGrupo"), P("ruleX", arr([n(0)]), obj([e("stroke", s(ZERO))])), lit(null)));
    marks.push(
      P(
        "tickX",
        rowsRef(c),
        obj([e("x", k(c, "x")), e("y", k(c, "y")), e("stroke", cond(ref("porGrupo"), k(c, "color"), s(BASE)))]),
      ),
    );
  }

  return {
    auto,
    marginLeft: left,
    marginBottom: n(36),
    grid: c.resolved.grid,
    x: obj(xEntries),
    y,
    color: mode === "runtime" ? legendOption(ref("porGrupo"), left) : undefined,
    marks,
  };
}
