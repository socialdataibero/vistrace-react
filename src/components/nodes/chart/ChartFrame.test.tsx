import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import ChartFrame from "./ChartFrame";

const chart = <div data-testid="chart-area">gráfica</div>;

describe("ChartFrame", () => {
  it.each(["editor", "presentation"] as const)("draws title, subtitle, chart, description and note in order (%s)", (variant) => {
    const { container } = render(
      <ChartFrame variant={variant} title="Título" subtitle="Subtítulo" description="Descripción" descriptionId="desc-1" note="Nota">
        {chart}
      </ChartFrame>
    );
    const figure = container.querySelector("figure") as HTMLElement;
    expect(figure).not.toBeNull();
    const text = figure.textContent ?? "";
    const order = ["Título", "Subtítulo", "gráfica", "Descripción", "Nota"].map((part) => text.indexOf(part));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const caption = figure.querySelector("figcaption") as HTMLElement;
    expect(caption.id).toBe("desc-1");
    expect(caption.textContent).toBe("Descripción");
    const title = figure.querySelector("p") as HTMLElement;
    expect(title.textContent).toBe("Título");
    expect(figure.getAttribute("aria-labelledby")).toBe(title.id);
    expect(title.id).toBeTruthy();
    expect(figure.querySelector("h1, h2, h3, h4, h5, h6, [role='heading']")).toBeNull();
  });

  it("uses the editor and presentation sizes with ink tokens", () => {
    const editor = render(<ChartFrame variant="editor" title="T" subtitle="S" description="D" descriptionId="d" note="N">{chart}</ChartFrame>);
    const [editorTitle, editorSubtitle] = Array.from(editor.container.querySelectorAll("figure > p"));
    expect(editorTitle.className).toContain("text-[13px]");
    expect(editorTitle.className).toContain("text-ink");
    expect(editorSubtitle.className).toContain("text-[11px]");
    expect(editorSubtitle.className).toContain("text-ink-muted");
    expect(editor.container.querySelector("figcaption")?.className).toContain("text-[11px]");
    expect(editor.getByText("N").className).toContain("text-warning-ink");
    editor.unmount();

    const presentation = render(<ChartFrame variant="presentation" title="T" subtitle="S" description="D" descriptionId="d" note="N">{chart}</ChartFrame>);
    const [title, subtitle] = Array.from(presentation.container.querySelectorAll("figure > p"));
    expect(title.className).toContain("text-base");
    expect(subtitle.className).toContain("text-[13.5px]");
    expect(presentation.container.querySelector("figcaption")?.className).toContain("text-[12.5px]");
    expect(presentation.getByText("N").className).toContain("text-[11px]");
  });

  it("leaves out empty parts and has no aria-labelledby without a title", () => {
    const { container, getByTestId } = render(
      <ChartFrame variant="editor" title="" subtitle={undefined} description="" descriptionId="desc-2">{chart}</ChartFrame>
    );
    const figure = container.querySelector("figure") as HTMLElement;
    expect(figure.hasAttribute("aria-labelledby")).toBe(false);
    expect(figure.querySelector("figcaption")).toBeNull();
    expect(figure.querySelectorAll("p")).toHaveLength(0);
    expect(document.getElementById("desc-2")).toBeNull();
    expect(getByTestId("chart-area")).toBeTruthy();
  });

  it("puts the children in a flexible area and shows texts as plain text", () => {
    const { container } = render(
      <ChartFrame variant="presentation" title="<b>x</b>" descriptionId="d">{chart}</ChartFrame>
    );
    expect(container.querySelector("b")).toBeNull();
    const area = (container.querySelector("[data-testid='chart-area']") as HTMLElement).parentElement as HTMLElement;
    expect(area.className).toContain("flex-1");
    expect(area.className).toContain("min-h-0");
    const figure = container.querySelector("figure") as HTMLElement;
    expect(figure.className).toContain("min-h-0");
    expect(figure.className).toContain("m-0");
  });
});
