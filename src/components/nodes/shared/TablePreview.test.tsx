import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import type { QueryResult } from "@/types/nodes";
import TablePreview from "./TablePreview";

function makeResult(rowCount: number, totalRows = rowCount): QueryResult {
  return {
    columns: [
      { name: "id", type: "BIGINT", nullable: false },
      { name: "name", type: "VARCHAR", nullable: true },
    ],
    rows: Array.from({ length: rowCount }, (_, i) => ({ id: i, name: `n${i}` })),
    totalRows,
    sql: "",
  };
}

describe("TablePreview", () => {
  it("counts the rows it really shows", () => {
    render(<TablePreview result={makeResult(5, 16)} initialVisibleRows={8} />);
    expect(screen.getByText("Mostrando 5 de 16 filas")).toBeInTheDocument();
    expect(screen.getByText("2 columnas")).toBeInTheDocument();
  });

  it("limits the preview and says so", () => {
    render(<TablePreview result={makeResult(16)} initialVisibleRows={8} />);
    expect(screen.getByText("Mostrando 8 de 16 filas")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(1 + 8);
  });

  it("shows a single total when everything fits", () => {
    render(<TablePreview result={makeResult(3)} />);
    expect(screen.getByText("3 filas")).toBeInTheDocument();
  });

  it("adds no tab stop to a table without sort buttons that fits without scrolling", () => {
    render(<TablePreview result={makeResult(3)} readOnly />);
    expect(screen.queryByRole("region", { name: t("nodes.preview.scrollRegion") })).not.toBeInTheDocument();
  });

  it("makes the scrolling area reachable with the keyboard when there are no sort buttons inside", () => {
    const heights = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(500);
    const visible = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    const { rerender } = render(<TablePreview result={makeResult(30)} readOnly presentation />);
    const region = screen.getByRole("region", { name: t("nodes.preview.scrollRegion") });
    expect(region).toHaveAttribute("tabindex", "0");
    rerender(<TablePreview result={makeResult(30)} onSort={vi.fn()} />);
    expect(screen.queryByRole("region", { name: t("nodes.preview.scrollRegion") })).not.toBeInTheDocument();
    heights.mockRestore();
    visible.mockRestore();
  });

  it("makes sortable headers buttons with aria-sort", () => {
    const onSort = vi.fn();
    render(<TablePreview result={makeResult(3)} onSort={onSort} sortColumn="id" sortDirection="desc" />);
    const idHeader = screen.getByRole("columnheader", { name: /id/ });
    expect(idHeader).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("columnheader", { name: /name/ })).toHaveAttribute("aria-sort", "none");
    fireEvent.click(screen.getByRole("button", { name: t("nodes.preview.sortBy", { column: "name" }) }));
    expect(onSort).toHaveBeenCalledWith("name");
  });

  it("sort buttons do not claim to open a menu; a named button per column does", () => {
    const onSort = vi.fn();
    render(<TablePreview result={makeResult(3)} onSort={onSort} />);
    const sortButton = screen.getByRole("button", { name: t("nodes.preview.sortBy", { column: "id" }) });
    expect(sortButton).not.toHaveAttribute("aria-haspopup");
    const menuButton = screen.getByRole("button", { name: t("nodes.preview.columnActions", { column: "id" }) });
    expect(menuButton).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodes.preview.sortAsc") }));
    expect(onSort).toHaveBeenCalledWith("id", "asc");
    expect(menuButton).toHaveFocus();
  });

  it("reaches the column menu by keyboard even without sorting", () => {
    render(<TablePreview result={makeResult(3)} />);
    const menuButton = screen.getByRole("button", { name: t("nodes.preview.columnActions", { column: "name" }) });
    fireEvent.click(menuButton);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("opens the column menu from the keyboard, really sorts descending and closes with Escape", () => {
    const onSort = vi.fn();
    render(<TablePreview result={makeResult(3)} onSort={onSort} />);
    const header = screen.getByRole("button", { name: t("nodes.preview.sortBy", { column: "id" }) });
    header.focus();
    fireEvent.keyDown(header, { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.queryByText(/columna derivada|derived/i)).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: t("nodes.preview.sortDesc") }));
    expect(onSort).toHaveBeenCalledWith("id", "desc");
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.keyDown(header, { key: "ContextMenu" });
    const menu = screen.getByRole("menu");
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(header).toHaveFocus();
  });

  it("closes the column menu on an outside click", () => {
    render(<TablePreview result={makeResult(3)} onSort={vi.fn()} />);
    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /id/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("TablePreview tooltips (no native title)", () => {
  afterEach(() => vi.useRealTimers());

  it("shows the column name and the frequent-value counts with the app tooltip", () => {
    vi.useFakeTimers();
    const onSort = vi.fn();
    const { container } = render(<TablePreview result={makeResult(4)} onSort={onSort} />);
    expect(container.querySelectorAll("[title]")).toHaveLength(0);
    // The accessible names do not change.
    expect(screen.getByRole("columnheader", { name: /name/ })).toBeInTheDocument();

    const header = screen.getByRole("columnheader", { name: /name/ });
    fireEvent.pointerEnter(header, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    expect(document.querySelector(".vt-tooltip")?.textContent).toBe("name");

    // Clicking to sort closes the bubble and still sorts.
    const sort = screen.getByRole("button", { name: t("nodes.preview.sortBy", { column: "name" }) });
    fireEvent.pointerDown(sort);
    fireEvent.click(sort);
    expect(document.querySelector(".vt-tooltip")).toBeNull();
    expect(onSort).toHaveBeenCalledWith("name");

    const chip = container.querySelector(".preview-chip") as HTMLElement;
    fireEvent.pointerEnter(chip, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    expect(document.querySelector(".vt-tooltip")?.textContent).toMatch(/^n\d+: 1$/);
  });

  it("makes one tooltip per column, not per data cell", () => {
    const { container } = render(<TablePreview result={makeResult(8)} />);
    // No bubble nodes exist until hovered, and no title attributes anywhere in the grid.
    expect(container.querySelectorAll("td [title]")).toHaveLength(0);
    expect(document.querySelectorAll(".vt-tooltip")).toHaveLength(0);
  });

  it("opens no bubble over a data cell and gives the body no tooltip wiring", () => {
    vi.useFakeTimers();
    const { container } = render(<TablePreview result={makeResult(8)} />);
    const cells = Array.from(container.querySelectorAll("tbody td"));
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      fireEvent.pointerEnter(cell, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(150));
      expect(document.querySelector(".vt-tooltip")).toBeNull();
    }
    expect(container.querySelectorAll("tbody [aria-label], tbody [aria-describedby]")).toHaveLength(0);
  });

  it("keeps the full value and its count in a frequent-value chip's accessible text", () => {
    const result = makeResult(2);
    result.rows = [{ id: 1, name: "una cadena bastante larga" }, { id: 2, name: "una cadena bastante larga" }];
    const { container } = render(<TablePreview result={result} />);
    const chip = container.querySelector(".preview-chip") as HTMLElement;
    expect(chip).toHaveTextContent("una cadena bastante larga: 2");
    expect(chip.querySelector("[aria-hidden='true']")?.textContent).toBe("una cadena bas");
  });
});
