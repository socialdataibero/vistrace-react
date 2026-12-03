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
  it("follows external query changes while preserving a pending draft", () => {
    const original = "SELECT * FROM input";
    const count = "SELECT COUNT(*) AS n FROM input";
    const external = "SELECT amount FROM input";
    const nodeWithQuery = (query: string) => ({ ...runningNode, config: { query, autoRun: false } });
    const { rerender } = render(<SQLNodeBody node={nodeWithQuery(original)} />);
    const editor = screen.getByRole("textbox");

    fireEvent.change(editor, { target: { value: count } });
    rerender(<SQLNodeBody node={nodeWithQuery(count)} />);
    expect(screen.queryByText(/Consulta sin ejecutar/)).not.toBeInTheDocument();

    rerender(<SQLNodeBody node={nodeWithQuery(original)} />);
    expect(editor).toHaveValue(original);
    rerender(<SQLNodeBody node={nodeWithQuery(count)} />);
    expect(editor).toHaveValue(count);

    fireEvent.change(editor, { target: { value: "" } });
    rerender(<SQLNodeBody node={nodeWithQuery(external)} />);
    expect(editor).toHaveValue("");
    expect(screen.getByText(/Consulta sin ejecutar/)).toBeInTheDocument();
  });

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
