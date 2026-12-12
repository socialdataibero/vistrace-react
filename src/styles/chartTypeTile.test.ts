import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const tokensCss = readFileSync(path.resolve(__dirname, "tokens.css"), "utf8");

function definitions(name: string): string[] {
  return [...tokensCss.matchAll(new RegExp(`--vt-${name}:\\s*([^;]+);`, "g"))].map((m) => m[1].trim());
}

describe("chart-type icon and tile variables (tokens.css)", () => {
  it.each([
    ["chart-icon-strong", "var(--vt-chosen-strong)"], // #0f766e, same value as the accent; the grey theme leaves the chosen family alone
    ["chart-icon-soft", "#5aaea3"],
    ["chart-icon-idle-strong", "#64748b"],
    ["chart-icon-idle-soft", "#94a3b8"],
    ["chart-tile-border", "#e2e8f0"],
    ["chart-tile-selected-bg", "#f0fdfa"],
  ])("defines --vt-%s once as %s", (name, value) => {
    expect(definitions(name)).toEqual([value]);
  });

  it("reuses the chosen colour because it has exactly the strong colour tone", () => {
    expect(definitions("chosen-strong")).toEqual(["#0f766e"]);
  });
});

// The tile look «gris hasta elegir» overrides the colours of globals.css .chart-type-btn (owner's decision,
// 2026-12-10). Read as text, like the other stylesheet tests.
const a11yCss = readFileSync(path.resolve(__dirname, "a11y.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const indexCss = readFileSync(path.resolve(__dirname, "index.css"), "utf8");

function rule(selector: string): Record<string, string> {
  const blocks = [...a11yCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
    (m) => m[1].split(",").map((s) => s.trim()).join(", ") === selector,
  );
  expect(blocks, selector).toHaveLength(1);
  return Object.fromEntries(
    blocks[0][2]
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]),
  );
}

const AVAILABLE = '.chart-type-btn:not([aria-disabled="true"])';

describe("chart-type tile «gris hasta elegir» (a11y.css)", () => {
  it("lives in a stylesheet index.css already imports after globals.css", () => {
    expect(indexCss.indexOf('@import "./a11y.css"')).toBeGreaterThan(indexCss.indexOf('@import "../app/globals.css"'));
  });

  it("at rest: white, thin grey border, grey name", () => {
    expect(rule(AVAILABLE)).toEqual({
      background: "var(--vt-surface)",
      "border-color": "var(--vt-chart-tile-border)",
      color: "var(--vt-ink-subtle)",
    });
  });

  it("gives the icon the idle greys while nobody touches the tile, and to a tile that cannot be chosen", () => {
    expect(rule('.chart-type-btn:not(:hover, :focus-visible, .selected), .chart-type-btn[aria-disabled="true"]')).toEqual({
      "--vt-chart-icon-strong": "var(--vt-chart-icon-idle-strong)",
      "--vt-chart-icon-soft": "var(--vt-chart-icon-idle-soft)",
    });
  });

  it("under the pointer: soft-tone border and a darker name; the icon keeps its colour tones", () => {
    expect(rule(`${AVAILABLE}:hover`)).toEqual({
      "border-color": "var(--vt-chart-icon-soft)",
      color: "var(--vt-ink-secondary)",
    });
  });

  it("chosen (after :hover, so it wins under the pointer): light tint, strong border, bold accent name", () => {
    expect(rule(`${AVAILABLE}.selected`)).toEqual({
      background: "var(--vt-chart-tile-selected-bg)",
      "border-color": "var(--vt-chosen-strong)",
      color: "var(--vt-chosen-ink)",
      "font-weight": "700",
    });
    expect(a11yCss.indexOf(`${AVAILABLE}.selected`)).toBeGreaterThan(a11yCss.indexOf(`${AVAILABLE}:hover`));
  });

  it("only colours: no geometry, shadow or outline, so the tile keeps its size and the app's focus ring", () => {
    const tileRules = [...a11yCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes(".chart-type-btn"));
    const props = new Set(
      tileRules.flatMap((m) => m[2].split(";").map((d) => d.split(":")[0].trim()).filter(Boolean)),
    );
    for (const p of props) {
      expect(["background", "border-color", "color", "font-weight", "--vt-chart-icon-strong", "--vt-chart-icon-soft"]).toContain(p);
    }
  });

  it("writes no colour of its own: every value is a variable", () => {
    for (const selector of [AVAILABLE, `${AVAILABLE}:hover`, `${AVAILABLE}.selected`]) {
      for (const [prop, value] of Object.entries(rule(selector))) {
        if (prop !== "font-weight") expect(value).toMatch(/^var\(--vt-[a-z-]+\)$/);
      }
    }
  });
});
