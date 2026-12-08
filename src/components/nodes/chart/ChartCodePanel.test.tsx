import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import ChartCodePanel from "./ChartCodePanel";
import { ChartSetupError } from "./chartUtils";

const editor = () => screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement;

describe("ChartCodePanel", () => {
  it("editor: shows the code, reports edits and runs", () => {
    const onChange = vi.fn();
    const onRun = vi.fn();
    render(<ChartCodePanel view={{ kind: "editor", value: "a()", onChange, onRun }} />);
    expect(editor().value).toBe("a()");
    fireEvent.change(editor(), { target: { value: "b()" } });
    expect(onChange).toHaveBeenCalledWith("b()");
    fireEvent.click(screen.getByRole("button", { name: t("charts.code.run") }));
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("editor: the restore button exists only with onRestore", () => {
    const base = { kind: "editor" as const, value: "a()", onChange: () => {}, onRun: () => {} };
    const { rerender } = render(<ChartCodePanel view={base} />);
    expect(screen.queryByRole("button", { name: t("charts.code.restoreSaved") })).toBeNull();
    const onRestore = vi.fn();
    rerender(<ChartCodePanel view={{ ...base, onRestore }} />);
    const button = screen.getByRole("button", { name: t("charts.code.restoreSaved") });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.className).toBe("text-[11px] text-accent-ink hover:underline");
    fireEvent.click(button);
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it("message: one muted paragraph and no editor", () => {
    const { container } = render(<ChartCodePanel view={{ kind: "message", text: "Falta una columna" }} />);
    const p = screen.getByText("Falta una columna");
    expect(p.tagName).toBe("P");
    expect(p.className).toBe("text-[11px] text-ink-muted");
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("message: a setup error on the rows shows the page's own text, with no editor and no button", () => {
    const text = new ChartSetupError("grid-columns-invalid").message;
    const { container } = render(<ChartCodePanel view={{ kind: "message", text }} />);
    const ps = container.querySelectorAll("p");
    expect(ps).toHaveLength(1);
    expect(ps[0].textContent).toBe(text);
    expect(ps[0].className).toBe("text-[11px] text-ink-muted");
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector("button")).toBeNull();
  });

  it("message: a text that cannot be generated shows the catalog's one sentence, with no editor and no button", () => {
    const { container } = render(<ChartCodePanel view={{ kind: "message", text: t("charts.code.generationFailed") }} />);
    const ps = container.querySelectorAll("p");
    expect(ps).toHaveLength(1);
    expect(ps[0].textContent).toBe("No se pudo generar el código de esta gráfica con estos datos.");
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector("button")).toBeNull();
  });

  it("not convertible: both notices and no editor", () => {
    const { container } = render(<ChartCodePanel view={{ kind: "not-convertible" }} />);
    const ps = container.querySelectorAll("p");
    expect(ps).toHaveLength(2);
    expect(ps[0].textContent).toBe(t("charts.code.notConvertible"));
    expect(ps[1].textContent).toBe(t("charts.code.notConvertibleHint"));
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector("button")).toBeNull();
  });
});
