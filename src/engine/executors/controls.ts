import { ControlDefinition, ControlsConfig } from "@/types/nodes";
import { DAGNode, ExecutionContext, NodeExecutor } from "../types";
import { escapeSqlString } from "../sqlUtils";

type ControlWithOptions = ControlDefinition & { caseInsensitive?: boolean };

const isBlank = (value: unknown): boolean => String(value ?? "").trim().length === 0;
const isMissing = (value: unknown): boolean => value === undefined || value === null || value === "";

/** A control adds a condition only when it has a column and a value its type can use. */
function isUsable(control: ControlDefinition): boolean {
  if (!control.column) return false;
  const { value } = control;
  switch (control.type) {
    case "dropdown":
      return Array.isArray(value) ? value.some((item) => !isBlank(item)) : !isBlank(value);
    case "text":
      return !isBlank(value);
    case "slider":
      return Array.isArray(value) ? value.length === 2 && !value.some(isMissing) : !isMissing(value);
    case "date":
      return Array.isArray(value) ? value.length === 2 && !value.some(isBlank) : !isBlank(value);
    default:
      return false;
  }
}

export const executeControls: NodeExecutor = async (
  node: DAGNode,
  context: ExecutionContext
): Promise<string> => {
  const config = node.config as ControlsConfig;
  const upstreamIds = context.getUpstreamNodes(node.id);

  if (upstreamIds.length === 0) {
    throw new Error("Controls node requires an input connection");
  }

  let sql = `SELECT * FROM "_node_${upstreamIds[0]}"`;
  const conditions: string[] = [];

  for (const control of config.controls || []) {
    if (!isUsable(control)) continue;

    switch (control.type) {
      case "dropdown":
        if (Array.isArray(control.value)) {
          const items = control.value.filter((item) => !isBlank(item));
          conditions.push(
            `"${control.column}" IN (${items.map((item) => `'${escapeSqlString(String(item))}'`).join(", ")})`
          );
        } else {
          conditions.push(`"${control.column}" = '${escapeSqlString(String(control.value))}'`);
        }
        break;
      case "slider":
        if (Array.isArray(control.value)) {
          conditions.push(
            `"${control.column}" BETWEEN ${Number(control.value[0])} AND ${Number(control.value[1])}`
          );
        } else {
          conditions.push(`"${control.column}" <= ${Number(control.value)}`);
        }
        break;
      case "text":
        conditions.push(
          `"${control.column}" ${(control as ControlWithOptions).caseInsensitive === true ? "ILIKE" : "LIKE"} '%${escapeSqlString(String(control.value))}%'`
        );
        break;
      case "date":
        if (Array.isArray(control.value)) {
          conditions.push(
            `"${control.column}" BETWEEN '${escapeSqlString(String(control.value[0]))}' AND '${escapeSqlString(String(control.value[1]))}'`
          );
        } else {
          conditions.push(`"${control.column}" = '${escapeSqlString(String(control.value))}'`);
        }
        break;
    }
  }

  if (conditions.length > 0) {
    sql += ` WHERE ${conditions.join(" AND ")}`;
  }

  return sql;
};
