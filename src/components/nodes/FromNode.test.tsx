import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import FromNodeBody from "./FromNode";

vi.mock("@/stores/dagStore", () => ({ useDagStore: (sel: (s: unknown) => unknown) => sel({ updateNodeConfig: vi.fn() }) }));
vi.mock("@/stores/dataStore", () => ({ useDataStore: (sel: (s: unknown) => unknown) => sel({ tables: [{ name: "juegos", columns: [] }] }) }));

const node = {
  id: "n1",
  type: "from",
  config: { tableName: "juegos", filters: [] },
  inputIds: [],
  status: "success",
  pageId: "p",
  result: {
    columns: Array.from({ length: 7 }, (_, i) => ({ name: `c${i}`, type: "VARCHAR", nullable: true })),
    rows: Array.from({ length: 16 }, (_, i) => Object.fromEntries(Array.from({ length: 7 }, (_, c) => [`c${c}`, `${i}`]))),
    totalRows: 16,
    sql: "",
  },
} as unknown as DAGNode;

describe("FromNode", () => {
  it("renders one single rows/columns footer", () => {
    const { container } = render(<FromNodeBody node={node} />);
    expect(screen.getAllByText(/filas/)).toHaveLength(1);
    expect(screen.getAllByText(/columnas/)).toHaveLength(1);
    expect(screen.getByText("Mostrando 8 de 16 filas")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/rows|columns/);
  });

  it("labels the table select in Spanish", () => {
    render(<FromNodeBody node={node} />);
    expect(screen.getByLabelText("Tabla de origen")).toHaveValue("juegos");
  });
});
