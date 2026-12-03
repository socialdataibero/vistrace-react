import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RegisterPage from "./RegisterPage";

afterEach(() => vi.unstubAllGlobals());

it("rejects an email-shaped local username before sending a registration request", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  render(<RegisterPage onBack={vi.fn()} onSuccess={vi.fn()} />);
  const username = screen.getByLabelText("Usuario");
  const submit = screen.getByRole("button", { name: "Crear cuenta" });
  fireEvent.change(username, { target: { value: "user@example.test" } });
  submit.focus();
  fireEvent.submit(submit.closest("form")!);
  expect(username).toHaveFocus();
  expect(username).toHaveAttribute("aria-invalid", "true");
  expect(username).toHaveAccessibleDescription(/El usuario no puede contener @/);
  expect(fetchMock).not.toHaveBeenCalled();

  fireEvent.change(username, { target: { value: "user name" } });
  expect(username).toHaveAccessibleDescription("El usuario no puede contener espacios");
  fireEvent.change(username, { target: { value: "user.name" } });
  expect(username).not.toHaveAttribute("aria-invalid");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
