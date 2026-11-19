/**
 * Render-time Spanish names for English defaults that are persisted in user data
 * ("Untitled Canvas", "Page 3", "Frame 2", " (copy)"). The stored values are never rewritten.
 */
import { t } from "./index";

export const APP_NAME = "vistrace";

const LEGACY_UNTITLED = "untitled canvas";
const COPY_SUFFIX = /((?: \(copy\))+)$/;

function translateCopySuffix(name: string): string {
  return name.replace(COPY_SUFFIX, (suffix) => suffix.replaceAll("(copy)", t("common.defaults.copySuffix")));
}

function translateNumbered(name: string, english: string, translate: (n: string) => string): string {
  const base = name.replace(COPY_SUFFIX, "");
  const match = new RegExp(`^${english} (\\d+)$`).exec(base);
  const translatedBase = match ? translate(match[1]) : base;
  return translateCopySuffix(translatedBase + name.slice(base.length));
}

/** Prefix of the title that the Ibero Data pipeline handoff (src/app/page.tsx) generates: "Análisis — <tabla>". */
const PIPELINE_TITLE_PREFIX = "Análisis — ";

/**
 * True for titles nobody chose: empty, "Untitled Canvas", "Análisis sin título", and the generated pipeline
 * title "Análisis — <tabla>" ONLY when <tabla> is exactly one of `sourceTableNames` (the analysis's source
 * tables). Without that list the generated form is treated as a title the person chose, so a renamed
 * "Análisis — ventas 2024 (final)" is never replaced.
 */
export function isPlaceholderCanvasTitle(title?: string | null, sourceTableNames?: readonly string[]): boolean {
  const value = (title ?? "").trim();
  const lower = value.toLowerCase();
  if (!value || lower === LEGACY_UNTITLED || lower === t("common.defaults.untitledAnalysis").toLowerCase()) return true;
  if (!sourceTableNames?.length || !value.startsWith(PIPELINE_TITLE_PREFIX)) return false;
  const suffix = value.slice(PIPELINE_TITLE_PREFIX.length);
  return sourceTableNames.some((name) => name.trim() !== "" && name.trim() === suffix);
}

export function displayCanvasTitle(title?: string | null): string {
  const value = (title ?? "").trim();
  if (!value || value.toLowerCase() === LEGACY_UNTITLED) return t("common.defaults.untitledAnalysis");
  return value;
}

export function displayPageName(name: string): string {
  return translateNumbered(name, "Page", (n) => t("common.defaults.pageName", { n }));
}

export function displayFrameName(name: string): string {
  return translateNumbered(name, "Frame", (n) => t("common.defaults.frameName", { n }));
}

/** "Ventas 2024" → "Ventas 2024 — vistrace"; empty → "vistrace". */
export function formatDocumentTitle(title?: string | null): string {
  const value = (title ?? "").trim();
  return value ? `${value} — ${APP_NAME}` : APP_NAME;
}
