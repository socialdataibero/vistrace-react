"use client";

import { DAGNode } from "@/engine/types";
import { FromConfig } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";

function useInputLabel(nodeId: string, inputIndex: number): string | null {
  return useDagStore((s) => {
    const edge = s.edges.find((item) => item.toNodeId === nodeId && item.toInputIndex === inputIndex);
    const upstream = edge ? s.nodes[edge.fromNodeId] : undefined;
    if (!upstream) return null;
    if (upstream.type === "from") return (upstream.config as FromConfig).tableName || "Fuente sin tabla";
    return `${upstream.type}_${upstream.id.slice(0, 5)}`;
  });
}

// Tells the user which table each SQL alias reads, so the optional second port is never a guess.
export default function SqlInputSummary({ node }: { node: DAGNode }) {
  const first = useInputLabel(node.id, 0);
  const second = useInputLabel(node.id, 1);

  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-[11px] text-slate-600" aria-label="Entradas de la consulta">
      <dt className="font-mono font-semibold text-slate-900">input</dt>
      <dd className="truncate">{first ?? "sin conectar"}</dd>
      <dt className="font-mono font-semibold text-slate-900">input2</dt>
      <dd className="truncate">{second ?? "opcional: conecta una segunda tabla a la entrada inferior"}</dd>
    </dl>
  );
}
