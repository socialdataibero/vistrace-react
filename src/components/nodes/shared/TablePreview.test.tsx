import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
