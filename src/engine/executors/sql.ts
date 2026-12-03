import { SQLConfig } from "@/types/nodes";
import { DAGNode, ExecutionContext, NodeExecutor } from "../types";

export const SQL_MISSING_INPUT_ERROR =
  'Conecta una tabla primero. El alias "input" solo existe cuando este nodo SQL tiene una conexión de entrada.';
export const SQL_MISSING_INPUT2_ERROR =
  'La consulta usa "input2", pero la segunda entrada del nodo SQL no tiene ninguna tabla conectada.';

export const executeSql: NodeExecutor = async (
  node: DAGNode,
  context: ExecutionContext
): Promise<string> => {
  const config = node.config as SQLConfig;
  if (!config.query || config.query.trim() === "") {
    throw new Error("No SQL query provided");
  }

  let query = config.query;
  const upstreamIds = context.getUpstreamNodes(node.id);
  const referencesFriendlyInput = /\binput1?\b/i.test(query);
  const referencesSecondInput = /\binput2\b/i.test(query);
  const firstInput = context.getInputNodeAt(node.id, 0);
  const secondInput = context.getInputNodeAt(node.id, 1);

  if ((referencesFriendlyInput || referencesSecondInput) && upstreamIds.length === 0) {
    throw new Error(SQL_MISSING_INPUT_ERROR);
  }
  if (referencesSecondInput && !secondInput) {
    throw new Error(SQL_MISSING_INPUT2_ERROR);
  }

  // Aliases follow the ports: "input"/"input1" is the first input, "input2" the second.
  // Older canvases may hold a single edge on another port; "input" then means that edge.
  const inputTable = firstInput ?? (referencesSecondInput ? undefined : upstreamIds[0]);
  if (referencesFriendlyInput && !inputTable) {
    throw new Error(SQL_MISSING_INPUT_ERROR);
  }
  if (inputTable) query = query.replace(/\binput1?\b/gi, `"_node_${inputTable}"`);
  if (secondInput) query = query.replace(/\binput2\b/gi, `"_node_${secondInput}"`);

  // Also replace raw node UUIDs (for backwards compat)
  for (const upId of upstreamIds) {
    query = query.replace(
      new RegExp(`\\b${upId}\\b`, "g"),
      `"_node_${upId}"`
    );
  }

  return query;
};
