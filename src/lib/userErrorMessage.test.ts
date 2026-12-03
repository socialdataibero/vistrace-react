import { describe, expect, it } from "vitest";
import { userErrorMessage } from "./userErrorMessage";

describe("userErrorMessage", () => {
  it("explains join wiring errors in Spanish", () => {
    expect(userErrorMessage(new Error("Join node requires two input connections"))).toMatch(/entrada izquierda/);
    expect(userErrorMessage("Join columns must be specified")).toMatch(/columna de cada tabla/);
  });

  it("names the missing column from DuckDB binder errors", () => {
    expect(userErrorMessage('Binder Error: Referenced column "edad" not found in FROM clause!')).toBe(
      "No se encontró la columna «edad». Revisa las columnas de la fuente y vuelve a ejecutar.",
    );
  });

  it("translates chart and sandbox errors", () => {
    expect(userErrorMessage("Error: Connect a GeoJSON or TopoJSON table to render this choropleth.")).toMatch(/GeoJSON/);
    expect(userErrorMessage("JavaScript nodes can return up to 50000 rows.")).toMatch(/50,000 filas/);
  });

  it("passes unknown messages through", () => {
    expect(userErrorMessage("Algo distinto")).toBe("Algo distinto");
  });
});

describe("userErrorMessage for vistrace API errors", () => {
  it("explains the read-only SQL rule", () => {
    expect(userErrorMessage("Only read-only queries (SELECT/WITH) are allowed")).toMatch(/SELECT o WITH/);
    expect(userErrorMessage("Unbalanced parentheses in SQL query")).toMatch(/paréntesis/);
  });
});
