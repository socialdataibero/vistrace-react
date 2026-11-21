import { describe, expect, it } from "vitest";
import {
  CODE_CHART_PALETTE_ITEM,
  CONTEXT_MENU_NODE_GROUPS,
  CONTEXT_MENU_NODE_TYPES,
  getDefaultNodeConfig,
  getNodePaletteItem,
  NODE_SHORTCUTS,
  TOOLBAR_NODE_GROUPS,
  TOOLBAR_NODE_TYPES,
} from "./nodeConfig";
import { CODE_CHART_ICON, getNodeTypeIcon } from "./iconography";
import { CODE_CHART_CONFIG } from "./nodeKinds";
import { t } from "@/i18n";

describe("node palette", () => {
  const items = TOOLBAR_NODE_GROUPS.flatMap((group) => group.items);

  it("every palette item has a unique key", () => {
    const keys = items.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("the plain steps keep key = type, their description and no config", () => {
    for (const item of TOOLBAR_NODE_TYPES) {
      expect(item.key).toBe(item.type);
      expect(item.description).toBe(t(`nodeTypes.types.${item.type}.description`));
      expect(item.config).toBeUndefined();
      expect(item.icon).toBe(getNodeTypeIcon(item.type));
    }
    expect(TOOLBAR_NODE_TYPES).toHaveLength(9);
  });

  it("«Explorar» lists table and chart; «Avanzado» lists SQL, JavaScript and the code chart, in that order", () => {
    const explore = TOOLBAR_NODE_GROUPS.find((group) => group.id === "explore");
    expect(explore?.items.map((item) => item.key)).toEqual(["table", "chart"]);
    const advanced = TOOLBAR_NODE_GROUPS.find((group) => group.id === "advanced");
    expect(advanced?.items.map((item) => item.key)).toEqual(["sql", "javascript", "chart-code"]);
  });

  it("the code chart item creates a chart step with the code variant config", () => {
    expect(CODE_CHART_PALETTE_ITEM).toMatchObject({
      key: "chart-code",
      type: "chart",
      icon: CODE_CHART_ICON,
      label: "Crear gráfica desde código",
      description: "Dibuja una gráfica con tu propio código de Observable Plot o d3.",
    });
    expect(CODE_CHART_PALETTE_ITEM.config).toBe(CODE_CHART_CONFIG);
    expect(CODE_CHART_PALETTE_ITEM.shortcut).toBeUndefined();
  });

  it("the context menus use the same groups, and the type lists keep their meaning", () => {
    expect(CONTEXT_MENU_NODE_GROUPS).toBe(TOOLBAR_NODE_GROUPS);
    expect(new Set(CONTEXT_MENU_NODE_TYPES).size).toBe(CONTEXT_MENU_NODE_TYPES.length);
    expect([...CONTEXT_MENU_NODE_TYPES].sort()).toEqual(TOOLBAR_NODE_TYPES.map((item) => item.type).sort());
    expect(getNodePaletteItem("chart").label).toBe("Crear gráfica");
    expect(getNodePaletteItem("chart").shortcut).toBe("C");
    expect(NODE_SHORTCUTS.c).toBe("chart");
    expect(Object.values(NODE_SHORTCUTS)).toHaveLength(7);
    expect(getDefaultNodeConfig("chart")).toEqual({});
  });
});
