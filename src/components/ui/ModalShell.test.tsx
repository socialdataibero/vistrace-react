import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import ModalShell from "./ModalShell";

function Harness({ closeOnBackdrop }: { closeOnBackdrop?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <ModalShell open={open} onClose={() => setOpen(false)} labelledBy="t" describedBy="d" closeOnBackdrop={closeOnBackdrop}>
        <h2 id="t">Título</h2>
        <p id="d">Descripción</p>
        <button type="button">Primero</button>
        <button type="button">Último</button>
      </ModalShell>
    </>
  );
}

describe("ModalShell", () => {
  it("is a labelled modal dialog that takes focus and traps Tab", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));

    const dialog = screen.getByRole("dialog", { name: "Título" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Descripción");
    expect(screen.getByRole("button", { name: "Primero" })).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "Último" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Primero" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Último" })).toHaveFocus();
  });

  it("closes on Escape without reaching window listeners and returns focus", async () => {
    const user = userEvent.setup();
    const onWindowEscape = vi.fn();
    const listener = (event: KeyboardEvent) => event.key === "Escape" && onWindowEscape();
    window.addEventListener("keydown", listener);
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Abrir" });
    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(onWindowEscape).not.toHaveBeenCalled();
    window.removeEventListener("keydown", listener);
  });

  it("closes on backdrop click unless disabled", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    await user.click(screen.getByTestId("modal-backdrop"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();

    render(<Harness closeOnBackdrop={false} />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    await user.click(screen.getByTestId("modal-backdrop"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("focuses initialFocusRef and supports aria-label", () => {
    function WithRef() {
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <ModalShell open onClose={() => {}} label="Ayuda" initialFocusRef={ref}>
          <button type="button">A</button>
          <button type="button" ref={ref}>
            B
          </button>
        </ModalShell>
      );
    }
    render(<WithRef />);
    expect(screen.getByRole("dialog", { name: "Ayuda" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "B" })).toHaveFocus();
  });

  it("lets only the top modal of a stack handle Escape", async () => {
    const user = userEvent.setup();
    const closeBottom = vi.fn();
    function Stack() {
      const [topOpen, setTopOpen] = useState(false);
      return (
        <ModalShell open onClose={closeBottom} label="Abajo">
          <button type="button" onClick={() => setTopOpen(true)}>
            Abrir otro
          </button>
          <ModalShell open={topOpen} onClose={() => setTopOpen(false)} label="Arriba">
            <button type="button">Arriba</button>
          </ModalShell>
        </ModalShell>
      );
    }
    render(<Stack />);
    const opener = screen.getByRole("button", { name: "Abrir otro" });
    await user.click(opener);
    expect(screen.getByRole("button", { name: "Arriba" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Arriba" })).not.toBeInTheDocument();
    expect(closeBottom).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(closeBottom).toHaveBeenCalledTimes(1);
  });

  it("does not let modal events reach handlers of its React ancestors (the canvas)", async () => {
    const user = userEvent.setup();
    const handlers = {
      onWheel: vi.fn(),
      onMouseDown: vi.fn(),
      onClick: vi.fn(),
      onContextMenu: vi.fn(),
      onKeyDown: vi.fn(),
    };
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    render(
      <div {...handlers}>
        <ModalShell open onClose={() => {}} label="Paso">
          <button type="button">Dentro</button>
        </ModalShell>
      </div>,
    );
    const inside = screen.getByRole("button", { name: "Dentro" });
    fireEvent.wheel(inside);
    await user.click(inside);
    await user.click(screen.getByTestId("modal-backdrop"));
    fireEvent.contextMenu(inside);
    await user.keyboard("{Delete}");
    for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener("keydown", onWindowKey);
  });

  it("keeps Escape and Tab working when focus fell to <body>, and pulls escaped focus back", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    function Removing() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button">Detrás</button>
          <ModalShell open onClose={onClose} label="Pasos">
            {shown ? (
              <button type="button" onClick={() => setShown(false)}>
                Siguiente
              </button>
            ) : null}
            <button type="button">Guardar</button>
          </ModalShell>
        </>
      );
    }
    render(<Removing />);
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(document.activeElement).toBe(document.body);

    await user.keyboard("{Delete}");
    expect(onWindowKey).not.toHaveBeenCalled();

    await user.tab();
    expect(screen.getByRole("button", { name: "Guardar" })).toHaveFocus();

    act(() => screen.getByRole("button", { name: "Detrás", hidden: true }).focus());
    expect(screen.getByRole("button", { name: "Guardar" })).toHaveFocus();

    act(() => (document.activeElement as HTMLElement).blur());
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", onWindowKey);
  });

  it("returns focus to returnFocusRef, then to #lienzo, when the opener unmounted", async () => {
    const user = userEvent.setup();
    function FromMenu({ withRef }: { withRef: boolean }) {
      const [menuOpen, setMenuOpen] = useState(true);
      const [open, setOpen] = useState(false);
      const triggerRef = useRef<HTMLButtonElement>(null);
      return (
        <main id="lienzo" tabIndex={-1}>
          <button type="button" ref={triggerRef}>
            Acciones del paso
          </button>
          {menuOpen ? (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setOpen(true);
              }}
            >
              Eliminar paso…
            </button>
          ) : null}
          <ModalShell open={open} onClose={() => setOpen(false)} label="Eliminar" returnFocusRef={withRef ? triggerRef : undefined}>
            <button type="button">Cancelar</button>
          </ModalShell>
        </main>
      );
    }
    const { unmount } = render(<FromMenu withRef />);
    await user.click(screen.getByRole("button", { name: "Eliminar paso…" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Acciones del paso" })).toHaveFocus();
    unmount();

    render(<FromMenu withRef={false} />);
    await user.click(screen.getByRole("button", { name: "Eliminar paso…" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("returns focus to the opener even when a child takes focus first (autoFocus)", async () => {
    const user = userEvent.setup();
    function WithAutoFocus() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Renombrar
          </button>
          <ModalShell open={open} onClose={() => setOpen(false)} label="Renombrar">
            <input aria-label="Nombre" autoFocus />
          </ModalShell>
        </>
      );
    }
    render(<WithAutoFocus />);
    const opener = screen.getByRole("button", { name: "Renombrar" });
    await user.click(opener);
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(opener).toHaveFocus();
  });

  it("skips hidden or non-rendered controls in the Tab trap (tab panels, closed details)", async () => {
    const user = userEvent.setup();
    render(
      <ModalShell open onClose={() => {}} label="Ayuda">
        <button type="button">Primero</button>
        <div role="tabpanel" hidden>
          <a href="#x">Oculto</a>
        </div>
        <button type="button">Último visible</button>
        <div style={{ display: "none" }}>
          <button type="button">Sin mostrar</button>
        </div>
        <div style={{ visibility: "hidden" }}>
          <button type="button">Invisible</button>
        </div>
        <details>
          <summary>Más</summary>
          <button type="button">Dentro de details</button>
        </details>
        <button type="button" tabIndex={-1}>
          Itinerante
        </button>
      </ModalShell>,
    );
    act(() => screen.getByText("Más").focus());
    await user.tab();
    expect(screen.getByRole("button", { name: "Primero" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByText("Más")).toHaveFocus();

    act(() => screen.getByRole("button", { name: "Itinerante" }).focus());
    await user.tab();
    expect(screen.getByRole("button", { name: "Primero" })).toHaveFocus();
  });
  it("moves focus without scrolling the page and scrolls only the panel to show the control", async () => {
    const user = userEvent.setup();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    const dialog = screen.getByRole("dialog", { name: "Título" });
    const first = screen.getByRole("button", { name: "Primero" });
    // The panel shows 0..100px; "Primero" sits above it (scrolled out of view).
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 100));
    vi.spyOn(first, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -40, 100, 20));
    dialog.scrollTop = 60;
    focus.mockClear();

    await user.tab(); // → Último
    await user.tab(); // wraps → Primero
    expect(first).toHaveFocus();
    const programmatic = focus.mock.calls.filter((call) => call.length > 0);
    expect(programmatic.length).toBeGreaterThan(0);
    for (const call of programmatic) expect(call[0]).toEqual({ preventScroll: true });
    expect(dialog.scrollTop).toBe(20);

    await user.keyboard("{Escape}");
    for (const call of focus.mock.calls.filter((entry) => entry.length > 0)) expect(call[0]).toEqual({ preventScroll: true });
    focus.mockRestore();
  });
});
