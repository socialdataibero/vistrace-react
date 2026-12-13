import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/colorContrast";
import { NODE_HEADER_COLORS, NODE_HEADER_COLORS_MONO } from "@/lib/nodeColors";

const tokensCss = readFileSync(path.resolve(__dirname, "tokens.css"), "utf8");
const indexCss = readFileSync(path.resolve(__dirname, "index.css"), "utf8");

/** CSS without comments (the comments quote today's coloured values on purpose). */
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const tokensCode = strip(tokensCss);

const DEFAULT_BLOCK = /(?:^|\n):root\s*\{([\s\S]*?)\n\}/.exec(tokensCode)?.[1] ?? "";
const MONO_BLOCK = /:root\[data-vt-theme="mono"\]\s*\{([\s\S]*?)\n\}/.exec(tokensCode)?.[1] ?? "";

function declarations(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of block.matchAll(/--vt-([a-z0-9-]+):\s*([^;]+);/gi)) out[match[1]] = match[2].trim();
  return out;
}

const defaults = declarations(DEFAULT_BLOCK);
const monoTokens = declarations(MONO_BLOCK);
/** What each token paints with the theme on. */
const resolved = (name: string) => {
  const value = monoTokens[name] ?? defaults[name];
  if (!value) throw new Error(`Missing --vt-${name}`);
  return value;
};

/** Tokens that keep their colour with the theme on because they warn: errors, warnings, success, information, focus. */
const KEEP_STATUS = [
  "danger-ink", "danger-strong", "danger-strong-hover", "success-ink", "warning-ink", "info-ink", "focus", "on-inverse",
];
/** What is CHOSEN keeps today's colour (rule 2 of the owner's request). */
const KEEP_CHOSEN = ["chosen-ink", "chosen-strong", "chosen-strong-hover", "chosen-soft"];
/** The chart-type tile: «gris hasta elegir», its colours belong to hovering and choosing. */
const KEEP_TILE = ["chart-icon-strong", "chart-icon-soft", "chart-icon-idle-strong", "chart-icon-idle-soft", "chart-tile-border", "chart-tile-selected-bg"];

function hexToRgb(value: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (!hex) return null;
  const digits = hex[1].length === 3 ? hex[1].replace(/./g, "$&$&") : hex[1];
  const n = parseInt(digits, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** HSL hue (degrees) and saturation (0-1) of a hex colour. */
function hueAndSaturation(value: string): { hue: number; saturation: number } {
  const rgb = hexToRgb(value);
  if (!rgb) throw new Error(`Not a hex colour: ${value}`);
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return { hue: 0, saturation: 0 };
  const l = (max + min) / 2;
  const saturation = d / (1 - Math.abs(2 * l - 1));
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { hue, saturation };
}

/**
 * Slate (the bottom toolbar's scale) or a pure grey: no hue comes back. The slate scale tops out at 47 % saturation
 * (#0f172a); a navy (#1e3a5f 52 %, #1e3a8a 64 %) or a vivid blue (#2563eb 83 %) has the same hue but more
 * saturation, so the cap keeps them out.
 */
const isSlate = (value: string) => {
  const { hue, saturation } = hueAndSaturation(value);
  return saturation < 0.05 || (hue >= 205 && hue <= 230 && saturation < 0.5);
};

/** The only colours the theme may write: the slate scale and white. */
const SLATE_SCALE = [
  "#0f172a", "#1e293b", "#334155", "#475569", "#64748b", "#94a3b8", "#cbd5e1", "#e2e8f0", "#f1f5f9", "#f8fafc",
  "#ffffff",
];

describe("the grey theme (tokens.css): no hue comes back", () => {
  it("finds the default block and the mono block", () => {
    expect(Object.keys(defaults).length).toBeGreaterThan(40);
    expect(Object.keys(monoTokens).length).toBeGreaterThanOrEqual(35);
  });

  it.each(Object.entries(monoTokens))("--vt-%s is a step of the slate scale (%s)", (_name, value) => {
    expect(SLATE_SCALE).toContain(value.toLowerCase());
    expect(isSlate(value)).toBe(true);
  });

  it("isSlate rejects the navy, the vivid blues and the teal it replaces", () => {
    for (const colour of ["#1e3a5f", "#1e3a8a", "#2563eb", "#1d4ed8", "#0f766e", "#4f46e5"]) {
      expect(isSlate(colour), colour).toBe(false);
    }
    for (const colour of SLATE_SCALE) expect(isSlate(colour), colour).toBe(true);
  });

  it("sets only tokens that exist in the default block (step-* excepted)", () => {
    for (const name of Object.keys(monoTokens)) {
      if (name.startsWith("step-")) continue;
      expect(defaults, name).toHaveProperty(name);
    }
  });

  it("leaves no coloured default behind: each one is set here, kept on purpose or already slate", () => {
    const kept = [...KEEP_STATUS, ...KEEP_CHOSEN, ...KEEP_TILE, "danger-soft", "danger-border", "danger-border-faint", "warning-soft", "warning-border", "warning-border-faint", "info-soft"];
    const coloured = Object.entries(defaults).filter(([name, value]) => {
      if (name in monoTokens || kept.includes(name)) return false;
      if (value.startsWith("var(") || value.startsWith("url(") || value.endsWith("px") || /^\d+$/.test(value)) return false;
      if (value.startsWith("0 ")) return false; // shadows
      return !hexToRgb(value) || !isSlate(value); // an oklch value is always a hue here
    });
    expect(coloured.map(([name]) => name)).toEqual([]);
  });

  it("the select chevron is already slate", () => {
    const stroke = /--vt-select-chevron:[^;]*stroke='%23([0-9a-f]{6})'/i.exec(tokensCode)?.[1];
    if (stroke) expect(isSlate(`#${stroke}`)).toBe(true);
  });
});

describe("the grey theme: what is chosen and what warns keeps its colour (rules 2 and 3)", () => {
  it.each([...KEEP_STATUS, ...KEEP_CHOSEN, ...KEEP_TILE])("does not redefine --vt-%s", (name) => {
    expect(monoTokens).not.toHaveProperty(name);
  });

  it("does not redefine the soft and border colours of errors, warnings and information", () => {
    for (const name of ["danger-soft", "danger-border", "danger-border-faint", "warning-soft", "warning-border", "warning-border-faint", "info-soft"]) {
      expect(monoTokens, name).not.toHaveProperty(name);
    }
  });

  it("the chosen family has today's accent value, so a chosen thing looks the same with the theme on and off", () => {
    expect(defaults["chosen-ink"]).toBe(defaults["accent-ink"]);
    expect(defaults["chosen-strong"]).toBe(defaults["accent-strong"]);
    expect(defaults["chosen-strong-hover"]).toBe(defaults["accent-strong-hover"]);
    expect(defaults["chosen-soft"]).toBe(defaults["accent-soft"]);
  });

  it("the accent family IS redefined (what is not chosen turns grey)", () => {
    for (const name of ["accent-ink", "accent-strong", "accent-strong-hover", "accent-soft", "ai-ink"]) {
      expect(monoTokens, name).toHaveProperty(name);
      expect(monoTokens[name]).not.toBe(defaults[name]);
    }
  });
});

describe("the grey theme: contrast (WCAG)", () => {
  const LIGHT_BACKGROUNDS = ["#ffffff", "#f8fafc", "#f0f2f5", "#f1f5f9", "#e2e8f0"];
  const TEXT_TOKENS = [
    "ink", "ink-secondary", "ink-muted", "ink-subtle", "accent-ink", "accent-strong-hover", "ai-ink",
    "tag-1-ink", "tag-2-ink", "tag-3-ink", "tag-4-ink", "geo-ink", "geo-ink-strong", "accent-badge-ink",
    "accent-link-hover", "link-alt-ink", "link-alt-ink-hover", "link-run-ink", "link-run-ink-hover",
  ];
  const FILLS_UNDER_WHITE_TEXT = ["accent-strong", "accent-strong-hover", "surface-inverse", "surface-inverse-raised", "geo-strong"];
  const UI_TOKENS = ["border-strong", "edge-draft", "focus", "accent-brand"];

  it.each(TEXT_TOKENS.flatMap((name) => LIGHT_BACKGROUNDS.map((bg) => [name, bg] as const)))(
    "text %s on %s reaches 4.5:1",
    (name, bg) => {
      expect(contrastRatio(resolved(name), bg)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(FILLS_UNDER_WHITE_TEXT)("white text on %s reaches 4.5:1", (name) => {
    expect(contrastRatio("#ffffff", resolved(name))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_TOKENS.flatMap((name) => ["#ffffff", "#f0f2f5"].map((bg) => [name, bg] as const)))(
    "edge of control / graphic %s on %s reaches 3:1",
    (name, bg) => {
      expect(contrastRatio(resolved(name), bg)).toBeGreaterThanOrEqual(3);
    },
  );

  it("tag inks on their own fills, geo inks on theirs and the badge ink on the faint fill reach 4.5:1", () => {
    for (const n of [1, 2, 3, 4]) {
      expect(contrastRatio(resolved(`tag-${n}-ink`), resolved(`tag-${n}-soft`))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(resolved("geo-ink"), resolved("geo-soft"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(resolved("geo-ink-strong"), resolved("geo-soft"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(resolved("accent-badge-ink"), resolved("accent-faint"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(resolved("accent-strong-hover"), resolved("accent-soft"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(resolved("ink"), resolved("accent-soft"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the grey theme: step badges", () => {
  it.each(Object.keys(NODE_HEADER_COLORS))("--vt-step-%s equals NODE_HEADER_COLORS_MONO", (type) => {
    expect(monoTokens[`step-${type}`]).toBe(NODE_HEADER_COLORS_MONO[type].toLowerCase());
    expect(contrastRatio("#ffffff", monoTokens[`step-${type}`])).toBeGreaterThanOrEqual(4.5);
  });

  it("sets the default step colour too", () => {
    expect(monoTokens["step-default"]).toBeDefined();
    expect(contrastRatio("#ffffff", monoTokens["step-default"])).toBeGreaterThanOrEqual(4.5);
  });

  it("does not define the step variables outside the mono block, so the theme off keeps today's hex (rule 4)", () => {
    expect(DEFAULT_BLOCK).not.toMatch(/--vt-step-/);
  });
});

describe("the grey theme: where it lives (rule 6)", () => {
  it("adds no stylesheet and no @import: the theme is in tokens.css and a11y.css", () => {
    expect(existsSync(path.resolve(__dirname, "theme-mono.css"))).toBe(false);
    const imports = [...strip(indexCss).matchAll(/@import\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(imports).toEqual(["../app/globals.css", "./tokens.css", "./a11y.css", "./canvas-chrome.css"]);
  });

  it("every theme rule of tokens.css sits under the mono attribute", () => {
    const after = tokensCode.slice(tokensCode.indexOf(':root[data-vt-theme="mono"]'));
    const selectors = [...after.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith("@theme"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) expect(selector.startsWith(':root[data-vt-theme="mono"]')).toBe(true);
  });
});

describe("what is chosen reads chosen-*, not the accent the theme greys (rule 2)", () => {
  const read = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");

  // [file, text that must be present]: each is the class list of a chosen state.
  const CHOSEN_SITES: [string, string][] = [
    ["components/panels/PagesPanel.tsx", '"bg-chosen-soft font-semibold text-chosen-strong-hover"'],
    ["components/nodes/ControlsNode.tsx", '"bg-chosen-soft text-chosen-strong-hover"'],
    ["components/nodes/chart/ChartNode.tsx", '"bg-chosen-soft text-chosen-strong-hover"'],
    ["components/nodes/JoinNode.tsx", '"border-chosen-strong bg-chosen-soft text-chosen-strong-hover"'],
    ["components/help/HelpDialog.tsx", "border-b-2 border-chosen-strong px-3 py-2 text-sm font-semibold text-chosen-ink"],
    ["components/ui/IconButton.tsx", "aria-pressed:bg-chosen-strong"],
    ["components/panels/AISettingsDialog.tsx", "has-[:checked]:border-chosen-strong has-[:checked]:bg-chosen-soft"],
    ["components/canvas/EdgeRenderer.tsx", "stroke-chosen-strong"],
    ["components/canvas/EdgeRenderer.tsx", "fill-chosen-strong"],
    ["components/panels/TitleCard.tsx", "text-chosen-ink"],
  ];

  it.each(CHOSEN_SITES)("%s keeps %s", (file, text) => {
    expect(read(file)).toContain(text);
  });

  it("no chosen class list names the accent family any more", () => {
    const joinNode = read("components/nodes/JoinNode.tsx");
    expect(joinNode).not.toMatch(/border-accent-strong bg-accent-soft/);
    expect(read("components/ui/IconButton.tsx")).not.toMatch(/aria-pressed:[a-z:-]*accent-/);
    expect(read("components/panels/PagesPanel.tsx")).not.toMatch(/isCurrent \? "[^"]*accent-/);
    expect(read("components/nodes/ControlsNode.tsx")).not.toMatch(/view === tab \? "[^"]*accent-/);
    expect(read("components/help/HelpDialog.tsx")).not.toMatch(/selected\s*\?\s*"[^"]*accent-/);
  });
});

describe("checked boxes turn grey with the theme (owner's decision, 2026-12-12: «las casillas marcadas también en gris»)", () => {
  it("every checkbox in src/components reads accent-accent-strong and no radio does", () => {
    const root = path.resolve(__dirname, "..", "components");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) files.push(full);
      }
    };
    walk(root);
    const offenders: string[] = [];
    let checkboxes = 0;
    let chosenRadios = 0;
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      for (const tag of src.matchAll(/<input\b[\s\S]*?\/>/g)) {
        // The range slider of NumberFilter goes grey on purpose (it is neither a checkbox nor a radio).
        if (/type=["']checkbox["']/.test(tag[0])) {
          checkboxes += 1;
          if (!/accent-accent-strong/.test(tag[0]) || /accent-chosen-strong/.test(tag[0])) offenders.push(`checkbox: ${path.relative(root, file)}`);
        } else if (/type=["']radio["']/.test(tag[0])) {
          // Radios keep their colour: accent-chosen-strong in ChoiceFilter, the browser colour elsewhere.
          if (/accent-chosen-strong/.test(tag[0])) chosenRadios += 1;
          if (/accent-accent-strong/.test(tag[0])) offenders.push(`radio: ${path.relative(root, file)}`);
        }
      }
    }
    expect(checkboxes).toBeGreaterThanOrEqual(9); // the scan really sees the boxes
    expect(chosenRadios).toBeGreaterThanOrEqual(1);
    expect(offenders).toEqual([]);
  });
});


describe("the grey theme: the overrides of protected styles (a11y.css, section 5)", () => {
  const a11yCss = readFileSync(path.resolve(__dirname, "a11y.css"), "utf8");
  const sectionStart = a11yCss.indexOf("/* 5. Tema en escala de grises");
  const section = a11yCss.slice(sectionStart);
  const code = strip(section);
  // The tags are comments on the same line as the rule: «/* M12: ... */».
  const tags = [...section.matchAll(/\/\* (M\d+)[:\s]/g)].map((m) => m[1]);

  it("lives in the last section of a11y.css and the rest of the file knows nothing of the theme", () => {
    expect(sectionStart).toBeGreaterThan(0);
    expect(strip(a11yCss.slice(0, sectionStart))).not.toContain("data-vt-theme");
  });

  it("has exactly these tagged overrides: M1-M3, M12, M14, M16-M19 and M21", () => {
    expect(tags).toEqual(["M1", "M2", "M3", "M12", "M14", "M16", "M17", "M18", "M21", "M19"]);
  });

  it("leaves out M4, M5 and M13 (the chosen step and frame keep their blue), M15 (the marquee) and M20 (M2 and M3 do it)", () => {
    for (const dropped of ["M4", "M5", "M13", "M15", "M20"]) expect(tags).not.toContain(dropped);
    expect(code).not.toMatch(/--selection/);
    expect(code).not.toMatch(/\.selection-marquee/);
    expect(code).not.toMatch(/\.data-node/);
  });

  it("every rule sits under the mono attribute, so the theme off changes nothing (rule 4)", () => {
    const selectors = [...code.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
    expect(selectors.length).toBeGreaterThanOrEqual(7);
    for (const selector of selectors) expect(selector.startsWith(':root[data-vt-theme="mono"]')).toBe(true);
  });

  it("M21 gives the sparkline bars their hover back, with the accent grey, darker than the bar at rest", () => {
    // M18 outranks `.mini-sparkline .bar:hover` of globals.css, so without M21 the hover would do nothing.
    const hover = /:root\[data-vt-theme="mono"\] \.mini-sparkline \.bar:hover\s*\{\s*background:\s*var\(--accent\);\s*\}/;
    expect(code).toMatch(hover);
    expect(code.search(hover)).toBeGreaterThan(code.search(/\.mini-sparkline \.bar\s*\{/));
    const accent = /--accent:\s*(#[0-9a-f]{6})/.exec(code)![1];
    const rest = /\.mini-sparkline \.bar\s*\{[^}]*background:\s*rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\)/.exec(code)!;
    const alpha = Number(rest[4]);
    const restOnWhite = [rest[1], rest[2], rest[3]].map((v) => Math.round(Number(v) * alpha + 255 * (1 - alpha)));
    const restHex = `#${restOnWhite.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    expect(contrastRatio(accent, "#ffffff")).toBeGreaterThan(contrastRatio(restHex, "#ffffff"));
  });

  it("M12 leaves the chosen frame out, and no rule names .selected positively", () => {
    expect(code).toMatch(/\.canvas-frame:not\(\.selected\)\s*\{/);
    expect(code.replace(/:not\(\.selected\)/g, "")).not.toMatch(/\.selected/);
  });

  it("does not touch what warns: errors, warnings, success, danger and the focus ring", () => {
    expect(code).not.toMatch(/--(error|warning|success)\b/);
    expect(code).not.toMatch(/\.status-badge|\.context-menu-item|\.chart-warning|:focus/);
    expect(code).not.toMatch(/\.data-node\.(error|running)/);
  });

  it("writes only slate colours (hex or rgb with alpha)", () => {
    const colours = [...code.matchAll(/#[0-9a-f]{6}\b|rgba?\(([^)]*)\)/gi)].map((m) => m[0]);
    expect(colours.length).toBeGreaterThanOrEqual(10);
    for (const colour of colours) {
      const rgb = hexToRgb(colour) ?? (/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(colour)?.slice(1, 4).map(Number) as [number, number, number]);
      const hex = `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      expect(SLATE_SCALE, colour).toContain(hex);
    }
  });

  it("M19 greys the date calendar emoji too", () => {
    const rule = /:is\(\.col-type-num[^)]*\)\s*\{([^}]*)\}/.exec(code)?.[1] ?? "";
    expect(rule).toMatch(/filter:\s*grayscale\(1\)/);
  });

  it("the chip, the type letters and the sparkline reach their contrast", () => {
    const chip = /\.preview-chip\s*\{\s*background:\s*(#[0-9a-f]{6});\s*color:\s*(#[0-9a-f]{6});/.exec(code);
    const letters = /\.col-type-bool\)\s*\{\s*background:\s*(#[0-9a-f]{6});\s*color:\s*(#[0-9a-f]{6});/.exec(code);
    const spark = /\.mini-sparkline \.bar\s*\{[^}]*border-color:\s*(#[0-9a-f]{6});/.exec(code);
    expect(chip && letters && spark).toBeTruthy();
    expect(contrastRatio(chip![2], chip![1])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(letters![2], letters![1])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(spark![1], "#ffffff")).toBeGreaterThanOrEqual(3);
  });

  it("M1-M3 are slate and the text of M2 over M3 reaches 4.5:1", () => {
    const vars = Object.fromEntries([...code.matchAll(/--(accent(?:-hover|-light)?):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
    expect(Object.keys(vars).sort()).toEqual(["accent", "accent-hover", "accent-light"]);
    expect(contrastRatio(vars["accent-hover"], vars["accent-light"])).toBeGreaterThanOrEqual(4.5);
  });

  it("the sorted column, the lit toolbar button and the chosen tile read chosen-*, outside the theme", () => {
    const rules = strip(a11yCss.slice(0, sectionStart));
    expect(rules).toMatch(/\.preview-table th\.sorted\s*\{\s*color:\s*var\(--vt-chosen-ink\)/);
    expect(rules).toMatch(/\.preview-header-sort\s*\{\s*color:\s*var\(--vt-chosen-ink\)/);
    expect(rules).toMatch(/\.toolbar-btn\.active\s*\{\s*background:\s*var\(--vt-chosen-strong\)/);
    expect(rules).toMatch(/\.chart-type-btn:not\(\[aria-disabled="true"\]\)\.selected\s*\{[^}]*border-color:\s*var\(--vt-chosen-strong\)[^}]*color:\s*var\(--vt-chosen-ink\)/);
    expect(rules).toMatch(/\.chat-bubble-user\s*\{\s*background:\s*var\(--vt-accent-strong\)/);
  });
});
