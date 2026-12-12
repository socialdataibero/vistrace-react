import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DAGNode } from "@/engine/types";
import { dagStoreApi as dagStore } from "@/stores/dagStore";
import JoinNodeBody from "./JoinNode";

function table(id: string, column: string) {
  return {
    id,
    type: "from",
    inputIds: [],
    pageId: "p",
    status: "success",
    config: {},
    result: { columns: [{ name: column, type: "VARCHAR", nullable: true }], rows: [{ [column]: "a" }], totalRows: 1, sql: "" },
  } as unknown as DAGNode;
}

describe("JoinNode with the real store", () => {
  it("lists the columns of the table that replaces input 2 at once", () => {
    const join = { id: "j", type: "join", inputIds: ["l", "r"], pageId: "p", status: "idle", result: null, config: { joinType: "INNER", configVersion: 0, lastRunVersion: 0 } } as unknown as DAGNode;
    act(() => {
      dagStore.setState({
        nodes: { l: table("l", "left_col"), r: table("r", "old_col"), r2: table("r2", "new_col"), j: join },
        edges: [
          { id: "e1", fromNodeId: "l", toNodeId: "j", toInputIndex: 0 },
          { id: "e2", fromNodeId: "r", toNodeId: "j", toInputIndex: 1 },
        ],
      });
    });
    render(<JoinNodeBody node={join} />);
    expect(screen.getAllByRole("option", { name: "old_col" }).length).toBeGreaterThan(0);
    act(() => {
      dagStore.setState({
        edges: [
          { id: "e1", fromNodeId: "l", toNodeId: "j", toInputIndex: 0 },
          { id: "e3", fromNodeId: "r2", toNodeId: "j", toInputIndex: 1 },
        ],
      });
    });
    expect(screen.queryByRole("option", { name: "old_col" })).toBeNull();
    expect(screen.getAllByRole("option", { name: "new_col" }).length).toBeGreaterThan(0);
  });

  it("lists the columns of the table that replaces input 1 at once", () => {
    const join = { id: "j", type: "join", inputIds: ["l", "r"], pageId: "p", status: "idle", result: null, config: { joinType: "INNER", configVersion: 0, lastRunVersion: 0 } } as unknown as DAGNode;
    act(() => {
      dagStore.setState({
        nodes: { l: table("l", "old_col"), l2: table("l2", "new_col"), r: table("r", "right_col"), j: join },
        edges: [
          { id: "e1", fromNodeId: "l", toNodeId: "j", toInputIndex: 0 },
          { id: "e2", fromNodeId: "r", toNodeId: "j", toInputIndex: 1 },
        ],
      });
    });
    render(<JoinNodeBody node={join} />);
    expect(screen.getAllByRole("option", { name: "old_col" }).length).toBeGreaterThan(0);
    act(() => {
      dagStore.setState({
        edges: [
          { id: "e3", fromNodeId: "l2", toNodeId: "j", toInputIndex: 0 },
          { id: "e2", fromNodeId: "r", toNodeId: "j", toInputIndex: 1 },
        ],
      });
    });
    expect(screen.queryByRole("option", { name: "old_col" })).toBeNull();
    expect(screen.getAllByRole("option", { name: "new_col" }).length).toBeGreaterThan(0);
  });
});
