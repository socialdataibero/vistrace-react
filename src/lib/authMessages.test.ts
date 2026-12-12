import { describe, expect, it } from "vitest";
import { displayAuthError } from "./authMessages";

describe("displayAuthError", () => {
  it("maps credential codes to one message", () => {
    expect(displayAuthError("WRONG_PASSWORD")).toBe("Usuario o contraseña incorrectos.");
    expect(displayAuthError("USER_NOT_FOUND")).toBe("Usuario o contraseña incorrectos.");
  });
  it("maps suspended and ibero accounts", () => {
    expect(displayAuthError("ACCOUNT_SUSPENDED")).toMatch(/suspendida/);
    expect(displayAuthError("USER_HAS_NO_PASSWORD")).toMatch(/Ibero Data/);
  });
  it("maps throttling", () => {
    expect(displayAuthError("ThrottlerException: Too Many Requests")).toMatch(/Demasiados intentos/);
  });
  it("says in Spanish that there is no connection, in any browser's wording", () => {
    for (const text of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) {
      expect(displayAuthError(text)).toBe("No hay conexión con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.");
    }
  });
  it("handles joined arrays", () => {
    expect(displayAuthError("WRONG_PASSWORD,OTHER")).toBe("Usuario o contraseña incorrectos.");
  });
  it("keeps unknown text", () => {
    expect(displayAuthError("El servidor no devolvió un token")).toBe("El servidor no devolvió un token");
  });
});
