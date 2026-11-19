import { useRef, useState } from "react";
import { act, render, screen } from "@testing-library/react";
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
  describe("focus after an item runs", () => {
    function MenuWithTrigger({ onSelect }: { onSelect?: (close: () => void) => void }) {
      const [open, setOpen] = useState(false);
      const triggerRef = useRef<HTMLButtonElement>(null);
      const close = () => setOpen(false);
      return (
        <>
          <button type="button" ref={triggerRef} onClick={() => setOpen(true)}>
            Acciones
          </button>
          <input aria-label="Nombre" />
          {open ? (
            <ContextMenu
              title="Acciones"
              triggerRef={triggerRef}
              onClose={close}
              items={[
                { type: "item", label: "Duplicar paso", onSelect: () => (onSelect ? onSelect(close) : close()) },
                { type: "item", label: "Quedarse abierto", onSelect: () => {} },
              ]}
            />
          ) : null}
        </>
      );
    }
    const flush = () => act(async () => {});

    it("returns focus to the trigger when the menu closes (keyboard and click)", async () => {
      const user = userEvent.setup();
      render(<MenuWithTrigger />);
      const trigger = screen.getByRole("button", { name: "Acciones" });
      await user.click(trigger);
      expect(screen.getByRole("menuitem", { name: "Duplicar paso" })).toHaveFocus();
      await user.keyboard("{Enter}");
      await flush();
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();

      await user.click(trigger);
      await user.click(screen.getByRole("menuitem", { name: "Duplicar paso" }));
      await flush();
      expect(trigger).toHaveFocus();
    });

    it("returns focus to the trigger when the action leaves focus inside the menu", async () => {
      const user = userEvent.setup();
      render(<MenuWithTrigger />);
      await user.click(screen.getByRole("button", { name: "Acciones" }));
      await user.keyboard("{ArrowDown}{Enter}");
      await flush();
      expect(screen.getByRole("button", { name: "Acciones" })).toHaveFocus();
    });

    it("keeps the focus an action moved somewhere else", async () => {
      const user = userEvent.setup();
      render(
        <MenuWithTrigger
          onSelect={(close) => {
            close();
            screen.getByRole("textbox", { name: "Nombre" }).focus();
          }}
        />,
      );
      await user.click(screen.getByRole("button", { name: "Acciones" }));
      await user.keyboard("{Enter}");
      await flush();
      expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveFocus();
    });

    it("never scrolls when it moves focus", async () => {
      const user = userEvent.setup();
      render(<MenuWithTrigger />);
      const trigger = screen.getByRole("button", { name: "Acciones" });
      await user.click(trigger);
      const focus = vi.spyOn(trigger, "focus");
      await user.keyboard("{Enter}");
      await flush();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    });
  });
});
