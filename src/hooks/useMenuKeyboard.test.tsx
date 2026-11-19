import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useMenuKeyboard } from "./useMenuKeyboard";

function MenuButton() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const onKeyDown = useMenuKeyboard({ open, menuRef, triggerRef, onClose: () => setOpen(false) });
  return (
    <>
      <button ref={triggerRef} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(true)}>
        Menú
      </button>
      {open ? (
        <div ref={menuRef} role="menu" aria-label="Menú" onKeyDown={onKeyDown}>
          <button type="button" role="menuitem" tabIndex={-1}>
            Renombrar
          </button>
          <button type="button" role="menuitem" tabIndex={-1} disabled>
            Bloqueado
          </button>
          <button type="button" role="menuitem" tabIndex={-1}>
            Eliminar
          </button>
        </div>
      ) : null}
      <button type="button">Después</button>
    </>
  );
}

it("focuses the first item, skips disabled items and returns focus on Escape", async () => {
  const user = userEvent.setup();
  render(<MenuButton />);
  const trigger = screen.getByRole("button", { name: "Menú" });
  await user.click(trigger);
  expect(screen.getByRole("menuitem", { name: "Renombrar" })).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Eliminar" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it("closes on Tab and puts focus back on the trigger", async () => {
  const user = userEvent.setup();
  render(<MenuButton />);
  const trigger = screen.getByRole("button", { name: "Menú" });
  await user.click(trigger);
  await user.tab();
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

function ScrollingMenu() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const onKeyDown = useMenuKeyboard({ open: true, menuRef, triggerRef, onClose: () => {} });
  return (
    <>
      <button ref={triggerRef} type="button">
        Menú
      </button>
      <div ref={menuRef} role="menu" aria-label="Versiones" onKeyDown={onKeyDown}>
        <div role="none" style={{ maxHeight: 60, overflowY: "auto" }}>
          {Array.from({ length: 10 }, (_, index) => (
            <button key={index} type="button" role="menuitem" tabIndex={-1}>
              {`Versión ${index + 1}`}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
afterEach(() => {
  HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
});

it("scrolls the focused item into view inside a scrolling menu", async () => {
  const scrolled: Array<{ element: Element; options: unknown }> = [];
  HTMLElement.prototype.scrollIntoView = vi.fn(function (this: HTMLElement, options?: unknown) {
    scrolled.push({ element: this, options });
  });
  const user = userEvent.setup();
  render(<ScrollingMenu />);
  const items = screen.getAllByRole("menuitem");
  expect(items[0]).toHaveFocus();
  await user.keyboard("{End}");
  expect(items[9]).toHaveFocus();
  expect(scrolled.at(-1)).toEqual({ element: items[9], options: { block: "nearest" } });
  for (let i = 0; i < 2; i += 1) await user.keyboard("{ArrowUp}");
  expect(items[7]).toHaveFocus();
  expect(scrolled.at(-1)).toEqual({ element: items[7], options: { block: "nearest" } });
});

it("still moves focus where scrollIntoView does not exist", async () => {
  // @ts-expect-error -- simulate an engine without scrollIntoView
  HTMLElement.prototype.scrollIntoView = undefined;
  const user = userEvent.setup();
  render(<ScrollingMenu />);
  await user.keyboard("{End}");
  expect(screen.getAllByRole("menuitem")[9]).toHaveFocus();
});
