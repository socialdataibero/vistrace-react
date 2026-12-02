const LEADING_TRIVIA = /^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/;
const OWN_WITH = /^with(\s+recursive)?\b/i;

/**
 * Puts the upstream node CTEs in front of a node query. A query that already starts with its own
 * WITH list is merged into one list, because "WITH a AS (...) WITH b AS (...)" is a syntax error.
 */
export function prependCtes(ctes: string[], sql: string): string {
  if (ctes.length === 0) return sql;
  const body = sql.replace(LEADING_TRIVIA, "");
  const own = body.match(OWN_WITH);
  if (!own) return `WITH ${ctes.join(", ")} ${sql}`;
  const keyword = own[1] ? "WITH RECURSIVE" : "WITH";
  return `${keyword} ${ctes.join(", ")}, ${body.slice(own[0].length).trimStart()}`;
}
