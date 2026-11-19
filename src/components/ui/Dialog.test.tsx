import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { t } from "@/i18n";
import Dialog from "./Dialog";

describe("Dialog", () => {
  it("renders an accessible dialog with heading, description and hidden icon", () => {
    render(<Dialog open title="No se pudo subir" message="El archivo está vacío." type="error" onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "No se pudo subir" });
    expect(dialog).toHaveAccessibleDescription("El archivo está vacío.");
    expect(screen.getByRole("heading", { name: "No se pudo subir" })).toBeInTheDocument();
    expect(dialog.querySelector("svg")?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: t("common.actions.accept") })).toHaveFocus();
  });

  it("does not render when closed", () => {
    render(<Dialog open={false} title="x" message="y" onClose={() => {}} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens confirmations with focus on Cancelar and Enter there does NOT confirm", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <Dialog open type="confirm" title="Eliminar tabla" message="No se puede deshacer." confirmLabel="Eliminar" onConfirm={onConfirm} onClose={onClose} />,
    );
    const cancel = screen.getByRole("button", { name: t("common.actions.cancel") });
    expect(cancel).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("confirms with the main button and uses the danger tone by default", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<Dialog open type="confirm" title="Eliminar" message="" confirmLabel="Eliminar" onConfirm={onConfirm} onClose={onClose} />);
    const confirm = screen.getByRole("button", { name: "Eliminar" });
    expect(confirm.className).toContain("bg-danger-strong");
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("supports a non-destructive confirmation and extra content", () => {
    render(
      <Dialog open type="confirm" confirmTone="primary" title="Reemplazar" message="" confirmLabel="Reemplazar" onClose={() => {}}>
        <p>Contenido extra</p>
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "Reemplazar" }).className).toContain("bg-accent-strong");
    expect(screen.getByText("Contenido extra")).toBeInTheDocument();
  });

  it("closes on Escape and falls back to a default title", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Dialog open title="" message="Algo pasó" type="warning" onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: t("ui.dialog.defaultTitle.warning") })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
