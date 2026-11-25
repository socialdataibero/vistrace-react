/**
 * Tema de las gráficas: único lugar para cambiar el aspecto de las gráficas.
 *
 * Aquí tienen nombre los colores, tamaños de letra y rellenos de mapa que usan hoy los constructores
 * (chartUtils.ts y chartTypes/*). Los valores son los mismos que antes de crear este módulo: moverlos
 * aquí no cambia nada de lo que se dibuja. Para restilizar las gráficas en el futuro, cambia los
 * valores de este archivo y no los literales dentro de cada gráfica.
 *
 * Quedan fuera (siguen como literales) y se pueden mover después:
 *  - los esquemas de color que Plot elige solo ("blues", "greens", "PiYG" y la paleta categórica por omisión de las demás gráficas);
 *  - el CSS de la leyenda compacta (chartUtils.compactSwatchLegendMarkup, 9px) y `.chart-container*` en globals.css;
 *  - las tallas de letra y los espaciados de las leyendas de picos (chartUtils.buildSpikeLegendMarks).
 */

export const chartTheme = {
  colors: {
    /** Color de las marcas cuando la gráfica no tiene columna de color. */
    base: "#14b8a6",
    /** Trazo de la línea sobre un área del mismo color base. */
    baseStrong: "#0d9488",
    /** Texto y relleno oscuro sobre fondo claro (etiquetas, nodos de Sankey, puntos de ubicación). */
    ink: "#0f172a",
    /** Texto secundario dentro de la gráfica (etiqueta pequeña del cartograma). */
    inkSecondary: "#475467",
    /** Texto claro sobre fondo oscuro. */
    inkOnDark: "#ffffff",
    /** Línea del cero en barras, franjas y enlaces sin color propio. */
    zeroLine: "#94a3b8",
    /** Trazo por omisión de los enlaces (mismo gris que la línea del cero). */
    linkStroke: "#94a3b8",
    /** Barra de cascada que suma. */
    waterfallIncrease: "#10b981",
    /** Barra de cascada que resta. */
    waterfallDecrease: "#ef4444",
    /** Contorno de las celdas y de las burbujas (separa las marcas entre sí). */
    markOutline: "#ffffff",
    /** Pico y leyenda de picos cuando no hay columna de color. */
    spike: "red",
    /** Relleno de las marcas del diagrama de Sankey (con opacidad baja). */
    flowBand: "#0f172a",
    /** Texto de la gráfica en el entorno aislado (el color de texto de «Crear gráfica»). */
    text: "#1a1a2e",
    /** Fondo blanco de la gráfica en el entorno aislado. */
    paper: "#ffffff",
  },
  map: {
    /** Relleno y contorno de la base geográfica del mapa de burbujas. */
    bubbleLandFill: "#f8fafc",
    bubbleLandStroke: "#e2e8f0",
    /** Relleno y contorno de la base geográfica del mapa de picos. */
    spikeLandFill: "#e0e0e0",
    spikeLandStroke: "white",
    /** Relleno y contorno de la tierra firme del mapa de arcos. */
    arcLandFill: "#f8fafc",
    arcLandStroke: "#cbd5e1",
    /** Punto de cada ubicación en el mapa de arcos. */
    arcLocationDot: "#0f172a",
  },
  fontSize: {
    /** Tamaño de letra de toda la gráfica (ejes y leyendas). */
    base: "10px",
    /** Etiquetas dibujadas dentro de las marcas (mapa de árbol, cartograma, cascada). */
    mark: 10,
    markSmall: 9,
    markTiny: 8.5,
  },
  /**
   * Paleta categórica (la misma que Plot 0.6.x usa por omisión, "observable10"). El mapa de árbol la
   * pasa explícitamente como `color.range`, así la paleta que se supone para elegir la letra legible
   * y la que se dibuja son siempre la misma. Las demás gráficas siguen con el valor por omisión de Plot,
   * que tiene los mismos colores.
   */
  categoricalDefault: [
    "#4269d0",
    "#efb118",
    "#ff725c",
    "#6cc5b0",
    "#3ca951",
    "#ff8ab7",
    "#a463f2",
    "#97bbf5",
    "#9c6b4e",
    "#9498a0",
  ],
} as const;

export type ChartTheme = typeof chartTheme;
