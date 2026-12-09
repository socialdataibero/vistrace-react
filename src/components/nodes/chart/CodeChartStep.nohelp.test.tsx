import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { t } from "@/i18n";
import type { DAGNode } from "@/engine/types";

// «Crear gráfica desde código» with SHOW_CODE_STRUCTURE_HELP = false: no help button, and the card header is the
// one of the «Código» tab. The mocked help still renders a button, so a step that ignored the constant would fail.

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

const node = { id: "c1", type: "chart", config: { variant: "code", customEnabled: true, customCode: "x()" } } as unknown as DAGNode;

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
});
