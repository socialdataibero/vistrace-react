import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { getFaqItems, getGettingStartedSteps, getStepTypeGlossary } from "./helpContent";
import { CODE_CHART_ICON } from "./iconography";
import { WELCOME_DISMISSED_KEY } from "@/components/help/WelcomeDialog";

describe("help copy", () => {
  const all = [...getGettingStartedSteps(), ...getFaqItems()].map((i) => i.body).join("\n");
  it("lists only upload formats the app accepts", () => {
    expect(all).not.toMatch(/Excel/i);
    expect(all).toContain("CSV, TSV, JSON, Parquet, GeoJSON o TopoJSON");
  });
  it("quotes the real share menu label and the single-use link", () => {
    expect(all).toContain("«Compartir página (solo lectura)»");
    expect(all).toMatch(/una sola vez, dentro de las próximas 24 horas/);
    expect(all).toMatch(/recarga o cierra la página/);
    expect(all).not.toMatch(/durante 24 horas/);
  });
  it("states the versions and copy facts", () => {
    expect(all).toMatch(/20 más recientes/);
    expect(all).toMatch(/100,000 filas/);
    expect(all).toMatch(/todos tus análisis, incluidas las copias automáticas «Antes de abrir…»/);
  });
  it("does not tie saving safety to the label and warns about opening a copy", () => {
    expect(all).not.toMatch(/deje de decir/);
    expect(all).toMatch(/espera unos segundos antes de cerrar/);
    expect(all).toMatch(/al abrirla se eliminan las tablas subidas/);
  });
  it("undo help uses the same condition as the dialogs", () => {
    expect(t("help.gettingStarted.tip", { undo: "Ctrl+Z" })).toMatch(/mientras no recargues la página/);
    expect(t("help.gettingStarted.tip", { undo: "Ctrl+Z" })).toMatch(/últimos 100 cambios/);
  });
});

describe("step type glossary", () => {
  it("has unique keys and lists the code chart last, right after JavaScript, without a shortcut", () => {
    const glossary = getStepTypeGlossary();
    const keys = glossary.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(glossary).toHaveLength(10);
    const javascriptIndex = keys.indexOf("javascript");
    expect(javascriptIndex).toBe(keys.length - 2);
    expect(glossary[javascriptIndex + 1]).toEqual({
      key: "chart-code",
      type: "chart",
      label: "Crear gráfica desde código",
      description: "Dibuja una gráfica con tu propio código de Observable Plot o d3.",
      icon: CODE_CHART_ICON,
    });
    expect(glossary[keys.indexOf("chart")].shortcut).toBe("C");
  });
});

describe("welcome key", () => {
  it("survives logout (not a vistrace-/vizcanvas- key)", () => {
    expect(WELCOME_DISMISSED_KEY).toBe("vt-ui:welcome-dismissed:v1");
    expect(WELCOME_DISMISSED_KEY).not.toMatch(/^(vistrace|vizcanvas)-/);
  });
});
