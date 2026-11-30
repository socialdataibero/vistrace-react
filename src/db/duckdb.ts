import { apiFetch } from "@/lib/session";
/**
 * DuckDB client — all operations are delegated to the NestJS server.
 */
import { ColumnInfo, QueryResult } from "@/types/nodes";

import { getToken } from "@/stores/authStore";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000/api";

// ─── HTTP helpers ─────────────────────────────────────────────────────────────

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getToken();
  return token
    ? { Authorization: `Bearer ${token}`, ...extra }
    : { ...extra };
}

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await apiFetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message ?? `Error ${res.status}: ${path}`,
    );
  }
  return res.json() as Promise<T>;
}

async function apiGet<T>(path: string): Promise<T> {
  const res = await apiFetch(`${API_BASE}${path}`, { headers: authHeaders() });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { message?: string }).message ?? `Error ${res.status}: ${path}`,
    );
  }
  return res.json() as Promise<T>;
}

export async function executeQuery(sql: string): Promise<QueryResult> {
  const result = await apiPost<QueryResult>("/query/execute", { sql });
  return { ...result, columns: result.columns };
}

export async function executeQueryLimited(
  sql: string,
  limit = 250,
): Promise<QueryResult> {
  const result = await apiPost<QueryResult>("/query/execute-limited", {
    sql,
    limit,
  });
  return { ...result, columns: result.columns };
}

/** Workspaces whose saved canvas still uses the table. */
export async function getTableUsage(tableName: string): Promise<Array<string | null>> {
  const usage = await apiGet<{ workspaces: Array<string | null> }>(`/tables/${encodeURIComponent(tableName)}/usage`);
  return usage.workspaces;
}

export async function exportTableData(tableName: string): Promise<{
  columns: ColumnInfo[];
  rowCount: number;
  rows: Record<string, unknown>[];
  dataEmbedded: boolean;
}> {
  return apiGet(`/tables/${encodeURIComponent(tableName)}/export`);
}

export async function importTableData(
  tableName: string,
  rows: Record<string, unknown>[],
  columns: ColumnInfo[],
): Promise<{ columns: ColumnInfo[]; rowCount: number }> {
  return apiPost("/tables/import", { tableName, rows, columns });
}
