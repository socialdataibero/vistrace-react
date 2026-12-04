import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LoginPage from "./LoginPage";

afterEach(() => vi.unstubAllGlobals());

it("keeps one stable title while opening registration and returning to sign-in", () => {
  // Deliver title mutations explicitly so conflicting observers cannot hang the test runner.
  const observers = new Map<object, MutationCallback>();
  vi.stubGlobal("MutationObserver", class {
    constructor(private callback: MutationCallback) {}
    observe() { observers.set(this, this.callback); }
    disconnect() { observers.delete(this); }
  });

  function expectStableTitle(title: string) {
    expect(document.title).toBe(title);
    for (const [observer, callback] of observers) {
      callback([], observer as MutationObserver);
      expect(document.title).toBe(title);
    }
  }

  render(<LoginPage />);
  expectStableTitle("Entrar · vistrace");
  fireEvent.click(screen.getByRole("button", { name: "Regístrate" }));
  expectStableTitle("Crear cuenta · vistrace");
  fireEvent.click(screen.getByRole("button", { name: "¿Ya tienes cuenta? Inicia sesión" }));
  expectStableTitle("Entrar · vistrace");
});
