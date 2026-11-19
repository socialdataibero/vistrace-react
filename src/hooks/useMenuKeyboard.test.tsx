import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { expect, it } from "vitest";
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
