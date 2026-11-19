import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import SaveVersionDialog from "./SaveVersionDialog";

describe("SaveVersionDialog", () => {
  it("starts from the suggested name, focuses it and saves the trimmed name", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<SaveVersionDialog open defaultLabel="Ventas · hoy" onSave={onSave} onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: t("shell.versions.dialogTitle") })).toBeInTheDocument();
    const input = screen.getByRole("textbox", { name: t("shell.versions.nameLabel") });
    expect(input).toHaveValue("Ventas · hoy");
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "  Entrega 1  " } });
    fireEvent.submit(input.closest("form")!);
    expect(onSave).toHaveBeenCalledWith("Entrega 1");
    expect(onClose).toHaveBeenCalled();
  });

  it("does not save an empty name", () => {
    const onSave = vi.fn();
    render(<SaveVersionDialog open defaultLabel="" onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: t("shell.versions.saveButton") })).toBeDisabled();
    fireEvent.submit(screen.getByRole("textbox").closest("form")!);
    expect(onSave).not.toHaveBeenCalled();
  });
});
