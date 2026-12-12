import { describe, expect, it } from "vitest";
import type { DAGEdge, DAGNode } from "@/engine/types";
import { listConnectTargets } from "./connectTargets";

const node = (id: string, type = "table") => ({ id, type, config: {} }) as unknown as DAGNode;
const edge = (fromNodeId: string, toNodeId: string, toInputIndex = 0): DAGEdge => ({
  id: `${fromNodeId}-${toNodeId}-${toInputIndex}`,
  fromNodeId,
  toNodeId,
  toInputIndex,
});
const nodes = { src: node("src", "from"), a: node("a"), b: node("b"), j: node("j", "join") };
const pick = (targets: ReturnType<typeof listConnectTargets>) =>
  targets.map((target) => `${target.nodeId}:${target.inputIndex}${target.replacesFromNodeId ? `<-${target.replacesFromNodeId}` : ""}`);

describe("listConnectTargets", () => {
  it("offers every other step that takes an input, one entry per input, in the steps' order", () => {
    expect(pick(listConnectTargets({ sourceId: "a", nodes, edges: [] }))).toEqual(["b:0", "j:0", "j:1"]);
    const targets = listConnectTargets({ sourceId: "src", nodes, edges: [] });
    expect(pick(targets)).toEqual(["a:0", "b:0", "j:0", "j:1"]);
    expect(targets.map((target) => target.inputCount)).toEqual([1, 1, 2, 2]);
  });

  it("never offers the step itself or a «Fuente de datos»", () => {
    const ids = listConnectTargets({ sourceId: "a", nodes, edges: [] }).map((target) => target.nodeId);
    expect(ids).not.toContain("a");
    expect(ids).not.toContain("src");
  });

  it("leaves out a step that would close a cycle, also through other steps", () => {
    const edges = [edge("a", "b"), edge("b", "j", 0)];
    expect(pick(listConnectTargets({ sourceId: "j", nodes, edges }))).toEqual([]);
    expect(pick(listConnectTargets({ sourceId: "b", nodes, edges }))).toEqual(["j:1"]);
  });

  it("leaves out the input this step already feeds and says which connection a taken input would replace", () => {
    const edges = [edge("src", "a"), edge("a", "j", 0)];
    expect(pick(listConnectTargets({ sourceId: "a", nodes, edges }))).toEqual(["b:0", "j:1"]);
    expect(pick(listConnectTargets({ sourceId: "b", nodes, edges }))).toEqual(["a:0<-src", "j:0<-a", "j:1"]);
  });

  it("returns nothing for a step that is not on view", () => {
    expect(listConnectTargets({ sourceId: "gone", nodes, edges: [] })).toEqual([]);
  });
});
