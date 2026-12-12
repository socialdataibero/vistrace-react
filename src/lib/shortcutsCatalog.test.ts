import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { formatCombo, formatKeyToken, GESTURES, SHORTCUT_GROUPS } from "./shortcutsCatalog";

const MOUSE_WORDS = /clic|click|arrastr|drag|rueda|scroll|pellizc|trackpad|ratón|mouse/i;

describe("shortcutsCatalog", () => {
  const entries = SHORTCUT_GROUPS.flatMap((group) => group.shortcuts);

  it("gives every group a Spanish title and every entry a label and a combo", () => {
    for (const group of SHORTCUT_GROUPS) {
      expect(group.title).toBeTruthy();
      expect(group.title).not.toMatch(/^canvas\./);
    }
    for (const entry of entries) {
      expect(entry.label).toBeTruthy();
      expect(entry.label).not.toMatch(/^canvas\./);
      expect(entry.combos.length).toBeGreaterThan(0);
      for (const combo of entry.combos) expect(combo.length).toBeGreaterThan(0);
    }
  });

  it("has unique ids", () => {
    const ids = entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never lists a mouse gesture as a keyboard shortcut", () => {
    for (const entry of entries) {
      expect(entry.label).not.toMatch(MOUSE_WORDS);
      for (const combo of entry.combos) {
        for (const token of combo) expect(token).not.toMatch(MOUSE_WORDS);
      }
    }
  });

  it("lists the agreed new shortcuts", () => {
    const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry.combos]));
    // "=" is not advertised: on Spanish layouts it is Shift+0 (zoom 100 %).
    expect(byId["zoom-in"]).toEqual([["+"]]);
    expect(byId["zoom-reset"]).toEqual([["Shift", "0"]]);
    expect(byId["pan-view"]).toEqual([["ArrowUp"], ["ArrowDown"], ["ArrowLeft"], ["ArrowRight"]]);
    expect(byId["zoom-out"]).toEqual([["-"]]);
    expect(byId["zoom-fit"]).toEqual([["Shift", "1"]]);
    expect(byId["add-step-menu"]).toEqual([["A"]]);
    expect(byId["step-menu"]).toEqual([["Shift", "F10"], ["ContextMenu"]]);
    expect(byId.help).toEqual([["?"]]);
    expect(byId["add-from"]).toEqual([["F"]]);
  });

  it("lists the keyboard paths for resizing a step and for selecting several", () => {
    const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry.combos]));
    expect(byId.resize).toEqual([["Alt", "Shift", "Arrows"]]);
    expect(byId["toggle-selection"]).toEqual([["Shift", "Space"]]);
    expect(byId["select-all"]).toEqual([["Mod", "A"]]);
    expect(formatKeyToken("Arrows", false)).toBe("Flechas");
    expect(formatCombo(["Alt", "Shift", "Arrows"], false)).toBe("Alt+Mayús+Flechas");
    expect(formatCombo(["Alt", "Shift", "Arrows"], true)).toBe("⌥⇧Flechas");
  });

  it("documents that Escape clears the selection, which is what lets the arrows pan again", () => {
    const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
    expect(byId["clear-selection"].combos).toEqual([["Escape"]]);
    expect(byId["clear-selection"].label).toBe(t("canvas.shortcuts.clearSelection"));
    expect(byId["pan-view"].label).toMatch(/Esc quita la selección/);
    const pan = GESTURES.find((gesture) => gesture.id === "pan");
    expect(pan?.keyboardAlternative).toMatch(/Esc quita la selección/);
  });

  it("describes gestures in Spanish", () => {
    expect(GESTURES.length).toBeGreaterThan(0);
    for (const gesture of GESTURES) {
      expect(gesture.label).toBeTruthy();
      expect(gesture.gesture).toBeTruthy();
      expect(gesture.label).not.toMatch(/^canvas\./);
    }
  });

  it("formats keys per platform", () => {
    expect(formatKeyToken("Mod", true)).toBe("⌘");
    expect(formatKeyToken("Mod", false)).toBe("Ctrl");
    expect(formatKeyToken("Shift", false)).toBe("Mayús");
    expect(formatKeyToken("Shift", true)).toBe("⇧");
    expect(formatKeyToken("Delete", false)).toBe("Supr");
    expect(formatKeyToken("Z", false)).toBe("Z");
    expect(formatCombo(["Mod", "Shift", "Z"], false)).toBe("Ctrl+Mayús+Z");
    expect(formatCombo(["Mod", "Shift", "Z"], true)).toBe("⌘⇧Z");
  });

  it("gives every gesture a keyboard alternative, and none of them is dragging", () => {
    for (const gesture of GESTURES) {
      expect(gesture.keyboardAlternative, gesture.id).toBeTruthy();
      expect(gesture.keyboardAlternative).not.toMatch(/arrastr/i);
      expect(gesture.keyboardAlternative).not.toMatch(/no hay equivalente/);
    }
    const byId = Object.fromEntries(GESTURES.map((gesture) => [gesture.id, gesture]));
    expect(byId.connect.keyboardAlternative).toBe(t("canvas.gestures.connectKeyboard"));
    expect(byId.connect.keyboardAlternative).toMatch(/«Conectar con…»/);
    expect(byId.resize.keyboardAlternative).toMatch(/Alt \+ Mayús \+ flechas/);
    expect(byId["multi-select"].keyboardAlternative).toMatch(/Mayús \+ Espacio/);
    // The rule of a selection built this way: the keys act on it even with focus on another step.
    expect(byId["multi-select"].keyboardAlternative).toMatch(
      /Supr, las flechas, copiar y duplicar actúan sobre ellos aunque el foco esté en otro paso/
    );
    expect(byId["multi-select"].keyboardAlternative).not.toMatch(/;/);
    // A connection is removed from the menu of either of its two steps.
    expect(byId["remove-connection"].keyboardAlternative).toMatch(/«Quitar conexión hacia…»/);
  });
});
