import { PersistedAppState } from "@/lib/persistence";

export const UNTRUSTED_CODE_MESSAGE =
  "Este código JavaScript viene de un archivo o lienzo de otra persona. Revísalo y pulsa «Ejecutar» para activarlo.";

/** Marks every JavaScript node of a canvas that came from someone else, so its code does not run on its own. */
export function markImportedCodeUntrusted(state: PersistedAppState): PersistedAppState {
  const nodes = Object.fromEntries(
    Object.entries(state.dag.nodes).map(([id, node]) => [
      id,
      node.type === "javascript" ? { ...node, config: { ...node.config, untrusted: true } }
        // Custom chart code also runs as JavaScript; turn it off so the user re-applies it after reviewing.
        : node.type === "chart" && (node.config as { customEnabled?: boolean }).customEnabled
          ? { ...node, config: { ...node.config, customEnabled: false } }
          : node,
    ])
  );
  return { ...state, dag: { ...state.dag, nodes } };
}
