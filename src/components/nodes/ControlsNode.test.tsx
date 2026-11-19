import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import type { DAGNode } from "@/engine/types";
import { t } from "@/i18n";
import ControlsNodeBody from "./ControlsNode";

const setters: { apply: (patch: { controls: unknown[] }) => void } = { apply: () => undefined };

vi.mock("@/stores/dagStore", () => ({
  useDagStore: (sel: (s: unknown) => unknown) =>
    sel({
      updateNodeConfig: (_id: string, patch: { controls: unknown[] }) => setters.apply(patch),
      executeDirty: vi.fn(),
      getUpstreamNodeIds: () => ["up"],
      nodes: { up: { result: { columns: [{ name: "a", type: "VARCHAR" }], rows: [], totalRows: 0, sql: "" } } },
    }),
}));

function Harness() {
  const [controls, setControls] = useState([
    { id: "1", type: "text", column: "a", value: undefined },
    { id: "2", type: "text", column: "a", value: undefined },
  ]);
  useEffect(() => {
    setters.apply = (patch) => setControls(patch.controls as typeof controls);
  }, []);
  const node = { id: "n", type: "controls", config: { controls }, inputIds: ["up"], status: "idle", result: null, pageId: "p" } as unknown as DAGNode;
  return <ControlsNodeBody node={node} />;
}

describe("ControlsNode focus", () => {
  it("moves focus to the next filter's remove button, then to the add button, never to body", () => {
    render(<Harness />);
    // With filters, the step opens on «Usar filtros»; removing filters happens in «Configurar».
    fireEvent.click(screen.getByRole("tab", { name: t("nodes.controls.tabs.configure") }));
    const first = screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 1 }) });
    first.focus();
    fireEvent.click(first);
    const remaining = screen.getByRole("button", { name: t("nodes.controls.removeFilter", { n: 1 }) });
    expect(remaining).toHaveFocus();
    fireEvent.click(remaining);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveAttribute("data-add-row");
  });
});
