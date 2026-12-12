import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Placeholder text must reach 4.5:1 (WCAG 1.4.3). The browser default (about 3.3:1) does not, so every file
 * that sets a placeholder also colors it with the ink-subtle token (5.9:1 on white, 5.6:1 on surface-subtle).
 */
const FILES = [
  "src/components/nodes/SQLNode.tsx",
  "src/components/nodes/controls/FilterEditor.tsx",
  "src/components/auth/UserMenu.tsx",
  "src/components/auth/LoginPage.tsx",
  "src/components/auth/RegisterPage.tsx",
  "src/components/panels/AIPanel.tsx",
  "src/components/panels/DataPanel.tsx",
  "src/components/panels/PagesPanel.tsx",
  "src/components/panels/AISettingsDialog.tsx",
  "src/components/panels/IberoPublishDialog.tsx",
  "src/components/ui/SaveVersionDialog.tsx",
  "src/components/nodes/chart/ChartNode.tsx",
];

describe("placeholder contrast", () => {
  it.each(FILES)("%s colors its placeholder with a token", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).toContain("placeholder");
    expect(source).toContain("placeholder:text-ink-subtle");
  });
});
