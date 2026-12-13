import { afterEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import { UI_THEME_STORAGE_KEY } from "@/lib/uiTheme";
import StylePanel from "./StylePanel";

const root = () => document.documentElement;

afterEach(() => {
  window.localStorage.clear();
  root().removeAttribute("data-vt-theme");
});

describe("StylePanel «Apariencia»", () => {
  it("reads the current look and keeps the placeholder", () => {
    root().setAttribute("data-vt-theme", "mono");
    render(<StylePanel />);
    expect(screen.getByRole("heading", { name: t("sidebar.style.theme.heading") })).toBeTruthy();
    const box = screen.getByRole("checkbox", { name: t("sidebar.style.theme.mono") }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText(t("sidebar.style.theme.monoHint"))).toBeTruthy();
    expect(screen.getByText(t("sidebar.style.soon"))).toBeTruthy();
  });

  it("labels the switch «Escala de grises» (no «piloto») and says what does not change", () => {
    render(<StylePanel />);
    expect(t("sidebar.style.theme.mono")).toBe("Escala de grises");
    expect(screen.getByRole("checkbox", { name: "Escala de grises" })).toBeTruthy();
    const hint = t("sidebar.style.theme.monoHint");
    for (const unchanged of ["Lo que eliges", "gráficas", "errores", "avisos"]) expect(hint).toContain(unchanged);
  });

  it("turns the checked box grey with the theme, like every checkbox (accent-accent-strong, not chosen-*)", () => {
    render(<StylePanel />);
    const box = screen.getByRole("checkbox", { name: t("sidebar.style.theme.mono") });
    expect(box.className).toContain("accent-accent-strong");
    expect(box.className).not.toContain("accent-chosen-strong");
  });

  it("switches the look and stores it on this device", () => {
    render(<StylePanel />);
    const box = screen.getByRole("checkbox", { name: t("sidebar.style.theme.mono") }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
    expect(window.localStorage.getItem(UI_THEME_STORAGE_KEY)).toBe("mono");
    fireEvent.click(box);
    expect(root().hasAttribute("data-vt-theme")).toBe(false);
    expect(window.localStorage.getItem(UI_THEME_STORAGE_KEY)).toBe("color");
  });

  it("follows a change made in another tab", () => {
    render(<StylePanel />);
    const box = screen.getByRole("checkbox", { name: t("sidebar.style.theme.mono") }) as HTMLInputElement;
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: UI_THEME_STORAGE_KEY, newValue: "mono" }));
    });
    expect(box.checked).toBe(true);
    expect(root().getAttribute("data-vt-theme")).toBe("mono");
  });
});
