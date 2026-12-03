import { describe, expect, it } from "vitest";
import { buildShortcutSections, MOUSE_GESTURES, modifierKey } from "./shortcutCatalog";

describe("shortcut catalog", () => {
  it("uses the platform modifier", () => {
    expect(modifierKey("Macintosh")).toBe("⌘");
    expect(modifierKey("X11; Linux x86_64")).toBe("Ctrl");
  });

  it("never lists a mouse gesture as a keyboard shortcut", () => {
    const keys = buildShortcutSections("Ctrl").flatMap((s) => s.items.map((i) => i.keys.toLowerCase()));
    expect(keys.some((k) => /clic|click|arrastrar|rueda|scroll/.test(k))).toBe(false);
    expect(MOUSE_GESTURES.length).toBeGreaterThan(0);
  });

  it("lists every node shortcut from the palette", () => {
    const nodes = buildShortcutSections("Ctrl")[0].items.map((i) => i.keys);
    expect(nodes).toEqual(expect.arrayContaining(["F", "J", "G", "C"]));
  });
});
