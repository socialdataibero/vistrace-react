import { render, screen } from "@testing-library/react";
import { LuDatabase } from "react-icons/lu";
import { expect, it } from "vitest";
import IconDefaults from "./IconDefaults";

it("marks react-icons as decorative by default", () => {
  render(
    <IconDefaults>
      <LuDatabase data-testid="icon" />
    </IconDefaults>,
  );
  const icon = screen.getByTestId("icon");
  expect(icon).toHaveAttribute("aria-hidden", "true");
  expect(icon).toHaveAttribute("focusable", "false");
});

it("lets a meaningful icon override the defaults", () => {
  render(
    <IconDefaults>
      <LuDatabase aria-hidden={false} role="img" aria-label="Base de datos" />
    </IconDefaults>,
  );
  expect(screen.getByRole("img", { name: "Base de datos" })).toHaveAttribute("aria-hidden", "false");
});
