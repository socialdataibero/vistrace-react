import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import VisuallyHidden from "./VisuallyHidden";

it("keeps the text accessible while hiding it visually", () => {
  render(
    <button type="button">
      <VisuallyHidden id="extra">Abrir panel</VisuallyHidden>
    </button>,
  );
  expect(screen.getByRole("button", { name: "Abrir panel" })).toBeInTheDocument();
  expect(screen.getByText("Abrir panel")).toHaveClass("sr-only");
  expect(screen.getByText("Abrir panel")).toHaveAttribute("id", "extra");
});
