import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { getFaqItems, getGettingStartedSteps } from "./helpContent";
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

describe("welcome key", () => {
  it("survives logout (not a vistrace-/vizcanvas- key)", () => {
    expect(WELCOME_DISMISSED_KEY).toBe("vt-ui:welcome-dismissed:v1");
    expect(WELCOME_DISMISSED_KEY).not.toMatch(/^(vistrace|vizcanvas)-/);
  });
});
