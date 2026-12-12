import type { Expr, ObjEntry, Stmt } from "../ast";
import {
  P, e, h, k, n, s, has, arrayRef, arrayStmt, rowsRef, fillOrBase, reducerLit, axisWidthStmt, rotationStmt,
  legendValue, legendOption, ticksExpr, orderStmt, barTextStmt, zeroRule, isNumericRole,
  arr, cond, lit, obj, ref, stmt, sub, type EmitCtx, type PlotParts,
} from "./common";

/** Top (20) and bottom (36) margins of the plot: what the Y axis of a horizontal bar does not get. */
const Y_AXIS_MARGINS = 56;
/** A non-zero turn makes etiquetasQueCaben leave the room of a label line (14 px), not the width of its text. */
const Y_TICK_ROTATION = 90;

function pushColourArray(auto: Stmt[], leg: { stmt?: Stmt }): void {
  if (leg.stmt) auto.push(leg.stmt);
}

/** Vertical-bar: categories on X, values on Y. */
export function emitVerticalBar(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [];
  const colour = legendValue(c, "color");
  auto.push(arrayStmt(c, "x"), arrayStmt(c, "y"));
  pushColourArray(auto, colour);
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  const ticks = !isNumericRole(c, "x");
  if (ticks) auto.push(axisWidthStmt(false));
  auto.push(rotationStmt(c, h("giroAutomatico", arrayRef(c, "x"))));
  const order = orderStmt(c, rowsRef(c), k(c, "x"), k(c, "y"), reducerLit(c), has(c, "color") ? k(c, "color") : undefined);
  if (order) auto.push(order);
  if (c.resolved.showValues) auto.push(barTextStmt(c, "y"));

  const R = reducerLit(c);
  const xEntries: ObjEntry[] = [];
  if (order) xEntries.push(e("domain", ref("orden")));
  xEntries.push(
    e("tickRotate", ref("giro")),
    e("label", lit(null)),
    e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x"))),
  );
  if (ticks) xEntries.push(e("ticks", ticksExpr(arrayRef(c, "x"), ref("giro"), Boolean(order))));

  const marks: Expr[] = [
    P("barY", rowsRef(c), P("groupX", obj([e("y", R)]), obj([e("x", k(c, "x")), e("y", k(c, "y")), e("fill", fillOrBase(c))]))),
  ];
  if (c.resolved.showValues) {
    marks.push(
      P(
        "text",
        rowsRef(c),
        P(
          "groupX",
          obj([e("y", R), e("text", ref("textoDeBarra"))]),
          obj([e("x", k(c, "x")), e("y", k(c, "y")), e("text", k(c, "y")), e("dy", n(-4)), e("lineAnchor", s("bottom"))]),
        ),
      ),
    );
  }
  const tipOptions: ObjEntry[] = [e("x", k(c, "x")), e("y", k(c, "y"))];
  if (has(c, "color")) tipOptions.push(e("fill", k(c, "color")));
  marks.push(P("tip", rowsRef(c), P("pointerX", P("groupX", obj([e("y", R)]), obj(tipOptions)))));
  marks.push(zeroRule("ruleY", true));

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

/** Horizontal-bar: values on X, categories on Y. The reducer follows the name of X. */
export function emitHorizontalBar(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [];
  const colour = legendValue(c, "color");
  auto.push(arrayStmt(c, "x"), arrayStmt(c, "y"));
  pushColourArray(auto, colour);
  auto.push(stmt("margenIzquierdo", h("margenParaNombres", arrayRef(c, "y"))));
  // Text categories on Y thin out to the height left by the margins: 32 names no longer print over one another.
  const ticks = !isNumericRole(c, "y");
  if (ticks) auto.push(stmt("altoDelEje", sub(ref("altoGrafica"), lit(Y_AXIS_MARGINS))));
  const order = orderStmt(c, rowsRef(c), k(c, "y"), k(c, "x"), reducerLit(c), has(c, "color") ? k(c, "color") : undefined);
  if (order) auto.push(order);
  if (c.resolved.showValues) auto.push(barTextStmt(c, "x"));

  const R = reducerLit(c);
  const yEntries: ObjEntry[] = [];
  if (order) yEntries.push(e("domain", ref("orden")));
  yEntries.push(e("label", lit(null)), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y"))));
  if (ticks) yEntries.push(e("ticks", h("etiquetasQueCaben", arrayRef(c, "y"), ref("altoDelEje"), lit(Y_TICK_ROTATION), ...(order ? [ref("orden")] : []))));

  const marks: Expr[] = [
    P("barX", rowsRef(c), P("groupY", obj([e("x", R)]), obj([e("y", k(c, "y")), e("x", k(c, "x")), e("fill", fillOrBase(c))]))),
  ];
  if (c.resolved.showValues) {
    marks.push(
      P(
        "text",
        rowsRef(c),
        P(
          "groupY",
          obj([e("x", R), e("text", ref("textoDeBarra"))]),
          obj([e("y", k(c, "y")), e("x", k(c, "x")), e("text", k(c, "x")), e("dx", n(4)), e("textAnchor", s("start"))]),
        ),
      ),
    );
  }
  marks.push(zeroRule("ruleX", true));

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: n(36),
    marginRight: c.resolved.showValues ? n(56) : undefined,
    grid: c.resolved.grid,
    x: obj([e("label", k(c, "x")), e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x")))]),
    y: obj(yEntries),
    color: has(c, "color") ? legendOption(colour.leg, ref("margenIzquierdo")) : undefined,
    marks,
  };
}

/** Grouped-bar: one bar per series inside each group (the facet). */
export function emitGroupedBar(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [];
  const colour = legendValue(c, "color");
  auto.push(arrayStmt(c, "y"));
  if (colour.stmt) auto.push(colour.stmt);
  auto.push(arrayStmt(c, "facet"));
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  auto.push(rotationStmt(c, n(-45)));
  if (c.resolved.showValues) auto.push(barTextStmt(c, "y"));

  const R = reducerLit(c);
  const marks: Expr[] = [
    P(
      "barY",
      rowsRef(c),
      P("groupX", obj([e("y", R)]), obj([e("x", k(c, "color")), e("y", k(c, "y")), e("fill", k(c, "color")), e("fx", k(c, "facet"))])),
    ),
  ];
  if (c.resolved.showValues) {
    marks.push(
      P(
        "text",
        rowsRef(c),
        P(
          "groupX",
          obj([e("y", R), e("text", ref("textoDeBarra"))]),
          obj([
            e("x", k(c, "color")),
            e("y", k(c, "y")),
            e("text", k(c, "y")),
            e("fx", k(c, "facet")),
            e("dy", n(-4)),
            e("lineAnchor", s("bottom")),
          ]),
        ),
      ),
    );
  }
  marks.push(P("ruleY", arr([n(0)])));

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: h("margenParaEtiquetas", arrayRef(c, "facet"), ref("giro")),
    grid: c.resolved.grid,
    fx: obj([e("label", lit(null)), e("tickRotate", ref("giro"))]),
    x: obj([e("axis", lit(null)), e("label", lit(null))]),
    y: obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    color: legendOption(colour.leg, ref("margenIzquierdo")),
    marks,
  };
}

/** Stacked-bar: the total of each category is split by segment. */
export function emitStackedBar(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [];
  const colour = legendValue(c, "color");
  auto.push(arrayStmt(c, "x"));
  if (colour.stmt) auto.push(colour.stmt);
  auto.push(stmt("sumas", h("sumasPorCategoria", rowsRef(c), k(c, "x"), k(c, "y"))));
  auto.push(stmt("margenIzquierdo", h("margenParaCifraCompacta", h("mayorSuma", rowsRef(c), k(c, "x"), k(c, "y")))));
  auto.push(rotationStmt(c, h("giroAutomatico", arrayRef(c, "x"))));
  const order = orderStmt(c, rowsRef(c), k(c, "x"), k(c, "y"), reducerLit(c), k(c, "color"));
  if (order) auto.push(order);

  const R = reducerLit(c);
  const xEntries: ObjEntry[] = [];
  if (order) xEntries.push(e("domain", ref("orden")));
  xEntries.push(
    e("tickRotate", ref("giro")),
    e("label", lit(null)),
    e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x"))),
  );

  const barOptions: ObjEntry[] = [e("x", k(c, "x")), e("y", k(c, "y")), e("fill", k(c, "color"))];
  if (!order) {
    barOptions.push(e("sort", obj([e("x", s("y")), e("reduce", s("sum")), e("reverse", lit(true))])));
  }
  const marks: Expr[] = [
    P("barY", rowsRef(c), P("groupX", obj([e("y", R)]), obj(barOptions))),
    P(
      "tip",
      rowsRef(c),
      P("pointerX", P("groupX", obj([e("y", R)]), obj([e("x", k(c, "x")), e("y", k(c, "y")), e("fill", k(c, "color"))]))),
    ),
    P("ruleY", arr([n(0)])),
  ];

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: h("margenParaEtiquetas", arrayRef(c, "x"), ref("giro")),
    grid: c.resolved.grid,
    x: obj(xEntries),
    y: obj([
      e("type", cond(h("varianzaAlta", ref("sumas")), s("log"), lit(undefined))),
      e("label", k(c, "y")),
      e("tickFormat", h("formatoDeNumeros", k(c, "y"), ref("sumas"))),
    ]),
    color: legendOption(colour.leg, ref("margenIzquierdo")),
    marks,
  };
}
