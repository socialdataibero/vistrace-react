import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RegisterPage from "./RegisterPage";
import { t } from "@/i18n";

afterEach(() => vi.unstubAllGlobals());

it("rejects an email-shaped local username before sending a registration request", () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  render(<RegisterPage onBack={vi.fn()} onSuccess={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Usuario"), { target: { value: "user@example.test" } });
  fireEvent.submit(screen.getByRole("button", { name: "Crear cuenta" }).closest("form")!);
  expect(screen.getByText(/El usuario no puede contener @/)).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("is a named main landmark and sets the document title", () => {
  render(<RegisterPage onBack={vi.fn()} onSuccess={vi.fn()} />);
  expect(screen.getByRole("main", { name: "Crear cuenta" })).toBeInTheDocument();
  expect(document.title).toBe(`${t("auth.register.documentTitle")} — vistrace`);
});

it("shows the throttling and the no-connection answers in Spanish, not as the server or the browser words them", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ message: "ThrottlerException: Too Many Requests" }) })
    .mockRejectedValueOnce(new TypeError("Failed to fetch"));
  vi.stubGlobal("fetch", fetchMock);
  render(<RegisterPage onBack={vi.fn()} onSuccess={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Ana" } });
  fireEvent.change(screen.getByLabelText("Usuario"), { target: { value: "ana" } });
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "contraseña-larga" } });
  fireEvent.change(screen.getByLabelText("Confirmar contraseña"), { target: { value: "contraseña-larga" } });
  const form = screen.getByRole("button", { name: "Crear cuenta" }).closest("form")!;
  fireEvent.submit(form);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Demasiados intentos"));
  expect(screen.getByRole("alert")).not.toHaveTextContent("Throttler");
  fireEvent.submit(form);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No hay conexión con el servidor"));
});
