import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/colorContrast";

const css = readFileSync(path.resolve(__dirname, "tokens.css"), "utf8");

function readTokens(): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of css.matchAll(/--vt-([a-z0-9-]+):\s*(#[0-9a-f]{3,6})\s*;/gi)) {
    tokens[match[1]] = match[2];
  }
  return tokens;
}

const tokens = readTokens();
const token = (name: string) => {
  const value = tokens[name];
  if (!value) throw new Error(`Missing --vt-${name} in tokens.css`);
  return value;
};

const BACKGROUNDS = ["#ffffff", "#f8fafc", "#f0f2f5", "#f3f4f6", "#ccfbf1"];
const TEXT_TOKENS = [
  "ink",
  "ink-secondary",
  "ink-muted",
  "ink-subtle",
  "accent-ink",
  "danger-ink",
  "success-ink",
  "warning-ink",
  "info-ink",
  "ai-ink",
];
const FILLS_UNDER_WHITE_TEXT = [
  "accent-strong",
  "accent-strong-hover",
  "danger-strong",
  "danger-strong-hover",
  "surface-inverse",
];

describe("design tokens (WCAG AA)", () => {
  it("parses the color tokens from tokens.css", () => {
    expect(Object.keys(tokens).length).toBeGreaterThanOrEqual(20);
  });

  it.each(TEXT_TOKENS.flatMap((name) => BACKGROUNDS.map((bg) => [name, bg] as const)))(
    "text token %s on %s reaches 4.5:1",
    (name, bg) => {
      expect(contrastRatio(token(name), bg)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(FILLS_UNDER_WHITE_TEXT)("white text on %s reaches 4.5:1", (name) => {
    expect(contrastRatio("#ffffff", token(name))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(
    ["focus", "border-strong"].flatMap((name) => ["#ffffff", "#f0f2f5"].map((bg) => [name, bg] as const)),
  )("UI token %s on %s reaches 3:1", (name, bg) => {
    expect(contrastRatio(token(name), bg)).toBeGreaterThanOrEqual(3);
  });

  it("exposes every --vt color token as a Tailwind color in @theme inline", () => {
    const stems = [
      "ink", "ink-secondary", "ink-muted", "ink-subtle", "accent-ink", "accent-strong", "accent-strong-hover",
      "accent-soft", "danger-ink", "danger-strong", "danger-strong-hover", "success-ink", "warning-ink",
      "info-ink", "ai-ink", "focus", "border-strong", "surface", "surface-subtle", "surface-canvas",
    ];
    for (const stem of stems) {
      expect(css).toContain(`--color-${stem}: var(--vt-${stem});`);
    }
  });
});
