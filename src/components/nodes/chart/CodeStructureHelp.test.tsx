import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { t } from "@/i18n";
import CodeStructureHelp, { SHOW_CODE_STRUCTURE_HELP } from "./CodeStructureHelp";

const button = () => screen.getByRole("button", { name: "Estructura del código" });
const RULES = ["ruleFilas", "rulePlot", "ruleOrder", "ruleData", "ruleInput"] as const;

describe("CodeStructureHelp", () => {
  it("is a constant the owner can switch", () => {
    expect(typeof SHOW_CODE_STRUCTURE_HELP).toBe("boolean");
  });

  it("the button is named «Estructura del código» and announces a dialog", () => {
    render(<CodeStructureHelp />);
    expect(button().getAttribute("aria-haspopup")).toBe("dialog");
    expect(button().getAttribute("type")).toBe("button");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a small text link with its icon: its name is its visible text, with the look of «Ejecutar» and a 24 px target", () => {
    render(<CodeStructureHelp />);
    const trigger = button();
    expect(trigger.textContent).toBe(t("charts.codeStep.help.button"));
    expect(trigger.hasAttribute("aria-label")).toBe(false);
    const icon = trigger.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    const classes = trigger.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["inline-flex", "items-center", "gap-1", "text-[11px]", "font-semibold", "text-link-run-ink", "hover:text-link-run-ink-hover", "min-h-6", "whitespace-nowrap"]));
    expect(classes).not.toContain("-my-1");
    expect(classes).not.toContain("w-6");
  });

  it("opens a dialog with the template and the five rules", () => {
    render(<CodeStructureHelp />);
    fireEvent.click(button());
    const dialog = screen.getByRole("dialog", { name: "Estructura del código de la gráfica" });
    expect(dialog.textContent).toContain("// Filas: <columna> (<tipo>), …; una fila por <unidad>");
    expect(dialog.textContent).toContain(
      "// Filas: <columna> (<tipo>), …; una fila por <unidad>\n// Tablas: <de qué tabla o tablas salen las filas; si son dos, cómo se unen>\n// SQL: ",
    );
    const template = dialog.querySelector("pre");
    expect(template?.textContent).toBe(t("charts.codeStep.help.template"));
    expect(dialog.textContent).toContain(t("charts.codeStep.help.intro"));
    const items = within(dialog).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(RULES.map((rule) => t(`charts.codeStep.help.${rule}`)));
  });

  it("the Plot rule names the line for zero rows in plain words (if (!datos.length)), without the word «guarda»", () => {
    render(<CodeStructureHelp />);
    fireEvent.click(button());
    const items = within(screen.getByRole("dialog")).getAllByRole("listitem");
    const text = items[RULES.indexOf("rulePlot")].textContent ?? "";
    expect(text).toContain("if (!datos.length)");
    expect(text).not.toContain("guarda");
  });

  it("the row rule says 250 rows with no JavaScript exception (a JavaScript step also receives at most 250)", () => {
    render(<CodeStructureHelp />);
    fireEvent.click(button());
    const items = within(screen.getByRole("dialog")).getAllByRole("listitem");
    expect(items[RULES.indexOf("ruleInput")].textContent).toBe(
      "Este paso recibe un solo paso anterior y hasta 250 filas. Une dos tablas antes con «Unir tablas»; agrupa y filtra en una «Consulta SQL».",
    );
  });

  it("the template wraps its long lines instead of hiding them behind a sideways scroll («// Tablas:» is wider than the dialog)", () => {
    render(<CodeStructureHelp />);
    fireEvent.click(button());
    const classes = (screen.getByRole("dialog").querySelector("pre")?.className ?? "").split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["whitespace-pre-wrap", "break-words"]));
    expect(classes).not.toContain("whitespace-pre");
    expect(classes).not.toContain("overflow-x-auto");
  });

  it("«Cerrar» closes it and focus returns to the button", () => {
    render(<CodeStructureHelp />);
    fireEvent.click(button());
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.actions.close") }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("Escape closes it and focus returns to the button", () => {
    render(<CodeStructureHelp />);
    fireEvent.click(button());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button());
  });
});
