import { expect, it } from "vitest";
import { formatCount } from "./formatCount";

it("matches the Spanish noun to the displayed count", () => {
  expect(formatCount(1, "tabla", "tablas")).toBe("1 tabla");
  expect(formatCount(1, "fila", "filas")).toBe("1 fila");
  expect(formatCount(0, "fila", "filas")).toBe("0 filas");
  expect(formatCount(12000, "fila", "filas")).toBe("12,000 filas");
});
