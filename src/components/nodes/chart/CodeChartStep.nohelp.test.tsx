import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { t, tp } from "@/i18n";
import type { DAGNode } from "@/engine/types";

// «Crear gráfica desde código» with SHOW_CODE_STRUCTURE_HELP = false: no help button, the card header is the one of
// the «Código» tab, and without notes there is no row above the card. The mocked help still renders a button, so a step that ignored the constant would fail.

vi.mock("./CodeStructureHelp", () => ({
  SHOW_CODE_STRUCTURE_HELP: false,
  default: function FakeHelp() {
    return <button type="button" aria-label="Estructura del código">?</button>;
  },
}));

vi.mock("./sandbox/CodeChartSurface", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sandbox/CodeChartSurface")>();
  return {
    ...actual,
    default: function FakeSurface(props: { title: string; className?: string }) {
      return <iframe data-testid="surface" title={props.title} className={props.className} />;
    },
  };
});

vi.mock("@/stores/dagStore", () => {
  const upstream = { id: "up", result: { columns: [{ name: "region", type: "VARCHAR" }], rows: [{ region: "a" }] } };
  const state = { updateNodeConfig: () => {}, getUpstreamNodeIds: () => ["up"], nodes: { up: upstream } };
  return { useDagStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

import CodeChartStep from "./CodeChartStep";

const withCode = (customCode: string) => ({ id: "c1", type: "chart", config: { variant: "code", customEnabled: true, customCode } } as unknown as DAGNode);
const node = withCode("x()");

describe("CodeChartStep without the «Estructura» help", () => {
  it("shows no help button and the card header is unchanged", () => {
    const { container } = render(<CodeChartStep node={node} />);
    expect(screen.queryByRole("button", { name: t("charts.codeStep.help.button") })).toBeNull();
    const run = screen.getByRole("button", { name: t("charts.code.run") });
    const header = run.parentElement as HTMLElement;
    expect(header.children).toHaveLength(2);
    expect(header.firstElementChild?.className).toBe("text-[11px] font-medium text-ink-muted");
    expect(header.firstElementChild?.textContent).toBe(t("charts.code.heading"));
    expect(container.querySelector(".w-64.flex-shrink-0")?.querySelectorAll("button")).toHaveLength(1);
  });

  it("without notes there is no row above the card: the column's only content is the card", () => {
    const { container } = render(<CodeChartStep node={withCode("// Filas: region (texto)\nx()")} />);
    const scroller = container.querySelector(".w-64.flex-shrink-0 .overflow-y-auto") as HTMLElement;
    expect(scroller.children).toHaveLength(1);
    const items = scroller.firstElementChild as HTMLElement;
    expect(items.className).toContain("space-y-2");
    expect(items.children).toHaveLength(1);
    expect(items.firstElementChild?.contains(screen.getByLabelText(t("charts.code.editorLabel")))).toBe(true);
  });

  it("with notes the row above the card holds only «N notas»", () => {
    const { container } = render(<CodeChartStep node={withCode("// Filas: region (texto), inexistente (texto)\nx()")} />);
    const scroller = container.querySelector(".w-64.flex-shrink-0 .overflow-y-auto") as HTMLElement;
    expect(scroller.children).toHaveLength(2);
    const row = scroller.firstElementChild as HTMLElement;
    const buttons = row.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toBe(screen.getByRole("button", { name: tp("charts.codeStep.header.notesJump", 1) }));
    expect(screen.queryByRole("button", { name: t("charts.codeStep.help.button") })).toBeNull();
  });
});
