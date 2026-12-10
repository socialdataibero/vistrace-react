import * as React from "react";

/*
 * Íconos de los tipos de gráfica del selector «Tipo» de «Crear gráfica».
 * Rellenos en dos tonos: cada forma pinta solo con var(--vt-chart-icon-strong) o var(--vt-chart-icon-soft)
 * (definidas en src/styles/tokens.css). Los colores los decide quien los muestra (la ficha del selector, en
 * src/styles/a11y.css), nunca el dibujo. Cada dibujo es copia fiel de
 * dev-local/iconos-de-grafica/final/<id del tipo>.svg; el comentario de cada uno dice cuál.
 */

type IconElementName = "rect" | "circle" | "path" | "polygon";
type IconNode = ReadonlyArray<readonly [elementName: IconElementName, attrs: Record<string, string>]>;

export type ChartIconProps = React.ComponentPropsWithoutRef<"svg"> & {
  size?: number | string;
};

const createChartIcon = (name: string, iconNode: IconNode) => {
  const Component = React.forwardRef<SVGSVGElement, ChartIconProps>(({ size = 24, children, ...props }, ref) => (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {iconNode.map(([elementName, attrs], index) =>
        React.createElement(elementName, { key: `${name}-${index}`, ...attrs })
      )}
      {children}
    </svg>
  ));
  Component.displayName = name;
  return Component;
};

// vertical-bar.svg
export const ChartColumns = createChartIcon("ChartColumns", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "4", y: "11", width: "4", height: "9", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "10", y: "4", width: "4", height: "16", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "16", y: "8", width: "4", height: "12", fill: "var(--vt-chart-icon-strong)" }],
]);

// horizontal-bar.svg
export const ChartBars = createChartIcon("ChartBars", [
  ["rect", { x: "2", y: "2", width: "2", height: "20", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "4", y: "3", width: "17", height: "5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "4", y: "9.5", width: "12", height: "5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "4", y: "16", width: "7", height: "5", fill: "var(--vt-chart-icon-strong)" }],
]);

// grouped-bar.svg
export const ChartGrouped = createChartIcon("ChartGrouped", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "3", y: "9", width: "3.5", height: "11", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "6.5", y: "13", width: "3.5", height: "7", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "14", y: "4", width: "3.5", height: "16", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "17.5", y: "8", width: "3.5", height: "12", fill: "var(--vt-chart-icon-soft)" }],
]);

// histogram.svg
export const ChartHistogram = createChartIcon("ChartHistogram", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["path", { d: "M3 20V13H6V5H9V8H12V11.5H15V15H18V17H21V20Z", fill: "var(--vt-chart-icon-strong)" }],
]);

// stacked-bar.svg
export const ChartStacked = createChartIcon("ChartStacked", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "4", y: "14", width: "4", height: "6", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "4", y: "7", width: "4", height: "6", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "10", y: "11", width: "4", height: "9", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "10", y: "3", width: "4", height: "7", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "16", y: "13", width: "4", height: "7", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "16", y: "9", width: "4", height: "3", fill: "var(--vt-chart-icon-soft)" }],
]);

// temporal-histogram.svg
export const ChartTemporal = createChartIcon("ChartTemporal", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2.5", y: "14", width: "1.5", height: "6", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "5", y: "10", width: "1.5", height: "10", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "7.5", y: "12", width: "1.5", height: "8", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "10", y: "6", width: "1.5", height: "14", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "12.5", y: "9", width: "1.5", height: "11", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "15", y: "4", width: "1.5", height: "16", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "17.5", y: "11", width: "1.5", height: "9", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "20", y: "8", width: "1.5", height: "12", fill: "var(--vt-chart-icon-strong)" }],
]);

// line-chart.svg
export const ChartLine = createChartIcon("ChartLine", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["path", { d: "M3.5 16L8 9L12 12.5L17 5.5L20.5 8.5", fill: "none", stroke: "var(--vt-chart-icon-strong)", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }],
]);

// multi-series-line.svg
export const ChartMultiLine = createChartIcon("ChartMultiLine", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["path", { d: "M3.5 6L8 9L13 7.5L20.5 15", fill: "none", stroke: "var(--vt-chart-icon-soft)", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }],
  ["path", { d: "M3.5 16L8 13L13 14L20.5 5", fill: "none", stroke: "var(--vt-chart-icon-strong)", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }],
]);

// area-chart.svg
export const ChartArea = createChartIcon("ChartArea", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["path", { d: "M3.5 20V15L8 9L12 12L17 5L20.5 8V20Z", fill: "var(--vt-chart-icon-soft)" }],
  ["path", { d: "M3.5 15L8 9L12 12L17 5L20.5 8", fill: "none", stroke: "var(--vt-chart-icon-strong)", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }],
]);

// scatterplot.svg
export const ChartScatter = createChartIcon("ChartScatter", [
  ["rect", { x: "2", y: "2", width: "2", height: "18", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "8", cy: "16", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "10", cy: "11", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "13.5", cy: "14", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "15", cy: "8.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "19", cy: "5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "19", cy: "11.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
]);

// bubble-chart.svg
export const ChartBubble = createChartIcon("ChartBubble", [
  ["rect", { x: "2", y: "2", width: "2", height: "18", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "14", cy: "9", r: "5", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "8", cy: "15.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "18.5", cy: "16.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "7.5", cy: "6.5", r: "1.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// dot-comparison.svg
export const ChartDotPlot = createChartIcon("ChartDotPlot", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "4.5", cy: "15", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "4.5", cy: "9", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "9.5", cy: "11", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "9.5", cy: "5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "14.5", cy: "16.5", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "14.5", cy: "11", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "19.5", cy: "12.5", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "19.5", cy: "6.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
]);

// beeswarm.svg
export const ChartBeeswarm = createChartIcon("ChartBeeswarm", [
  ["circle", { cx: "4", cy: "12", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "8", cy: "12", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "12", cy: "12", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "16", cy: "12", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "20", cy: "12", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "6", cy: "8", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "10", cy: "8", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "14", cy: "8", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "18", cy: "8", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "6", cy: "16", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "10", cy: "16", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "14", cy: "16", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "18", cy: "16", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "12", cy: "4", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "12", cy: "20", r: "2", fill: "var(--vt-chart-icon-strong)" }],
]);

// box-plot.svg
export const ChartBoxPlot = createChartIcon("ChartBoxPlot", [
  ["rect", { x: "4", y: "3", width: "4", height: "1.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "5.5", y: "4.5", width: "1", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "3", y: "8", width: "6", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "3", y: "13", width: "6", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "5.5", y: "17", width: "1", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "4", y: "20.5", width: "4", height: "1.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "16", y: "3", width: "4", height: "1.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "17.5", y: "4.5", width: "1", height: "1.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "15", y: "6", width: "6", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "15", y: "10.5", width: "6", height: "5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "17.5", y: "15.5", width: "1", height: "3", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "16", y: "18.5", width: "4", height: "1.5", fill: "var(--vt-chart-icon-soft)" }],
]);

// faceted-dodge.svg
export const ChartFaceted = createChartIcon("ChartFaceted", [
  ["rect", { x: "2", y: "20", width: "9", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "13", y: "20", width: "9", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "6.5", cy: "17.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "4", cy: "14", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "9", cy: "14", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "6.5", cy: "10.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "15", cy: "17.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "20", cy: "17.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "17.5", cy: "14", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "15", cy: "10.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "20", cy: "10.5", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "17.5", cy: "7", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "17.5", cy: "3.5", r: "1.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// barcode-strip-plot.svg
export const ChartStrip = createChartIcon("ChartStrip", [
  ["rect", { x: "2", y: "2", width: "2", height: "20", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "6", y: "3.5", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "9", y: "3.5", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "10.5", y: "3.5", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "14", y: "3.5", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "18", y: "3.5", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "20", y: "3.5", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "5.5", y: "13", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "7.5", y: "13", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "12", y: "13", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "13.5", y: "13", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "17", y: "13", width: "1.5", height: "7.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// heatmap.svg
export const ChartHeatmap = createChartIcon("ChartHeatmap", [
  ["rect", { x: "2", y: "2", width: "6", height: "6", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "9", y: "2", width: "6", height: "6", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "16", y: "2", width: "6", height: "6", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2", y: "9", width: "6", height: "6", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "9", y: "9", width: "6", height: "6", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "16", y: "9", width: "6", height: "6", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2", y: "16", width: "6", height: "6", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "9", y: "16", width: "6", height: "6", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "16", y: "16", width: "6", height: "6", fill: "var(--vt-chart-icon-soft)" }],
]);

// treemap.svg
export const ChartTreemap = createChartIcon("ChartTreemap", [
  ["rect", { x: "2", y: "2", width: "11", height: "20", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "14", y: "2", width: "8", height: "11", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "14", y: "14", width: "4", height: "8", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "19", y: "14", width: "3", height: "8", fill: "var(--vt-chart-icon-soft)" }],
]);

// waffle-chart.svg
export const ChartWaffle = createChartIcon("ChartWaffle", [
  ["rect", { x: "3", y: "3", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "8", y: "3", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "13", y: "3", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "18", y: "3", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "3", y: "8", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "8", y: "8", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "13", y: "8", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "18", y: "8", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "3", y: "13", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "8", y: "13", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "13", y: "13", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "18", y: "13", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "3", y: "18", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "8", y: "18", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "13", y: "18", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "18", y: "18", width: "3.5", height: "3.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// waterfall-chart.svg
export const ChartWaterfall = createChartIcon("ChartWaterfall", [
  ["rect", { x: "2", y: "20", width: "20", height: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2", y: "4", width: "3.5", height: "16", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "6", y: "4", width: "3.5", height: "4.5", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "10", y: "8.5", width: "3.5", height: "4", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "14", y: "12.5", width: "3.5", height: "3", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "18", y: "15.5", width: "3.5", height: "4.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// world-choropleth.svg
export const ChartChoropleth = createChartIcon("ChartChoropleth", [
  ["polygon", { points: "2,9 6,4 10,4 9,9 11,13 8,18 6,18 2,14", fill: "var(--vt-chart-icon-strong)" }],
  ["polygon", { points: "10,4 13,4 15,6 19,6 22,9 22,13 16,11 12.5,13 11,18 8,18 11,13 9,9", fill: "var(--vt-chart-icon-soft)" }],
  ["polygon", { points: "12.5,13 16,11 22,13 18,17 18,21 13,21 11,18", fill: "var(--vt-chart-icon-strong)" }],
]);

// dot-map.svg
export const ChartBubbleMap = createChartIcon("ChartBubbleMap", [
  ["path", { d: "M2 9L6 4H13L15 6H19L22 9V13L18 17V21H13L11 18H6L2 14Z", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "8", cy: "10", r: "3", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "16.5", cy: "11", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "14.5", cy: "17", r: "2", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "5.5", cy: "14.5", r: "1.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// spike-map.svg
export const ChartSpikeMap = createChartIcon("ChartSpikeMap", [
  ["path", { d: "M2 15L5 12H12L14 14H18L22 16V18L19 21H6L2 18Z", fill: "var(--vt-chart-icon-soft)" }],
  ["polygon", { points: "4.5,17 6,8 7.5,17", fill: "var(--vt-chart-icon-strong)" }],
  ["polygon", { points: "9.5,17 11,3 12.5,17", fill: "var(--vt-chart-icon-strong)" }],
  ["polygon", { points: "14,18 15.5,10 17,18", fill: "var(--vt-chart-icon-strong)" }],
  ["polygon", { points: "17.5,18 19,13 20.5,18", fill: "var(--vt-chart-icon-strong)" }],
]);

// grid-cartogram.svg
export const ChartCartogram = createChartIcon("ChartCartogram", [
  ["rect", { x: "2", y: "2", width: "4", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "7", y: "2", width: "4", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "12", y: "2", width: "4", height: "4", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "2", y: "7", width: "4", height: "4", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "7", y: "7", width: "4", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "12", y: "7", width: "4", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "17", y: "7", width: "4", height: "4", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "7", y: "12", width: "4", height: "4", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "12", y: "12", width: "4", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "12", y: "17", width: "4", height: "4", fill: "var(--vt-chart-icon-soft)" }],
]);

// link-chart.svg
export const ChartLink = createChartIcon("ChartLink", [
  ["path", { d: "M5 5L19 17.5", fill: "none", stroke: "var(--vt-chart-icon-strong)", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }],
  ["path", { d: "M5 12L19 5", fill: "none", stroke: "var(--vt-chart-icon-strong)", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }],
  ["path", { d: "M5 19L19 11.5", fill: "none", stroke: "var(--vt-chart-icon-strong)", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }],
  ["circle", { cx: "5", cy: "5", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "5", cy: "12", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "5", cy: "19", r: "2", fill: "var(--vt-chart-icon-soft)" }],
  ["circle", { cx: "19", cy: "5", r: "2.5", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "19", cy: "11.5", r: "2.5", fill: "var(--vt-chart-icon-strong)" }],
  ["circle", { cx: "19", cy: "17.5", r: "2.5", fill: "var(--vt-chart-icon-strong)" }],
]);

// sankey-diagram.svg
export const ChartSankey = createChartIcon("ChartSankey", [
  ["rect", { x: "2", y: "7", width: "3", height: "10", fill: "var(--vt-chart-icon-strong)" }],
  ["path", { d: "M5 7C12 7 12 2 19 2V6C12 6 12 11 5 11Z", fill: "var(--vt-chart-icon-soft)" }],
  ["path", { d: "M5 12C12 12 12 16.5 19 16.5V21.5C12 21.5 12 17 5 17Z", fill: "var(--vt-chart-icon-soft)" }],
  ["rect", { x: "19", y: "2", width: "3", height: "4", fill: "var(--vt-chart-icon-strong)" }],
  ["rect", { x: "19", y: "16.5", width: "3", height: "5", fill: "var(--vt-chart-icon-strong)" }],
]);

export const chartIconRegistry = {
  ChartColumns,
  ChartBars,
  ChartGrouped,
  ChartHistogram,
  ChartStacked,
  ChartTemporal,
  ChartLine,
  ChartMultiLine,
  ChartArea,
  ChartScatter,
  ChartBubble,
  ChartDotPlot,
  ChartBeeswarm,
  ChartBoxPlot,
  ChartFaceted,
  ChartStrip,
  ChartHeatmap,
  ChartTreemap,
  ChartWaffle,
  ChartWaterfall,
  ChartChoropleth,
  ChartBubbleMap,
  ChartSpikeMap,
  ChartCartogram,
  ChartLink,
  ChartSankey,
} as const;

export type ChartIconName = keyof typeof chartIconRegistry;
