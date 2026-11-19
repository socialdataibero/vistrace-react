/**
 * SQL text of the read-only auxiliary queries that give the filter bar its options and bounds. They wrap the
 * upstream step's stored `result.sql` (fully expanded and self-contained) as a sub-query. Only identifiers are
 * interpolated, always through `quoteIdent`; no person-typed value ever reaches these strings.
 */

/** Options shown per select / radio list; the options query asks for one more to detect a cut list. */
export const OPTIONS_LIMIT = 500;

/** A DuckDB identifier: wrapped in double quotes, inner double quotes doubled. Safe for any string. */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Distinct non-null values of `column` as text (`v`) with their row count (`n`), ordered as text. Default
 * limit OPTIONS_LIMIT + 1: getting that many rows back means the list was cut. Throws RangeError when
 * `limit` is not a positive integer.
 */
export function buildDistinctValuesSql(upstreamSql: string, column: string, limit: number = OPTIONS_LIMIT + 1): string {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError(`limit must be a positive integer, got ${limit}`);
  }
  const col = quoteIdent(column);
  return `SELECT CAST(${col} AS VARCHAR) AS v, COUNT(*) AS n FROM (${upstreamSql}) AS _s WHERE ${col} IS NOT NULL GROUP BY 1 ORDER BY 1 LIMIT ${limit}`;
}

/** Number of distinct non-null values of `column` (`total`). Run only when the options list came back cut. */
export function buildDistinctCountSql(upstreamSql: string, column: string): string {
  return `SELECT COUNT(DISTINCT ${quoteIdent(column)}) AS total FROM (${upstreamSql}) AS _s`;
}

/** Minimum (`lo`), maximum (`hi`) and distinct count (`d`) of `column`; NULLs are ignored by DuckDB. */
export function buildBoundsSql(upstreamSql: string, column: string): string {
  const col = quoteIdent(column);
  return `SELECT MIN(${col}) AS lo, MAX(${col}) AS hi, COUNT(DISTINCT ${col}) AS d FROM (${upstreamSql}) AS _s`;
}
