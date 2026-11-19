import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { DAGNode } from "@/engine/types";
import { t } from "@/i18n";
import JoinNodeBody from "./JoinNode";

const state: Record<string, unknown> = {};
vi.mock("@/stores/dagStore", () => ({ useDagStore: (sel: (s: unknown) => unknown) => sel(state) }));

function result(columns: { name: string; type: string; role?: "join_key" }[], rows: Record<string, unknown>[]) {
  return { columns: columns.map((c) => ({ ...c, nullable: true })), rows, totalRows: rows.length, sql: "" };
}

function setup(joinStatus: DAGNode["status"], leftType: string, rightType: string) {
  const left = { id: "l", result: result([{ name: "name", type: leftType, role: "join_key" }], [{ name: "a" }]) };
  const right = { id: "r", result: result([{ name: "appid", type: rightType }], [{ appid: 1 }]) };
  Object.assign(state, {
    nodes: { l: left, r: right },
    getUpstreamNodeIds: () => ["l", "r"],
    updateNodeConfig: vi.fn(),
    executeDirty: vi.fn(),
  });
  return {
    id: "j",
    type: "join",
    inputIds: ["l", "r"],
    pageId: "p",
    status: joinStatus,
    result: null,
    config: { joinType: "INNER", leftColumn: "name", rightColumn: "appid", configVersion: 1, lastRunVersion: 1 },
  } as unknown as DAGNode;
}

describe("JoinNode", () => {
  beforeEach(() => vi.clearAllMocks());

  it("warns before running when the key columns hold different kinds of data", () => {
    render(<JoinNodeBody node={setup("idle", "VARCHAR", "BIGINT")} />);
    const warning = screen.getByRole("status", { name: "" });
    expect(warning).toHaveTextContent(t("nodes.join.mismatch.title"));
    expect(warning).toHaveTextContent("«name» tiene texto");
    expect(warning).toHaveTextContent("«appid» tiene números enteros");
  });

  it("does not warn when the types are compatible", () => {
    render(<JoinNodeBody node={setup("idle", "BIGINT", "DOUBLE")} />);
    expect(screen.queryByText(t("nodes.join.mismatch.title"))).toBeNull();
  });

  it("never says it is ready while the step is in error", () => {
    render(<JoinNodeBody node={setup("error", "VARCHAR", "VARCHAR")} />);
    expect(screen.queryByText(t("nodes.status.ready"))).toBeNull();
    expect(screen.getByText(t("nodes.status.seeError"))).toBeInTheDocument();
  });

  it("shows plain Spanish join types while keeping the values", () => {
    render(<JoinNodeBody node={setup("idle", "VARCHAR", "VARCHAR")} />);
    const select = screen.getByLabelText(t("nodes.join.joinType")) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["INNER", "LEFT", "RIGHT", "FULL"]);
    expect(select.options[0]).toHaveTextContent(t("nodes.join.types.INNER"));
  });

  it("marks the key column as '(clave)' after the name", () => {
    render(<JoinNodeBody node={setup("idle", "VARCHAR", "VARCHAR")} />);
    expect(screen.getByRole("option", { name: "name (clave)" })).toBeInTheDocument();
  });
});
