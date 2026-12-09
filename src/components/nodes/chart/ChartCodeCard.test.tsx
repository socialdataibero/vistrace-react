import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import ChartCodeCard from "./ChartCodeCard";

const editor = () => screen.getByLabelText(t("charts.code.editorLabel")) as HTMLTextAreaElement;
const runLink = () => screen.getByRole("button", { name: t("charts.code.run") });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ChartCodeCard markup", () => {
  it("is a bordered card with the title and a link-style «Ejecutar» in the header", () => {
    const { container } = render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toBe("overflow-hidden rounded-lg border border-gray-200 bg-white");
    const header = card.firstElementChild as HTMLElement;
    expect(header.className).toBe("flex items-center justify-between border-b border-gray-100 px-3 py-2");
    expect(header.firstElementChild?.className).toBe("text-[11px] font-medium text-ink-muted");
    expect(header.firstElementChild?.textContent).toBe(t("charts.code.heading"));
    const link = runLink();
    expect(link.getAttribute("type")).toBe("button");
    expect(link.className).toBe("inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 transition-colors hover:text-sky-800");
    expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(link.querySelector("svg")?.getAttribute("class")).toContain("h-3 w-3");
  });

  it("the editor has the agreed label, classes and no spell check", () => {
    render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().value).toBe("x()");
    expect(editor().getAttribute("spellcheck")).toBe("false");
    expect(editor().className).toBe("subtle-scrollbar min-h-[260px] w-full resize-none overflow-x-auto overflow-y-hidden whitespace-pre bg-white px-3 py-3 font-mono text-[11px] leading-5 text-ink-secondary");
  });
});

describe("ChartCodeCard no wrapping", () => {
  it("the editor does not wrap long lines", () => {
    render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().getAttribute("wrap")).toBe("off");
  });
});

describe("ChartCodeCard behaviour", () => {
  it("typing reports the new value", () => {
    const onChange = vi.fn();
    render(<ChartCodeCard value="x()" onChange={onChange} onRun={() => {}} />);
    fireEvent.change(editor(), { target: { value: "y()" } });
    expect(onChange).toHaveBeenCalledWith("y()");
  });

  it("the link runs", () => {
    const onRun = vi.fn();
    render(<ChartCodeCard value="x()" onChange={() => {}} onRun={onRun} />);
    fireEvent.click(runLink());
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])("%o + Enter runs; plain Enter does not", (modifier) => {
    const onRun = vi.fn();
    render(<ChartCodeCard value="x()" onChange={() => {}} onRun={onRun} />);
    fireEvent.keyDown(editor(), { key: "Enter", ...modifier });
    expect(onRun).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(onRun).toHaveBeenCalledTimes(1);
  });

  it("leaving the editor calls onBlur, and works without it", () => {
    const onBlur = vi.fn();
    const { unmount } = render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} onBlur={onBlur} />);
    fireEvent.blur(editor());
    expect(onBlur).toHaveBeenCalledTimes(1);
    unmount();
    render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    expect(() => fireEvent.blur(editor())).not.toThrow();
  });
});

describe("ChartCodeCard height", () => {
  const withScrollHeight = (height: number) => vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockReturnValue(height);

  it("is never below 260 px", () => {
    withScrollHeight(100);
    render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().style.height).toBe("260px");
  });

  it("includes the horizontal scrollbar, which scrollHeight leaves out, and stays above 260 px", () => {
    const scroll = withScrollHeight(500);
    const offset = vi.spyOn(HTMLTextAreaElement.prototype, "offsetHeight", "get").mockReturnValue(520);
    const client = vi.spyOn(HTMLTextAreaElement.prototype, "clientHeight", "get").mockReturnValue(505);
    const { rerender } = render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().style.height).toBe("515px");
    scroll.mockReturnValue(100);
    offset.mockReturnValue(260);
    client.mockReturnValue(245);
    rerender(<ChartCodeCard value="y()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().style.height).toBe("260px");
  });

  it("with no scrollbar the height equals scrollHeight, and is never below 260 px", () => {
    const scroll = withScrollHeight(500);
    const offset = vi.spyOn(HTMLTextAreaElement.prototype, "offsetHeight", "get").mockReturnValue(260);
    const client = vi.spyOn(HTMLTextAreaElement.prototype, "clientHeight", "get").mockReturnValue(260);
    const { rerender } = render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().style.height).toBe("500px");
    scroll.mockReturnValue(100);
    rerender(<ChartCodeCard value="y()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().style.height).toBe("260px");
    offset.mockReturnValue(100);
    client.mockReturnValue(100);
    scroll.mockReturnValue(80);
    rerender(<ChartCodeCard value="z()" onChange={() => {}} onRun={() => {}} />);
    expect(editor().style.height).toBe("260px");
  });

  it("grows with the content, also when the value changes", () => {
    const scroll = withScrollHeight(500);
    function Host() {
      const [value, setValue] = useState("a");
      return <ChartCodeCard value={value} onChange={setValue} onRun={() => {}} />;
    }
    render(<Host />);
    expect(editor().style.height).toBe("500px");
    scroll.mockReturnValue(800);
    fireEvent.change(editor(), { target: { value: "a\nb" } });
    expect(editor().style.height).toBe("800px");
    scroll.mockReturnValue(120);
    fireEvent.change(editor(), { target: { value: "" } });
    expect(editor().style.height).toBe("260px");
  });

  it("keeps the scroll position of the column while it measures", () => {
    const scroll = withScrollHeight(500);
    function Host() {
      const [value, setValue] = useState("a");
      return (
        <div data-testid="column">
          <ChartCodeCard value={value} onChange={setValue} onRun={() => {}} />
        </div>
      );
    }
    const { getByTestId } = render(<Host />);
    const column = getByTestId("column");
    column.scrollTop = 110;
    // Shrinking the editor to measure it makes a real browser clamp the column's scroll to 0.
    scroll.mockImplementation(() => {
      column.scrollTop = 0;
      return 500;
    });
    fireEvent.change(editor(), { target: { value: "ab" } });
    expect(column.scrollTop).toBe(110);
  });

  it("measures again when the editor's width changes, not when only its height does", () => {
    let notify: () => void = () => {};
    class FakeObserver {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeObserver);
    try {
      let width = 13;
      vi.spyOn(HTMLTextAreaElement.prototype, "clientWidth", "get").mockImplementation(() => width);
      const scroll = withScrollHeight(3200);
      render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} />);
      expect(editor().style.height).toBe("3200px");
      scroll.mockReturnValue(364);
      notify();
      expect(editor().style.height).toBe("3200px");
      width = 232;
      notify();
      expect(editor().style.height).toBe("364px");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("ChartCodeCard title addon", () => {
  it("with titleAddon the header's first child holds the title and the addon, and «Ejecutar» is still last", () => {
    const { container } = render(<ChartCodeCard value="x()" onChange={() => {}} onRun={() => {}} titleAddon={<span data-testid="addon">x</span>} />);
    const header = (container.firstElementChild as HTMLElement).firstElementChild as HTMLElement;
    expect(header.className).toBe("flex items-center justify-between border-b border-gray-100 px-3 py-2");
    const first = header.firstElementChild as HTMLElement;
    expect(first.matches("div.flex.min-w-0.items-center.gap-1\\.5")).toBe(true);
    expect(first.children).toHaveLength(2);
    expect(first.firstElementChild?.className).toBe("text-[11px] font-medium text-ink-muted");
    expect(first.firstElementChild?.textContent).toBe(t("charts.code.heading"));
    expect(first.lastElementChild).toBe(screen.getByTestId("addon"));
    expect(header.lastElementChild).toBe(runLink());
    expect(header.children).toHaveLength(2);
  });
});
