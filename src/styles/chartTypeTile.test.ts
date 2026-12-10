import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const tokensCss = readFileSync(path.resolve(__dirname, "tokens.css"), "utf8");

function definitions(name: string): string[] {
  return [...tokensCss.matchAll(new RegExp(`--vt-${name}:\\s*([^;]+);`, "g"))].map((m) => m[1].trim());
}

describe("chart-type icon and tile variables (tokens.css)", () => {
  it.each([
    ["chart-icon-strong", "var(--vt-accent-strong)"], // #0f766e, same value as the accent
    ["chart-icon-soft", "#5aaea3"],
    ["chart-icon-idle-strong", "#64748b"],
    ["chart-icon-idle-soft", "#94a3b8"],
    ["chart-tile-border", "#e2e8f0"],
    ["chart-tile-selected-bg", "#f0fdfa"],
  ])("defines --vt-%s once as %s", (name, value) => {
    expect(definitions(name)).toEqual([value]);
  });

  it("reuses the accent because it has exactly the strong colour tone", () => {
    expect(definitions("accent-strong")).toEqual(["#0f766e"]);
  });
});
