import { describe, expect, it } from "vitest";
import { es } from "./index";

// The notes about code charts and the privacy sentence of the assistant settings, word for word.
const PLAN_TEXTS: Record<string, string> = {
  codeChartNoCode: "La gráfica desde código llegó sin código; el paso muestra su código inicial.",
  codeChartLong: "El código de la gráfica es muy largo ({count} caracteres); revisa que no traiga datos pegados.",
  codeChartBareSerie:
    "El código usa T.serie sin respaldo; ese color no existe en el entorno de gráficas y las marcas pueden salir negras.",
  codeChartAssignsPalette:
    "El código modifica la paleta T; los colores pueden cambiar cada vez que la gráfica se vuelve a dibujar.",
  replaceNotFound: "No encontré la gráfica desde código que había que cambiar; la agregué como una gráfica nueva.",
  replaceSkipped: "La gráfica que había que cambiar ya no está en esta página; su código quedó como estaba.",
  summaryReplaced: "Propuse un cambio al código de la gráfica.",
  codeChartReplaced: "Cambié el código en el mismo paso. Para deshacerlo, haz clic en el lienzo y pulsa {undo}.",
  codeChartDrawn: "La gráfica se dibujó.",
  codeChartFailed: "La gráfica no se dibujó. {detail} Escribe «arréglala» y la corrijo en el mismo paso.",
  codeChartPending: "La gráfica todavía no termina de dibujarse; revísala en su paso.",
  codeChartNoData: "La gráfica no recibió datos: el paso anterior («{step}») no dio resultados.",
  replaceNeedsNewChart:
    "El asistente quiso cambiar a la vez los datos y el código de esa gráfica; en el mismo paso solo puede cambiar el código, así que no cambié nada. Pídele que la haga como gráfica nueva.",
  replaceNoCode: "El asistente quiso cambiar una gráfica pero no mandó código; no cambié nada en ella.",
  codeChartFrameFailed: "La gráfica no se dibujó. {detail}",
  codeChartNotShown:
    "La gráfica no está a la vista (su paso está plegado o fuera de la presentación); ábrela para ver si se dibuja.",
};

const PRIVACY_LAST_SENTENCE =
  "Al proveedor se envían nombres de tablas y columnas, un resumen de los pasos, la conversación y el código de una gráfica desde código cuando la hay; las filas de tus datos no salen.";

describe("assistant plan texts", () => {
  it.each(Object.entries(PLAN_TEXTS))("ai.plan.%s says exactly what it should", (key, text) => {
    expect((es.ai.plan as Record<string, unknown>)[key]).toBe(text);
  });

  it("no longer has the note that kept a replaced chart's data", () => {
    expect(es.ai.plan).not.toHaveProperty("replaceKeepsInput");
  });

  it("no longer has the panel sentence about collecting conversations", () => {
    expect(es.ai.panel).not.toHaveProperty("privacy");
  });

  it("ends the privacy text of the assistant settings with what is sent to the provider", () => {
    expect(es.ai.settings.privacy.endsWith(` ${PRIVACY_LAST_SENTENCE}`)).toBe(true);
  });
});
