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
            { id: "f", type: "dropdown", column: "lengua", label: "Lenguas", value: ["Maya", "Náhuatl", "Zapoteco"], widget: "checkbox" },
            { id: "g", type: "dropdown", column: "activo", label: "Estado", value: ["true", "false"] },
            { id: "h", type: "dropdown", column: "lengua", label: "Muchas", value: ["A", "B", "C", "D", "E", "F"] },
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
      "Lenguas: Maya, Náhuatl y Zapoteco",
      "Estado: Sí y No",
      "Muchas: A, B, C y 3 más",
    ]);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says that every row passes when no filter has a value", () => {
    render(<PresentationNodeBody node={controlsNode([{ id: "a", type: "dropdown", column: "lengua", value: [" "] }])} />);
    expect(screen.getByText(t("nodes.controls.summary.none"))).toBeInTheDocument();
    expect(screen.getByText("Sin filtros activos: pasan todas las filas.")).toBeInTheDocument();
  });
});

describe("PresentationNodeBody — table", () => {
  it("shows up to 20 rows, not the 8 of the editing preview", () => {
    const big = {
      columns: [{ name: "id", type: "BIGINT", nullable: false }],
      rows: Array.from({ length: 465 }, (_, i) => ({ id: i })),
      totalRows: 465,
      sql: "",
    };
    Object.assign(state, { nodes: {}, getUpstreamNodeIds: () => [] });
    const node = { id: "t", type: "table", config: {}, inputIds: [], result: big, status: "success", pageId: "p" } as unknown as DAGNode;
    render(<PresentationNodeBody node={node} />);
    expect(screen.getByText("Mostrando 20 de 465 filas")).toBeInTheDocument();
  });
});
