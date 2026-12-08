/**
 * Normalisation of markup. Plot numbers its clip paths, patterns and markers with a counter that lives as
 * long as the page, so the ids depend on how many charts were drawn before. `normalizeIds` rewrites only those ids and
 * is all the goldens use. The functions below it are the extra normalisations of the equivalence suite, which compares
 * the page with the sandbox.
 */
export function normalizeIds(markup: string): string {
  return markup.replace(/plot-(clip|pattern|marker)-\d+/g, "plot-$1-N");
}

function parse(markup: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = markup;
  return container;
}

/** The `style` attribute of the first element, as text (a parsed svg's `.style` is empty in jsdom). */
export function rootStyleText(markup: string): string | null {
  return parse(markup).firstElementChild?.getAttribute("style") ?? null;
}

/**
 * Normalisations shared by both sides of the equivalence: the ids, `xlink:href` written as `href`, and no `viewBox`
 * on the svgs of the legend swatches (the sandbox adds one to every svg without an svg ancestor). Both sides go
 * through the same parse and serialisation, so differences of formatting cancel out.
 */
export function normalizeForEquivalence(markup: string): string {
  const container = parse(normalizeIds(markup).replace(/xlink:href=/g, "href="));
  container.querySelectorAll(".plot-d6a7b5-swatch svg").forEach((svg) => svg.removeAttribute("viewBox"));
  return container.innerHTML;
}

const SANDBOX_COLOR = /(?:^|;)\s*color:\s*rgb\(26, 26, 46\)\s*(?:;|$)/;
const SANDBOX_BACKGROUND = /(?:^|;)\s*background(?:-color)?:\s*rgb\(255, 255, 255\)\s*(?:;|$)/;

/**
 * The sandbox root carries the house text colour and the paper background (the one documented asymmetry). Asserts
 * both, then gives the root the style text of the page's root. Throws when the sandbox root lacks them.
 */
export function restoreRootStyle(sandboxMarkup: string, pageMarkup: string): string {
  const container = parse(sandboxMarkup);
  const root = container.firstElementChild;
  if (!root) throw new Error("the sandbox drew no root element");
  const style = root.getAttribute("style") ?? "";
  if (!SANDBOX_COLOR.test(style)) throw new Error(`the sandbox root has no color rgb(26, 26, 46): "${style}"`);
  if (!SANDBOX_BACKGROUND.test(style)) throw new Error(`the sandbox root has no background rgb(255, 255, 255): "${style}"`);
  const pageStyle = rootStyleText(pageMarkup);
  if (pageStyle === null) root.removeAttribute("style");
  else root.setAttribute("style", pageStyle);
  return container.innerHTML;
}

// ── Normalisations for the clean code. They apply to the clean-code equivalence only; the goldens and the
// legacy long-form test keep the normalisation above, with no exemption. ──

/**
 * Removes the declaration `background: transparent` from the `style` attribute of every svg. Plot sets no
 * background on its svg, so the declaration draws nothing. Applied to both sides.
 */
export function stripSvgBackground(markup: string): string {
  const container = parse(markup);
  container.querySelectorAll("svg[style]").forEach((svg) => {
    const next = (svg.getAttribute("style") ?? "").replace(/\s*background:\s*transparent\s*;?/g, "").trim();
    if (next) svg.setAttribute("style", next);
    else svg.removeAttribute("style");
  });
  return container.innerHTML;
}

const COMPACT_LEGEND = /<style>\n:where\(\.plot-d6a7b5-swatches\) \{ font-size: 9px[\s\S]*?<\/style>/;

/**
 * Removes from the page's markup the one `<style>` of the compact swatch legend that the page inserts. Clean code
 * run in the frame shows Plot's standard legend: the accepted difference «tamaño de la leyenda» of the frontend guide.
 * Only the page side has it.
 */
export function stripCompactLegend(pageMarkup: string): string {
  return pageMarkup.replace(COMPACT_LEGEND, "");
}

/**
 * Both sides of the clean-code equivalence, normalised. The roots' styles are compared as drawn: the frame puts its
 * paper and ink on the container, not on the chart, so a wrong style printed in the code shows as a difference.
 */
export function normalizeCleanPair(frameMarkup: string, pageMarkup: string): { frame: string; page: string } {
  return {
    frame: normalizeForEquivalence(stripSvgBackground(frameMarkup)),
    page: normalizeForEquivalence(stripSvgBackground(stripCompactLegend(pageMarkup))),
  };
}
