/**
 * Look of the interface on this device: "mono" = the greyscale theme (token values in src/styles/tokens.css and the
 * overrides in src/styles/a11y.css, switched on by data-vt-theme="mono" on <html>); "color" = the look the app had
 * before the theme (attribute absent).
 */
export type UiTheme = "mono" | "color";

/** Device preference (survives logout: `vt-ui:` prefix, GUIA «Preferencias»). */
export const UI_THEME_STORAGE_KEY = "vt-ui:theme";

/**
 * The theme starts ON: with nothing stored on the device the interface is greyscale. layout.tsx renders the
 * attribute on the server for this default and UI_THEME_BOOT_SCRIPT corrects it before the first paint when the
 * device stored "color", so neither look flashes. Changing the default is this one line.
 */
export const DEFAULT_UI_THEME: UiTheme = "mono";

const ATTRIBUTE = "data-vt-theme";

function isUiTheme(value: unknown): value is UiTheme {
  return value === "mono" || value === "color";
}

/** Sets or removes the attribute on <html>. */
export function applyUiTheme(theme: UiTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "mono") root.setAttribute(ATTRIBUTE, "mono");
  else root.removeAttribute(ATTRIBUTE);
}

/** The look currently shown (read from <html>). */
export function currentUiTheme(): UiTheme {
  if (typeof document === "undefined") return DEFAULT_UI_THEME;
  return document.documentElement.getAttribute(ATTRIBUTE) === "mono" ? "mono" : "color";
}

/** The stored choice of this device, or null (nothing stored, an invalid value, or no storage). */
export function readStoredUiTheme(): UiTheme | null {
  try {
    const value = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    return isUiTheme(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeUiTheme(theme: UiTheme): void {
  try {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
  } catch {
    // Storage blocked or full: the choice lasts until the page is reloaded.
  }
}

/**
 * Other open tabs follow a change: listens to the window `storage` event for UI_THEME_STORAGE_KEY and calls
 * applyUiTheme (an invalid or removed value → DEFAULT_UI_THEME). `onChange` lets a mounted switch update its
 * checkbox. Returns the unsubscribe function.
 */
export function subscribeUiTheme(onChange?: (theme: UiTheme) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: StorageEvent) => {
    if (event.key !== UI_THEME_STORAGE_KEY && event.key !== null) return;
    const theme = isUiTheme(event.newValue) ? event.newValue : DEFAULT_UI_THEME;
    applyUiTheme(theme);
    onChange?.(theme);
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

/** Runs in <head> before the page paints, so a stored choice never flashes the other look. */
export const UI_THEME_BOOT_SCRIPT =
  `(function(){try{var t=localStorage.getItem(${JSON.stringify(UI_THEME_STORAGE_KEY)});` +
  `if(t!=="mono"&&t!=="color")t=${JSON.stringify(DEFAULT_UI_THEME)};` +
  `var e=document.documentElement;if(t==="mono")e.setAttribute("${ATTRIBUTE}","mono");` +
  `else e.removeAttribute("${ATTRIBUTE}");}catch(_){}})();`;
