import { PersistedAppState } from "@/lib/persistence";

export const UNTRUSTED_CODE_MESSAGE =
  "Este código JavaScript viene de un archivo o lienzo de otra persona. Revísalo y pulsa «Ejecutar» para activarlo.";

/** Marks every JavaScript node of a canvas that came from someone else, so its code does not run on its own. */
export function markImportedCodeUntrusted(state: PersistedAppState): PersistedAppState {
  const nodes = Object.fromEntries(
    Object.entries(state.dag.nodes).map(([id, node]) => [
      id,
      node.type === "javascript" ? { ...node, config: { ...node.config, untrusted: true } } : node,
    ])
  );
  return { ...state, dag: { ...state.dag, nodes } };
}
