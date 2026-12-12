import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { t, tp } from "@/i18n";
import { canvasStoreApi } from "@/stores/canvasStore";
import { dagStoreApi } from "@/stores/dagStore";
import type { CanvasPage } from "@/types/canvas";
import PagesPanel from "./PagesPanel";

function setPages(pages: CanvasPage[], currentPageId = pages[0].id) {
  canvasStoreApi.setState({ pages, currentPageId });
}

const threePages: CanvasPage[] = [
  { id: "a", name: "Page 1", order: 0 },
  { id: "b", name: "Ventas", order: 1, iberoAnalysisId: "analysis-1" },
  { id: "c", name: "Costos", order: 2 },
];

function renderPanel(overrides: Partial<Parameters<typeof PagesPanel>[0]> = {}) {
  const props = {
    onSelectPage: vi.fn(),
    onAddPage: vi.fn(),
    onRenamePage: vi.fn(),
    onDeletePages: vi.fn(),
    onDuplicatePage: vi.fn(),
    ...overrides,
  };
  render(<PagesPanel {...props} />);
  return props;
}

function row(name: RegExp | string) {
  const nav = screen.getByRole("navigation", { name: t("shell.pages.heading") });
  return within(nav).getAllByRole("button").find((button) => button.dataset.pageRow && (typeof name === "string" ? button.textContent === name : name.test(button.textContent ?? "")))!;
}

afterEach(() => vi.restoreAllMocks());

beforeEach(() => {
  setPages(threePages);
  dagStoreApi.setState({ nodes: {}, edges: [] });
});

describe("PagesPanel", () => {
  it("lists the pages vertically with Spanish names and marks the current one", () => {
    setPages(threePages, "c");
    renderPanel();
    expect(screen.getByRole("heading", { name: t("shell.pages.heading") })).toBeInTheDocument();
    expect(row("Página 1")).not.toHaveAttribute("aria-current");
    expect(row("Costos")).toHaveAttribute("aria-current", "page");
    expect(row(/Ventas/)).toHaveTextContent(t("shell.pages.iberoMarker"));
  });

  it("does not call scrollIntoView when it mounts (it would move where the first Tab starts)", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      renderPanel();
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls the list by hand so the current page's row is visible, below or above the visible part", () => {
    const sets = new Map<Element, number>();
    Object.defineProperty(Element.prototype, "scrollTop", {
      configurable: true,
      get() { return sets.get(this) ?? 0; },
      set(value: number) { sets.set(this, value); },
    });
    const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset.pageRow === "c") return rect(150, 180);
      if (this.dataset.pageRow === "a") return rect(-30, 0);
      if (this.dataset.pageRow) return rect(10, 40);
      if (this.tagName === "UL" && this.querySelector("[data-page-row]")) return rect(0, 100);
      return original.call(this);
    });
    try {
      setPages(threePages, "c");
      renderPanel();
      expect(sets.get(document.querySelector("ul")!)).toBe(80);
      cleanup();
      sets.clear();
      setPages(threePages, "a");
      renderPanel();
      expect(sets.get(document.querySelector("ul")!)).toBe(-30);
    } finally {
      delete (Element.prototype as { scrollTop?: unknown }).scrollTop;
    }
  });

  it("adds a page from the header button", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.add") }));
    expect(props.onAddPage).toHaveBeenCalledTimes(1);
  });

  it("names the add button and keeps the explanation as its description, not as the tooltip text", async () => {
    renderPanel();
    const add = screen.getByRole("button", { name: t("shell.pages.add") });
    expect(add).toHaveAccessibleDescription(t("shell.pages.addHint"));
    const original = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
      return selector === ":focus-visible" ? true : original.call(this, selector);
    });
    act(() => add.focus());
    await waitFor(() => expect(document.querySelector(".vt-tooltip")).not.toBeNull());
    const tooltip = document.querySelector(".vt-tooltip")!;
    expect(tooltip).toHaveTextContent(t("shell.pages.add"));
    expect(tooltip).not.toHaveTextContent(t("shell.pages.addHint"));
  });

  it("closes the open page menu when the list scrolls and returns focus to its button", () => {
    renderPanel();
    const more = screen.getByRole("button", { name: t("shell.pages.moreActions", { name: "Costos" }) });
    fireEvent.click(more);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    const list = row("Costos").closest("ul")!;
    fireEvent.scroll(list);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });

  it("does not steal focus when the list scrolls and focus is somewhere outside the menu", () => {
    renderPanel();
    const more = screen.getByRole("button", { name: t("shell.pages.moreActions", { name: "Costos" }) });
    fireEvent.click(more);
    const other = screen.getByRole("button", { name: t("shell.pages.add") });
    act(() => other.focus());
    fireEvent.scroll(row("Costos").closest("ul")!);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(other).toHaveFocus();
  });

  it("shows the search field only with more than 8 pages and filters by name", () => {
    renderPanel();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    act(() => setPages(Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, name: `Page ${i + 1}`, order: i }))));
    fireEvent.change(screen.getByRole("searchbox", { name: t("shell.pages.search") }), { target: { value: "página 9" } });
    expect(row("Página 9")).toBeInTheDocument();
    expect(row("Página 1")).toBeUndefined();
  });

  it("renames with F2: Enter saves and Escape cancels", () => {
    const props = renderPanel();
    fireEvent.keyDown(row("Costos"), { key: "F2" });
    const input = screen.getByRole("textbox", { name: t("shell.pages.renameInput") });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "Gastos" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onRenamePage).toHaveBeenCalledWith("c", "Gastos");
    expect(row("Costos")).toHaveFocus();

    fireEvent.doubleClick(row("Costos"));
    const again = screen.getByRole("textbox", { name: t("shell.pages.renameInput") });
    fireEvent.change(again, { target: { value: "Otro" } });
    fireEvent.keyDown(again, { key: "Escape" });
    expect(props.onRenamePage).toHaveBeenCalledTimes(1);
  });

  it("asks before deleting and does nothing on Cancelar", () => {
    const props = renderPanel();
    fireEvent.keyDown(row(/Ventas/), { key: "Delete" });
    const dialog = screen.getByRole("dialog", { name: tp("shell.pages.deleteTitle", 1) });
    expect(dialog).toHaveTextContent("Ctrl+Z");
    expect(dialog).toHaveTextContent(t("shell.pages.deleteIberoWarning"));
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.actions.cancel") }));
    expect(props.onDeletePages).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("deletes after confirming", () => {
    const props = renderPanel();
    fireEvent.keyDown(row("Costos"), { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.deleteConfirm") }));
    expect(props.onDeletePages).toHaveBeenCalledWith(["c"]);
  });

  it("cannot delete the only page", () => {
    setPages([{ id: "a", name: "Page 1", order: 0 }]);
    const props = renderPanel();
    fireEvent.keyDown(row("Página 1"), { key: "Delete" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.moreActions", { name: "Página 1" }) }));
    expect(screen.queryByRole("menuitem", { name: new RegExp(t("shell.pages.delete")) })).not.toBeInTheDocument();
    expect(props.onDeletePages).not.toHaveBeenCalled();
  });

  it("opens the actions menu with the button, Shift+F10 and right-click; no Cancelar item", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.moreActions", { name: "Costos" }) }));
    const menu = screen.getByRole("menu");
    const labels = within(menu).getAllByRole("menuitem").map((item) => item.textContent);
    expect(labels.some((label) => label?.includes(t("shell.pages.rename")))).toBe(true);
    expect(labels.some((label) => label?.includes(t("shell.pages.moveUp")))).toBe(true);
    expect(labels.some((label) => label?.includes(t("shell.pages.moveDown")))).toBe(false);
    expect(labels.some((label) => /cancelar|cerrar/i.test(label ?? ""))).toBe(false);
    expect(within(menu).getAllByRole("menuitem")[0]).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.keyDown(row("Página 1"), { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.contextMenu(row("Costos"));
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("reorders with Alt+arrows through reorderPages with re-indexed order", () => {
    renderPanel();
    fireEvent.keyDown(row("Página 1"), { key: "ArrowDown", altKey: true });
    expect(canvasStoreApi.getState().pages).toEqual([
      { id: "b", name: "Ventas", order: 0, iberoAnalysisId: "analysis-1" },
      { id: "a", name: "Page 1", order: 1 },
      { id: "c", name: "Costos", order: 2 },
    ]);
    expect(screen.getByRole("status")).toHaveTextContent(
      t("shell.pages.moved", { name: "Página 1", position: 2, total: 3 }),
    );
    fireEvent.keyDown(row("Costos"), { key: "ArrowUp", altKey: true });
    expect(canvasStoreApi.getState().pages.map((page) => [page.id, page.order])).toEqual([
      ["b", 0],
      ["c", 1],
      ["a", 2],
    ]);
  });

  it("deletes several selected pages but never all of them", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.select") }));
    for (const name of ["Página 1", "Ventas", "Costos"]) {
      fireEvent.click(screen.getByRole("checkbox", { name: t("shell.pages.selectPage", { name }) }));
    }
    expect(screen.getByRole("button", { name: t("shell.pages.deleteSelected", { count: 3 }) })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: t("shell.pages.selectPage", { name: "Costos" }) }));
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.deleteSelected", { count: 2 }) }));
    expect(screen.getByRole("dialog", { name: tp("shell.pages.deleteTitle", 2) })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.deleteConfirm") }));
    expect(props.onDeletePages).toHaveBeenCalledWith(["a", "b"]);
  });

  it("moves focus to the new page's row after Duplicar and announces it", () => {
    const onDuplicatePage = vi.fn((pageId: string) => {
      const state = canvasStoreApi.getState();
      const source = state.pages.find((page) => page.id === pageId)!;
      canvasStoreApi.setState({
        pages: [...state.pages, { id: "copy", name: `${source.name} (copy)`, order: state.pages.length }],
        currentPageId: "copy",
      });
      return "copy";
    });
    renderPanel({ onDuplicatePage });
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.moreActions", { name: "Costos" }) }));
    fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(t("shell.pages.duplicate")) }));
    expect(onDuplicatePage).toHaveBeenCalledWith("c");
    expect(row("Costos (copia)")).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole("status")).toHaveTextContent(t("shell.pages.duplicated", { name: "Costos (copia)" }));
  });

  it("puts focus on the new current page after deleting the current one", async () => {
    const onDeletePages = vi.fn((ids: string[]) => {
      const remaining = canvasStoreApi.getState().pages.filter((page) => !ids.includes(page.id));
      canvasStoreApi.setState({ pages: remaining, currentPageId: remaining[0].id });
    });
    renderPanel({ onDeletePages });
    fireEvent.keyDown(row("Página 1"), { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: t("shell.pages.deleteConfirm") }));
    expect(onDeletePages).toHaveBeenCalledWith(["a"]);
    await waitFor(() => expect(row(/Ventas/)).toHaveFocus());
  });
});
