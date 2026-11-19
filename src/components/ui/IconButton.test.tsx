import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { LuPlus } from "react-icons/lu";
import { expect, it, vi } from "vitest";
import { contrastRatio } from "@/lib/colorContrast";
import IconButton from "./IconButton";

it("renders a named button whose icon is hidden from assistive tech", () => {
  render(<IconButton label="Agregar página" icon={LuPlus} />);
  const button = screen.getByRole("button", { name: "Agregar página" });
  expect(button).toHaveAttribute("type", "button");
  expect(button).not.toHaveAttribute("aria-pressed");
  expect(button.querySelector("svg")?.closest('[aria-hidden="true"]')).not.toBeNull();
  expect(button).not.toHaveAttribute("title");
});

it("accepts the icon as children and exposes the pressed state", () => {
  render(
    <IconButton label="Panel de datos" pressed>
      <span>D</span>
    </IconButton>,
  );
  expect(screen.getByRole("button", { name: "Panel de datos", pressed: true })).toBeInTheDocument();
});

it("forwards ref, click handler and disabled", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  const ref = createRef<HTMLButtonElement>();
  const { rerender } = render(<IconButton ref={ref} label="Acercar" icon={LuPlus} onClick={onClick} />);
  await user.click(screen.getByRole("button", { name: "Acercar" }));
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(ref.current).toBe(screen.getByRole("button"));

  rerender(<IconButton ref={ref} label="Acercar" icon={LuPlus} onClick={onClick} disabled />);
  expect(screen.getByRole("button", { name: "Acercar" })).toBeDisabled();
});

it("shows its label and shortcut as a tooltip on keyboard focus", () => {
  const original = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? true : original.call(this, selector);
  });
  render(<IconButton label="Fuente de datos" shortcut="F" ariaKeyShortcuts="F" icon={LuPlus} />);
  const button = screen.getByRole("button", { name: "Fuente de datos" });
  expect(button).toHaveAttribute("aria-keyshortcuts", "F");
  act(() => button.focus());
  expect(document.querySelector(".vt-tooltip")).toHaveTextContent("Fuente de datosF");
});

it("keeps at least a 24px target in every size", () => {
  render(<IconButton label="Cerrar" icon={LuPlus} size="sm" />);
  expect(screen.getByRole("button").className).toMatch(/min-h-6 min-w-6/);
});

it("makes the pressed state perceivable: ≥ 3:1 against the surface and the idle icon (WCAG 1.4.11)", () => {
  const css = readFileSync(path.resolve(__dirname, "../../styles/tokens.css"), "utf8");
  const token = (name: string) => new RegExp(`--vt-${name}:\\s*(#[0-9a-f]{6})`, "i").exec(css)![1];
  render(<IconButton label="Mano" icon={LuPlus} pressed />);
  const className = screen.getByRole("button", { pressed: true }).className;
  expect(className).toContain("aria-pressed:bg-accent-strong");
  expect(className).toContain("aria-pressed:text-white");

  const pressedBg = token("accent-strong");
  expect(contrastRatio(pressedBg, token("surface"))).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(pressedBg, "#f1f5f9")).toBeGreaterThanOrEqual(3); // hover:bg-slate-100
  expect(contrastRatio("#ffffff", pressedBg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio("#ffffff", token("ink-muted"))).toBeGreaterThanOrEqual(3); // icon idle vs pressed
});
