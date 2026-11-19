import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LuCopy } from "react-icons/lu";
import { describe, expect, it, vi } from "vitest";
import type { ContextMenuItem } from "@/lib/contextMenu";
import ContextMenu from "./ContextMenu";

const items = (onSelect = vi.fn()): ContextMenuItem[] => [
  { type: "item", label: "Copiar paso", icon: LuCopy, shortcut: "⌘C", onSelect },
  { type: "item", label: "Duplicar paso", onSelect },
  { type: "separator" },
  { type: "item", label: "Eliminar paso", danger: true, shortcut: "⌫", onSelect },
];

describe("ContextMenu", () => {
  it("exposes the WAI-ARIA menu structure", () => {
    render(<ContextMenu title="Acciones del paso" items={items()} />);
    const menu = screen.getByRole("menu", { name: "Acciones del paso" });
    expect(screen.getAllByRole("menuitem")).toHaveLength(3);
    expect(screen.getByRole("separator")).toBeInTheDocument();
    for (const item of screen.getAllByRole("menuitem")) expect(item).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("menuitem", { name: "Copiar paso" })).toBeInTheDocument();
    expect(menu.querySelector(".shortcut")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("menuitem", { name: /cancel/i })).not.toBeInTheDocument();
  });

  it("focuses the first item and moves with arrows, Home and End", async () => {
    const user = userEvent.setup();
    render(<ContextMenu title="Acciones" items={items()} />);
    const [copy, duplicate, remove] = screen.getAllByRole("menuitem");
    expect(copy).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(duplicate).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(copy).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(remove).toHaveFocus();
    await user.keyboard("{Home}");
    expect(copy).toHaveFocus();
    await user.keyboard("{End}");
    expect(remove).toHaveFocus();
    await user.keyboard("d");
    expect(duplicate).toHaveFocus();
  });

  it("runs the item action on Enter and click", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<ContextMenu items={items(onSelect)} />);
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("menuitem", { name: "Eliminar paso" }));
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("calls onClose on Escape and Tab", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ContextMenu title="Acciones" items={items()} onClose={onClose} />);
    await user.keyboard("{Escape}");
    await user.tab();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("leaves Escape to outer handlers when no onClose is given", async () => {
    const user = userEvent.setup();
    const onWindowEscape = vi.fn();
    const listener = (event: KeyboardEvent) => event.key === "Escape" && onWindowEscape();
    window.addEventListener("keydown", listener);
    render(<ContextMenu title="Acciones" items={items()} />);
    await user.keyboard("{Escape}");
    expect(onWindowEscape).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", listener);
  });
});
