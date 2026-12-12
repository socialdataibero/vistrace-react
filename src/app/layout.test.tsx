import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_UI_THEME, UI_THEME_BOOT_SCRIPT } from "@/lib/uiTheme";
import RootLayout from "./layout";

describe("RootLayout and the greyscale theme", () => {
  const html = renderToStaticMarkup(<RootLayout>{null}</RootLayout>);

  it("renders the default look on <html> so the first paint is already grey", () => {
    expect(DEFAULT_UI_THEME).toBe("mono");
    expect(html).toMatch(/<html[^>]*data-vt-theme="mono"/);
  });

  it("puts the boot script in <head>, before the body, so a stored «color» never flashes grey", () => {
    const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
    expect(head).toContain(UI_THEME_BOOT_SCRIPT.slice(0, 60));
    expect(html.indexOf("<head>")).toBeLessThan(html.indexOf("<body"));
  });

  it("marks <html> with suppressHydrationWarning: the script may change data-vt-theme before React hydrates", () => {
    const source = readFileSync(path.resolve(__dirname, "layout.tsx"), "utf8");
    expect(source).toMatch(/<html[^>]*suppressHydrationWarning/);
  });
});
