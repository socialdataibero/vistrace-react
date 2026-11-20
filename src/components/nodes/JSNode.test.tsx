import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import { t } from "@/i18n";
import { getDefaultNodeConfig } from "@/lib/nodeConfig";
import JSNodeBody from "./JSNode";

const state: Record<string, unknown> = {};
vi.mock("@/stores/dagStore", () => ({ useDagStore: (sel: (s: unknown) => unknown) => sel(state) }));

function result(rows: Record<string, unknown>[], totalRows = rows.length) {
  const names = Object.keys(rows[0] ?? {});
  return { columns: names.map((name) => ({ name, type: "VARCHAR", nullable: true })), rows, totalRows, sql: "" };
}

function setup(node: Partial<DAGNode> & { config?: Record<string, unknown> }, upstream?: ReturnType<typeof result>) {
  const updateNodeConfig = vi.fn();
  Object.assign(state, {
    nodes: upstream ? { up: { id: "up", result: upstream } } : {},
    getUpstreamNodeIds: () => (upstream ? ["up"] : []),
    updateNodeConfig,
  });
  const fullNode = {
    id: "js",
    type: "javascript",
    inputIds: upstream ? ["up"] : [],
    pageId: "p",
    status: "idle",
    result: null,
    config: { code: "return input;" },
    ...node,
  } as unknown as DAGNode;
  return { node: fullNode, updateNodeConfig };
}

describe("JSNode", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the result as a table with its row count, not as JSON text", () => {
    // totalRows differs from the rows shown, so the table's own footer ("Mostrando 2 de 40 filas")
    // cannot stand in for the body's row count.
    const { node } = setup({ status: "success", result: result([{ ciudad: "Puebla" }, { ciudad: "León" }], 40) });
    const { container } = render(<JSNodeBody node={node} />);
    const table = screen.getByRole("table");
    expect(table).toHaveTextContent("ciudad");
    expect(table).toHaveTextContent("Puebla");
    expect(table).toHaveTextContent("León");
    expect(screen.getByText("40 filas")).toBeInTheDocument();
    expect(container.querySelector("pre")).toBeNull();
    expect(container.textContent).not.toContain('"ciudad"');
  });

  it("runs the edited code from the button", () => {
    const { node, updateNodeConfig } = setup({});
    render(<JSNodeBody node={node} />);
    fireEvent.change(screen.getByLabelText(t("nodes.javascript.code")), { target: { value: "return [];" } });
    fireEvent.click(screen.getByRole("button", { name: t("nodes.javascript.run") }));
    expect(updateNodeConfig).toHaveBeenCalledWith("js", { code: "return [];" });
  });

  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["⌘", { metaKey: true }],
  ])("runs the edited code with %s+Enter", (_label, modifier) => {
    const { node, updateNodeConfig } = setup({});
    render(<JSNodeBody node={node} />);
    const editor = screen.getByLabelText(t("nodes.javascript.code"));
    fireEvent.change(editor, { target: { value: "return input.slice(1);" } });
    fireEvent.keyDown(editor, { key: "Enter", ...modifier });
    expect(updateNodeConfig).toHaveBeenCalledWith("js", { code: "return input.slice(1);" });
  });

  it("disables the run button while the step is running", () => {
    const { node } = setup({ status: "running" });
    render(<JSNodeBody node={node} />);
    const button = screen.getByRole("button", { name: t("nodes.javascript.running") });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Ejecutando…");
  });

  it("leaves the error to the step frame", () => {
    const { node } = setup({ status: "error", error: "Upstream node has no results.", result: null });
    const { container } = render(<JSNodeBody node={node} />);
    expect(container.querySelector("pre")).toBeNull();
    expect(container.textContent).not.toMatch(/no se pudo ejecutar|Upstream/i);
  });

  it("says the code only receives the first preview rows of a larger previous step", () => {
    const rows = Array.from({ length: 250 }, (_, i) => ({ n: String(i) }));
    const { node } = setup({}, result(rows, 1000));
    render(<JSNodeBody node={node} />);
    expect(screen.getByText(t("nodes.javascript.truncatedInput", { shown: "250", total: "1,000" }))).toBeInTheDocument();
  });

  it("says nothing about truncation when all rows reach the code", () => {
    const { node } = setup({}, result([{ n: "1" }, { n: "2" }]));
    const { container } = render(<JSNodeBody node={node} />);
    expect(container.textContent).not.toContain("solo recibe");
  });

  it("says nothing about truncation without a previous step", () => {
    const { node } = setup({});
    const { container } = render(<JSNodeBody node={node} />);
    expect(container.textContent).not.toContain("solo recibe");
  });

  it("starts a step without code with the Spanish starter code", () => {
    const { node } = setup({ config: { code: "" } });
    render(<JSNodeBody node={node} />);
    expect(screen.getByLabelText(t("nodes.javascript.code"))).toHaveValue(t("nodes.javascript.defaultCode"));
    expect(t("nodes.javascript.defaultCode")).toBe("// «input» son las filas del paso anterior\nreturn input;");
  });

  it("shows the Spanish starter code for a step created from the palette", () => {
    const { node } = setup({ config: getDefaultNodeConfig("javascript") as unknown as Record<string, unknown> });
    render(<JSNodeBody node={node} />);
    expect(screen.getByLabelText(t("nodes.javascript.code"))).toHaveValue(t("nodes.javascript.defaultCode"));
  });

  it("keeps the code of an existing step", () => {
    const { node } = setup({ config: { code: "return input.filter((r) => r.n);" } });
    render(<JSNodeBody node={node} />);
    expect(screen.getByLabelText(t("nodes.javascript.code"))).toHaveValue("return input.filter((r) => r.n);");
  });
});
