import { t } from "@/i18n";
import type { Expr, ObjEntry, Stmt } from "../ast";
import { chartTheme } from "../../chartTheme";
import {
  P, e, h, k, n, s, has, arrayRef, arrayStmt, rowsRef, reducerLit, axisWidthStmt, rotationStmt, legendValue, legendOption,
  ticksExpr, BASE, LINK, OUTLINE, INK, INK2,
  cond, lit, obj, ref, stmt, type EmitCtx, type PlotParts,
} from "./common";

/** Heatmap: one cell per (X, Y); the colour is the reduced value, or the count without a colour column. */
export function emitHeatmap(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x"), arrayStmt(c, "y")];
  if (has(c, "color")) auto.push(arrayStmt(c, "color"));
  auto.push(stmt("margenIzquierdo", h("margenParaNombres", arrayRef(c, "y"))));
  const ticks = true;
  if (ticks) auto.push(axisWidthStmt(false));
  auto.push(rotationStmt(c, h("giroAutomatico", arrayRef(c, "x"))));

  const xEntries: ObjEntry[] = [
    e("tickRotate", ref("giro")),
    e("label", k(c, "x")),
    e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x"))),
  ];
  if (ticks) xEntries.push(e("ticks", ticksExpr(arrayRef(c, "x"), ref("giro"), false)));

  const colorBase: ObjEntry[] = [e("zero", lit(true)), e("scheme", s("blues")), e("legend", lit(true))];
  const color = has(c, "color")
    ? obj([...colorBase, e("label", k(c, "color")), e("tickFormat", h("formatoDeNumeros", k(c, "color"), arrayRef(c, "color")))])
    : obj([...colorBase, e("label", s(t("charts.axisLabels.count")))]);

  const cell = (reducer: Expr, fill: Expr): Expr =>
    P(
      "cell",
      rowsRef(c),
      P(
        "group",
        obj([e("fill", reducer)]),
        obj([
          e("x", k(c, "x")),
          e("y", k(c, "y")),
          e("fill", fill),
          e("inset", n(0.5)),
          e("sort", obj([e("y", s("fill"))])),
        ]),
      ),
    );

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: h("margenParaEtiquetas", arrayRef(c, "x"), ref("giro")),
    grid: c.resolved.grid,
    x: obj(xEntries),
    y: obj([e("label", lit(null)), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    color,
    marks: [has(c, "color") ? cell(reducerLit(c), k(c, "color")) : cell(s("count"), s("count"))],
  };
}

/** Grid-cartogram: one square per row, placed by two grid columns. */
export function emitGridCartogram(c: EmitCtx): PlotParts {
  const hasLabel = has(c, "label");
  const cellArgs: Expr[] = [rowsRef(c), k(c, "x"), k(c, "y"), k(c, "color")];
  if (hasLabel) cellArgs.push(k(c, "label"));
  const auto: Stmt[] = [
    stmt("celdas", h("celdasDelCartograma", ...cellArgs)),
    stmt("razon", h("esRazon", ref("celdas"))),
    stmt("valoresDeCeldas", h("columna", ref("celdas"), s("valor"))),
  ];

  const scale = (...extra: ObjEntry[]): Expr =>
    obj([
      ...extra,
      e("legend", lit(true)),
      e("label", k(c, "color")),
      e("tickFormat", h("formatoDeNumeros", k(c, "color"), ref("valoresDeCeldas"))),
    ]);
  const color = cond(
    ref("razon"),
    scale(e("type", s("diverging-log")), e("pivot", n(1)), e("scheme", s("PiYG"))),
    scale(e("scheme", s("blues"))),
  );

  const textBase = (): ObjEntry[] => [e("x", s("x")), e("y", s("y"))];
  const centred = (): ObjEntry[] => [
    e("lineWidth", n(8)),
    e("textAnchor", s("middle")),
    e("lineAnchor", s("middle")),
  ];
  const marks: Expr[] = [
    P(
      "cell",
      ref("celdas"),
      obj([
        e("x", s("x")),
        e("y", s("y")),
        e("fill", s("valor")),
        e("inset", n(1)),
        e("stroke", s(OUTLINE)),
        e("strokeWidth", n(1)),
        e("tip", lit(true)),
        e("title", h("tituloDeCelda", ref("razon"))),
      ]),
    ),
  ];
  if (hasLabel) {
    marks.push(
      P(
        "text",
        ref("celdas"),
        obj([
          ...textBase(),
          e("text", s("etiqueta")),
          e("dy", n(c.resolved.showValues ? -5 : 0)),
          e("fontSize", n(chartTheme.fontSize.markSmall)),
          e("fontWeight", n(700)),
          ...centred(),
          e("fill", s(INK)),
        ]),
      ),
    );
  }
  if (c.resolved.showValues) {
    marks.push(
      P(
        "text",
        ref("celdas"),
        obj([
          ...textBase(),
          e("text", h("textoDeCelda", ref("razon"))),
          e("dy", n(hasLabel ? 8 : 0)),
          e("fontSize", n(hasLabel ? chartTheme.fontSize.markTiny : chartTheme.fontSize.mark)),
          e("fontWeight", n(hasLabel ? 500 : 700)),
          ...centred(),
          e("fill", s(hasLabel ? INK2 : INK)),
        ]),
      ),
    );
  }

  return {
    auto,
    marginLeft: n(12),
    marginBottom: n(12),
    marginTop: n(12),
    marginRight: n(12),
    grid: false,
    x: obj([e("axis", lit(null))]),
    y: obj([e("axis", lit(null))]),
    color,
    marks,
  };
}

/** Link-chart: a segment from a start point to an end point. */
export function emitLinkChart(c: EmitCtx): PlotParts {
  const auto: Stmt[] = [arrayStmt(c, "x"), arrayStmt(c, "y")];
  const colour = legendValue(c, "color");
  if (colour.stmt) auto.push(colour.stmt);
  auto.push(stmt("margenIzquierdo", h("margenParaCifras", arrayRef(c, "y"))));

  const marks: Expr[] = [
    P(
      "link",
      rowsRef(c),
      obj([
        e("x1", k(c, "x")),
        e("y1", k(c, "y")),
        e("x2", k(c, "x2")),
        e("y2", k(c, "y2")),
        e("stroke", has(c, "color") ? k(c, "color") : s(LINK)),
        e("strokeOpacity", n(0.7)),
      ]),
    ),
    P("dot", rowsRef(c), obj([e("x", k(c, "x2")), e("y", k(c, "y2")), e("fill", s(BASE)), e("r", n(4))])),
  ];
  if (has(c, "label")) {
    marks.push(
      P(
        "text",
        rowsRef(c),
        obj([e("x", k(c, "x2")), e("y", k(c, "y2")), e("text", k(c, "label")), e("dx", n(8)), e("textAnchor", s("start"))]),
      ),
    );
  }

  return {
    auto,
    marginLeft: ref("margenIzquierdo"),
    marginBottom: n(36),
    grid: c.resolved.grid,
    x: obj([e("label", k(c, "x")), e("tickFormat", h("formatoDeEje", k(c, "x"), arrayRef(c, "x")))]),
    y: obj([e("label", k(c, "y")), e("tickFormat", h("formatoDeEje", k(c, "y"), arrayRef(c, "y")))]),
    color: has(c, "color") ? legendOption(colour.leg, ref("margenIzquierdo")) : undefined,
    marks,
  };
}
