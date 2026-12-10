import { readFileSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CHART_CATALOG } from "@/lib/chartCatalog";
import { chartIconRegistry, type ChartIconName } from "./chart-icons-filled";

const PAINTS = ["var(--vt-chart-icon-strong)", "var(--vt-chart-icon-soft)"];
const names = Object.keys(chartIconRegistry) as ChartIconName[];

describe("filled chart-type icons", () => {
  it("has one icon per chart type of the selector", () => {
    expect(names).toHaveLength(26);
  });

  it("gives every chart type of the catalogue its own icon, and has none nobody uses", () => {
    const used = CHART_CATALOG.map((entry) => entry.iconName);
    for (const name of used) expect(names).toContain(name);
    expect(new Set(used).size).toBe(CHART_CATALOG.length);
    expect([...names].sort()).toEqual([...used].sort());
  });

  it.each(names)("%s is a 24×24 svg hidden from assistive technology, as before", (name) => {
    const Icon = chartIconRegistry[name];
    const { container } = render(<Icon />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(svg).toHaveAttribute("width", "24");
    expect(svg).toHaveAttribute("height", "24");
  });

  it.each(names)("%s passes className, ref and the other props through", (name) => {
    const Icon = chartIconRegistry[name];
    const ref = createRef<SVGSVGElement>();
    const { container } = render(
      <Icon ref={ref} className="h-[18px] w-[18px] shrink-0" data-testid="icono" aria-hidden="true" focusable="false" />,
    );
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("class", "h-[18px] w-[18px] shrink-0");
    expect(svg).toHaveAttribute("data-testid", "icono");
    expect(ref.current).toBe(svg);
  });

  it.each(names)("%s paints only with the two chart-icon variables", (name) => {
    const Icon = chartIconRegistry[name];
    const { container } = render(<Icon />);
    const svg = container.querySelector("svg")!;
    expect(svg.hasAttribute("fill")).toBe(false);
    expect(svg.hasAttribute("stroke")).toBe(false);
    const shapes = [...svg.querySelectorAll("*")];
    expect(shapes.length).toBeGreaterThan(0);
    for (const shape of shapes) {
      const fill = shape.getAttribute("fill");
      const stroke = shape.getAttribute("stroke");
      // "none" is the absence of paint (lines are strokes with fill="none").
      for (const paint of [fill, stroke]) {
        if (paint !== null && paint !== "none") expect(PAINTS).toContain(paint);
      }
      expect([fill, stroke].some((paint) => paint !== null && PAINTS.includes(paint))).toBe(true);
      expect(shape.getAttribute("style")).toBeNull();
      expect(shape.getAttribute("opacity")).toBeNull();
    }
  });
});

// The approved drawings, copied byte for byte from the owner's set (one file per chart type id, 2026-12-10).
const APPROVED_DIR = path.resolve(__dirname, "__fixtures__/aprobados");
type Shape = { tag: string; attrs: [string, string][]; children: Shape[] };
const shape = (el: Element): Shape => ({
  tag: el.tagName.toLowerCase(),
  attrs: [...el.attributes].map((a): [string, string] => [a.name, a.value]),
  children: [...el.children].map(shape),
});
const parseSvg = (text: string): Element => {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc.documentElement;
};
const drawing = (name: ChartIconName): Shape[] => {
  const Icon = chartIconRegistry[name];
  return shape(parseSvg(renderToStaticMarkup(<Icon />))).children;
};

describe("filled chart-type icons are the approved drawings", () => {
  it.each(CHART_CATALOG.map((entry) => [entry.id, entry.iconName] as const))(
    "%s draws %s exactly as its approved file, and no other icon does",
    (id, iconName) => {
      const approved = parseSvg(readFileSync(path.join(APPROVED_DIR, `${id}.svg`), "utf8"));
      expect(approved.getAttribute("viewBox")).toBe("0 0 24 24");
      const expected = shape(approved).children;
      expect(drawing(iconName)).toEqual(expected);
      const lookalikes = names.filter((other) => other !== iconName && JSON.stringify(drawing(other)) === JSON.stringify(expected));
      expect(lookalikes).toEqual([]);
    },
  );
});
