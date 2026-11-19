import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import { t } from "@/i18n";
import { OPEN_MAX } from "@/lib/filterControls";
import PresentationNodeBody from "./PresentationNodeBody";

const state: Record<string, unknown> = {};
vi.mock("@/stores/dagStore", () => ({ useDagStore: (sel: (s: unknown) => unknown) => sel(state) }));

const upstream = {
  columns: [
    { name: "lengua", type: "VARCHAR", nullable: true },
    { name: "activo", type: "BOOLEAN", nullable: true },
  ],
  rows: [{ lengua: "Maya", activo: true }],
  totalRows: 1,
  sql: "",
};

function controlsNode(controls: unknown[], result: unknown = null) {
  Object.assign(state, { nodes: { up: { id: "up", result: upstream, status: "success" } }, getUpstreamNodeIds: () => ["up"] });
  return { id: "f", type: "controls", config: { controls }, inputIds: ["up"], result, status: result ? "success" : "idle", pageId: "p" } as unknown as DAGNode;
}

describe("PresentationNodeBody — Filtro interactivo", () => {
  it("lists only the active filters as «Etiqueta: valor», without widgets", () => {
    render(
      <PresentationNodeBody
        node={controlsNode(
          [
            { id: "a", type: "dropdown", column: "lengua", label: "Lengua", value: "Náhuatl", widget: "select" },
            { id: "b", type: "slider", column: "pct", label: "Hablantes (%)", value: [1, OPEN_MAX] },
            { id: "c", type: "text", column: "nombre", label: "Nombre", value: "san" },
            { id: "d", type: "dropdown", column: "activo", label: "Activo", value: "true" },
            { id: "e", type: "date", column: "fecha" },
          ],
          upstream
        )}
      />
    );
    const list = screen.getByRole("list", { name: t("nodes.controls.summary.label") });
    expect(Array.from(list.querySelectorAll("li")).map((item) => item.textContent)).toEqual([
      "Lengua: Náhuatl",
      "Hablantes (%): 1 o más",
      "Nombre contiene «san»",
      "Activo: Sí",
    ]);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says «Sin filtros activos» when no filter has a value", () => {
    render(<PresentationNodeBody node={controlsNode([{ id: "a", type: "dropdown", column: "lengua" }])} />);
    expect(screen.getByText(t("nodes.controls.summary.none"))).toBeInTheDocument();
  });
});
