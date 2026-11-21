import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import { CONTEXT_MENU_NODE_GROUPS } from "@/lib/nodeConfig";
import { CODE_CHART_CONFIG } from "@/lib/nodeKinds";
import AddAnalysisStepMenu from "./AddAnalysisStepMenu";

function setup() {
  const onAddNode = vi.fn();
  const onClose = vi.fn();
  render(
    <AddAnalysisStepMenu
      x={10}
      y={20}
      canvasX={100}
      canvasY={200}
      groups={CONTEXT_MENU_NODE_GROUPS}
      onAddNode={onAddNode}
      onClose={onClose}
    />
  );
  return { onAddNode, onClose, menu: screen.getByRole("menu", { name: t("canvas.addStepMenu.title") }) };
}

describe("AddAnalysisStepMenu", () => {
  it("lists every step type in Spanish with its description and no cancel item", () => {
    const { menu } = setup();
    const items = within(menu).getAllByRole("menuitem");
    expect(items).toHaveLength(CONTEXT_MENU_NODE_GROUPS.flatMap((group) => group.items).length);
    expect(within(menu).queryByRole("menuitem", { name: /cancel|cerrar/i })).toBeNull();
    expect(menu.textContent ?? "").not.toMatch(/cancel/i);

    const chart = within(menu).getByRole("menuitem", { name: t("nodeTypes.types.chart.label") });
    expect(chart).toHaveAccessibleDescription(t("nodeTypes.types.chart.description"));
    for (const group of CONTEXT_MENU_NODE_GROUPS) {
      expect(within(menu).getByRole("group", { name: group.label })).toBeInTheDocument();
    }
  });

  it("focuses the first item and is operable with the keyboard", async () => {
    const user = userEvent.setup();
    const { menu, onAddNode, onClose } = setup();
    const items = within(menu).getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{End}");
    expect(items[items.length - 1]).toHaveFocus();
    await user.keyboard("{Home}{Enter}");
    expect(onAddNode).toHaveBeenCalledWith(CONTEXT_MENU_NODE_GROUPS[0].items[0].type, { x: 100, y: 200 }, undefined);
    expect(onClose).toHaveBeenCalled();
  });

  it("offers «Crear gráfica desde código» after «JavaScript (avanzado)», with its description, and passes its config", async () => {
    const user = userEvent.setup();
    const { menu, onAddNode, onClose } = setup();
    const explore = within(menu).getByRole("group", { name: t("nodeTypes.groups.explore") });
    expect(within(explore).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      t("nodeTypes.types.table.label") + t("nodeTypes.types.table.description"),
      t("nodeTypes.types.chart.label") + t("nodeTypes.types.chart.description"),
    ]);
    const advanced = within(menu).getByRole("group", { name: t("nodeTypes.groups.advanced") });
    expect(within(advanced).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      t("nodeTypes.types.sql.label") + t("nodeTypes.types.sql.description"),
      t("nodeTypes.types.javascript.label") + t("nodeTypes.types.javascript.description"),
      "Crear gráfica desde código" + "Dibuja una gráfica con tu propio código de Observable Plot o d3.",
    ]);
    const code = within(menu).getByRole("menuitem", { name: "Crear gráfica desde código" });
    expect(code).toHaveAccessibleDescription("Dibuja una gráfica con tu propio código de Observable Plot o d3.");
    const ids = within(menu).getAllByRole("menuitem").flatMap((item) => [item.getAttribute("aria-labelledby"), item.getAttribute("aria-describedby")]);
    expect(new Set(ids).size).toBe(ids.length);
    await user.click(code);
    expect(onAddNode).toHaveBeenCalledWith("chart", { x: 100, y: 200 }, CODE_CHART_CONFIG);
    expect(onClose).toHaveBeenCalled();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const { onClose } = setup();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
