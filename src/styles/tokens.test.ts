import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/colorContrast";

const css = readFileSync(path.resolve(__dirname, "tokens.css"), "utf8");

// The values of the default look: everything before the greyscale theme block (theme-mono.test.ts reads that one).
const defaultCss = css.slice(0, css.indexOf(':root[data-vt-theme="mono"]'));

function readTokens(): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const match of defaultCss.matchAll(/--vt-([a-z0-9-]+):\s*(#[0-9a-f]{3,6})\s*;/gi)) {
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

// The Tailwind palette the classes replaced by the exact-value tokens painted with (v4: OKLCH values).
const tailwindTheme = readFileSync(path.resolve(__dirname, "../../node_modules/tailwindcss/theme.css"), "utf8");

const BACKGROUNDS = ["#ffffff", "#f8fafc", "#f0f2f5", "#f3f4f6", "#ccfbf1"];
const TEXT_TOKENS = [
  "ink",
  "ink-secondary",
  "ink-muted",
  "ink-subtle",
  "accent-ink",
  "chosen-ink",
  "danger-ink",
  "success-ink",
  "warning-ink",
  "info-ink",
  "ai-ink",
];
const FILLS_UNDER_WHITE_TEXT = [
  "accent-strong",
  "accent-strong-hover",
  "chosen-strong",
  "chosen-strong-hover",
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

  it("keeps the chosen family equal to the accent family while the greyscale theme is off", () => {
    // Today's look: what is chosen is painted exactly like the accent. The grey theme (theme-mono.test.ts) redefines
    // --vt-accent-* and never --vt-chosen-*, so the two only differ with the theme on.
    expect(token("chosen-ink")).toBe(token("accent-ink"));
    expect(token("chosen-strong")).toBe(token("accent-strong"));
    expect(token("chosen-strong-hover")).toBe(token("accent-strong-hover"));
    expect(token("chosen-soft")).toBe(token("accent-soft"));
  });

  it("keeps the chart tile icons on the chosen colour, so the grey theme does not touch them", () => {
    expect(css).toContain("--vt-chart-icon-strong: var(--vt-chosen-strong);");
  });

  // Each exact-value token and the Tailwind colour its class replaced: the text of the value must be identical, so
  // with the theme off the browser paints the same pixels (no «a few units» of difference).
  const REPLACED_TAILWIND_COLOR: Record<string, string> = {
    "accent-faint": "teal-50",
    "accent-brand": "teal-500",
    "accent-track": "teal-100",
    "accent-badge-ink": "teal-700",
    "accent-link-hover": "teal-800",
    "tag-1-soft": "emerald-100",
    "tag-1-ink": "emerald-800",
    "tag-2-soft": "sky-100",
    "tag-2-ink": "sky-800",
    "tag-3-soft": "amber-100",
    "tag-4-soft": "indigo-50",
    "tag-4-ink": "indigo-700",
    "geo-soft": "emerald-50",
    "geo-ink": "emerald-900",
    "geo-ink-strong": "emerald-950",
    "geo-border": "emerald-300",
    "geo-strong": "emerald-700",
    "link-alt-ink": "fuchsia-700",
    "link-alt-ink-hover": "fuchsia-900",
    "link-run-ink": "sky-700",
    "link-run-ink-hover": "sky-800",
  };

  it.each(Object.entries(REPLACED_TAILWIND_COLOR))("--vt-%s is exactly Tailwind's %s", (name, tailwind) => {
    const theme = new RegExp(`--color-${tailwind}:\\s*(oklch\\([^)]*\\))`).exec(tailwindTheme)?.[1];
    const mine = new RegExp(`--vt-${name}:\\s*(oklch\\([^)]*\\))`).exec(css)?.[1];
    expect(theme, `--color-${tailwind} in tailwindcss/theme.css`).toBeDefined();
    expect(mine, `--vt-${name} in tokens.css`).toBeDefined();
    expect(mine).toBe(theme);
  });

  it("keeps the amber tag text on the warning text colour and the draft connection on today's indigo", () => {
    expect(token("tag-3-ink")).toBe(token("warning-ink"));
    expect(token("edge-draft")).toBe("#6366f1");
  });

  it("exposes every --vt color token as a Tailwind color in @theme inline", () => {
    const stems = [
      "ink", "ink-secondary", "ink-muted", "ink-subtle", "accent-ink", "accent-strong", "accent-strong-hover",
      "accent-soft", "danger-ink", "danger-strong", "danger-strong-hover", "success-ink", "warning-ink",
      "info-ink", "ai-ink", "focus", "border-strong", "surface", "surface-subtle", "surface-canvas",
      "chosen-ink", "chosen-strong", "chosen-strong-hover", "chosen-soft", "accent-faint", "accent-brand",
      "accent-track", "accent-badge-ink", "accent-link-hover", "tag-1-soft", "tag-1-ink", "tag-2-soft", "tag-2-ink",
      "tag-3-soft", "tag-3-ink", "tag-4-soft", "tag-4-ink", "geo-soft", "geo-ink", "geo-ink-strong", "geo-border",
      "geo-strong", "link-alt-ink", "link-alt-ink-hover", "link-run-ink", "link-run-ink-hover", "edge-draft",
    ];
    for (const stem of stems) {
      expect(css).toContain(`--color-${stem}: var(--vt-${stem});`);
    }
  });
});
