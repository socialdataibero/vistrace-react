import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SQLNodeBody from "./SQLNode";
import { dagStoreApi } from "@/stores/dagStore";
import type { DAGNode } from "@/engine/types";

const runningNode = {
  id: "sql",
  type: "sql",
  pageId: "p",
  inputIds: ["src"],
  config: { query: "SELECT * FROM input", autoRun: false },
  status: "running",
  result: { columns: [{ name: "amount", type: "INTEGER", nullable: true }], rows: [{ amount: 10 }], totalRows: 1, sql: "" },
} as unknown as DAGNode;

describe("SQLNodeBody", () => {
  it("runs a new draft while the previous query is still running and marks the old preview", () => {
    const updateNodeConfig = vi.fn();
    dagStoreApi.setState({ updateNodeConfig });
    render(<SQLNodeBody node={runningNode} />);

    expect(screen.getByRole("button", { name: "Ejecutando…" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "SELECT COUNT(*) AS n FROM input" } });

    expect(screen.getByRole("status")).toHaveTextContent("resultado de la consulta anterior");
    fireEvent.click(screen.getByRole("button", { name: "▶ Ejecutar" }));
    expect(updateNodeConfig).toHaveBeenCalledWith("sql", { query: "SELECT COUNT(*) AS n FROM input" });
  });
});
