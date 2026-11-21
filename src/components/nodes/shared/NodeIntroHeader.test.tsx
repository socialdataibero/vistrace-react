import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { t } from "@/i18n";
import NodeIntroHeader from "./NodeIntroHeader";

describe("NodeIntroHeader", () => {
  it("renders the title as a heading and is not an alert", () => {
    const { container } = render(<NodeIntroHeader title="Unir tablas" description="Combina dos tablas." />);
    expect(screen.getByRole("heading", { name: "Unir tablas" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(container.innerHTML).not.toMatch(/amber|yellow|red-/);
  });

  it("has no coloured left bar", () => {
    const { container } = render(<NodeIntroHeader title="Agrupar" step={1} />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.className).not.toMatch(/border-l-/);
    expect(box.getAttribute("style") ?? "").not.toMatch(/border-left-color/);
  });

  it("is not a landmark: no region per step intro", () => {
    render(<NodeIntroHeader title="Unir tablas" />);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("reaches the info tooltip with the keyboard and closes it with Escape", async () => {
    const user = userEvent.setup();
    render(<NodeIntroHeader title="Unir tablas" description="Combina dos tablas." />);
    await user.tab();
    const trigger = screen.getByRole("button", { name: t("nodes.info.label", { title: "Unir tablas" }) });
    expect(trigger).toHaveFocus();
    expect(await screen.findByRole("tooltip", { hidden: true })).toHaveTextContent("Combina dos tablas.");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
  });

  it("omits the info button when there is no description", () => {
    render(<NodeIntroHeader title="Filtro interactivo" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
