import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useJoinErrorContext } from "./useJoinErrorContext";

const state = {
  nodes: { s1: { config: { query: "SELEC * FROM entrada" } } },
  getUpstreamNodeIds: () => [] as string[],
};
vi.mock("@/stores/dagStore", () => ({
  useDagStore: (selector: (s: typeof state) => unknown) => selector(state),
}));

describe("useJoinErrorContext", () => {
  it("gives the query text of a SQL step", () => {
    const { result } = renderHook(() => useJoinErrorContext("s1", "sql"));
    expect(result.current).toEqual({ nodeType: "sql", sql: "SELEC * FROM entrada" });
  });

  it("gives only the node type for other steps", () => {
    const { result } = renderHook(() => useJoinErrorContext("s1", "table"));
    expect(result.current).toEqual({ nodeType: "table" });
  });
});
