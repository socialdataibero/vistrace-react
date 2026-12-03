import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { DAGNode } from "@/engine/types";
import ChartNode from "./ChartNode";

it("shows Spanish tabs and chart types in the chart editor", () => {
  const node: DAGNode = {
    id: "chart",
    pageId: "page",
    type: "chart",
    config: {},
    inputIds: [],
    status: "idle",
    result: null,
  };

  render(<ChartNode node={node} />);

  for (const name of ["Tipo", "Datos", "Opciones", "Personalizar", "Columnas", "Barras"]) {
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  }
});
