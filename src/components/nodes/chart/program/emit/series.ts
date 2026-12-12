import { t } from "@/i18n";
import type { Expr, ObjEntry, Stmt } from "../ast";
import {
  P, e, h, k, n, s, has, arrayRef, arrayStmt, rowsRef, fillOrBase, axisWidthStmt, xIsTextOrUnknown,
  legendValue, legendOption, formatExpr, ticksExpr, yArrayStmt, BASE, BASE_STRONG,
  arr, obj, ref, stmt, spread, type EmitCtx, type PlotParts,
} from "./common";

/** The x scale of the temporal types: label, format and (for text or unknown X) thinned labels. */
function timeAxis(c: EmitCtx, literalMargin: boolean): { x: Expr; auto: Stmt[] } {
  const auto: Stmt[] = [];
  const entries: ObjEntry[] = [
    e("label", k(c, "x")),
    e("tickFormat", formatExpr(c, "x", arrayRef(c, "x"))),
  ];
  if (xIsTextOrUnknown(c)) {
    auto.push(axisWidthStmt(literalMargin));
    entries.push(e("ticks", ticksExpr(arrayRef(c, "x"), n(0), false)));
  }
  return { x: obj(entries), auto };
}

/** Histogram and temporal-histogram: counts per bin along X. */
export function emitHistogram(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x")];
  const axis = timeAxis(c, true);
  auto.push(...axis.auto);
  // A legacy histogram without a catalog id keeps a stray Y that sets its axis label, format and left margin.
  const stray = c.chart === "histogram" && has(c, "y");
  if (stray) auto.push(arrayStmt(c, "y"), stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  const x =
    c.chart === "temporal-histogram"
      ? axis.x
      : obj([e("label", k(c, "x")), e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x")))]);
  const marks: Expr[] = [
    P(
      "rectY",
      rowsRef(c),
      obj([spread(P("binX", obj([e("y", s("count"))]), obj([e("x", k(c, "x"))]))), e("fill", s(BASE))]),
    ),
    P("ruleY", arr([n(0)])),
  ];
  return {
    auto,
    marginLeft: stray ? ref("margenIzquierdo") : n(36),
    marginBottom: n(36),
    grid: c.resolved.grid,
    x,
    y: stray
      ? obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))])
      : obj([e("label", s(t("charts.axisLabels.frequency")))]),
    marks,
  };
}

/** line-chart, multi-series-line and area-chart. */
export function emitLine(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x"), yArrayStmt(c)];
  const colour = legendValue(c, "color");
  if (colour.stmt) auto.push(colour.stmt);
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));
  const axis = timeAxis(c, false);
  auto.push(...axis.auto);

  const xy = [e("x", k(c, "x")), e("y", k(c, "y"))];
  const marks: Expr[] = [];
  if (c.chart === "area-chart") {
    marks.push(P("areaY", rowsRef(c), obj([...xy, e("fill", fillOrBase(c))])));
    marks.push(P("line", rowsRef(c), obj([...xy, e("stroke", fillOrBase(c, BASE_STRONG))])));
  } else {
    marks.push(P("line", rowsRef(c), obj([...xy, e("stroke", fillOrBase(c))])));
  }
  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: n(36),
    grid: c.resolved.grid,
    x: axis.x,
    y: obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    color: has(c, "color") ? legendOption(colour.leg, ref("margenIzquierdo")) : undefined,
    marks,
  };
}
