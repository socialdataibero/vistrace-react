"use client";

/**
 * Options and bounds of one column of the upstream step, for the filter bar.
 *
 * They come from read-only auxiliary queries (src/lib/filterControls/queries.ts) over the upstream step's stored
 * `result.sql`, run with `executeQuery` from `@/db/duckdb`. Nothing is written to the config or to the store.
 * Results are cached per module (LRU, 50 entries) by upstream SQL + column + kind + upstream result version;
 * in-flight requests are shared. The version matters because some upstream steps keep the same SQL text while
 * their rows change (a JavaScript step always reads "_node_<id>_js"; a table replaced under the same name).
 * When the upstream step is not successful, has no SQL, or a query fails, the profile falls back to the
 * upstream preview rows (`source: "sample"`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { executeQuery } from "@/db/duckdb";
import {
  OPTIONS_LIMIT,
  buildBoundsSql,
  buildDistinctValuesSql,
  sortOptionValues,
  type ColumnKind,
} from "@/lib/filterControls";

export interface ColumnProfileData {
  /** Distinct non-null values as text, in display order (numeric order for numbers), at most OPTIONS_LIMIT. */
  options: string[];
  /** True when the column has more distinct values than `options` holds. */
  truncated: boolean;
  /** Distinct non-null values in the data (or in the sample), when known. */
  distinctCount: number | null;
  /** Lowest / highest value: numbers for numeric kinds, "YYYY-MM-DD" for dates and timestamps, else null. */
  min: number | string | null;
  max: number | string | null;
  /** "query": computed over all the upstream rows; "sample": computed from the preview rows only. */
  source: "query" | "sample";
  /** Number of preview rows used when `source` is "sample". */
  sampleSize: number | null;
}

export interface ColumnProfile extends ColumnProfileData {
  loading: boolean;
}

export const PROFILE_CACHE_SIZE = 50;

const cache = new Map<string, ColumnProfileData>();
const inflight = new Map<string, Promise<ColumnProfileData>>();

function cacheKey(sql: string, column: string, kind: ColumnKind, version: number): string {
  return `${kind}\u0001${column}\u0001${version}\u0001${sql}`;
}

const resultVersions = new WeakMap<object, number>();
let nextResultVersion = 1;

/**
 * A number that identifies one upstream result object: the store replaces the object whenever the upstream
 * step runs again, so a new result gets a new version even when its SQL text is the same. 0 for no result.
 */
export function upstreamResultVersion(result: object | null | undefined): number {
  if (!result) return 0;
  let version = resultVersions.get(result);
  if (version === undefined) {
    version = nextResultVersion++;
    resultVersions.set(result, version);
  }
  return version;
}

function remember(key: string, data: ColumnProfileData) {
  cache.delete(key);
  cache.set(key, data);
  while (cache.size > PROFILE_CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Test helper: empties the module cache. */
export function resetColumnProfileCache() {
  cache.clear();
  inflight.clear();
}

/** The cached profile, if any (marks it as recently used). */
export function getCachedColumnProfile(
  sql: string | null | undefined,
  column: string,
  kind: ColumnKind,
  version = 0
): ColumnProfileData | undefined {
  if (!sql) return undefined;
  const key = cacheKey(sql, column, kind, version);
  const data = cache.get(key);
  if (data) remember(key, data);
  return data;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})/;

function toBound(value: unknown, kind: ColumnKind): number | string | null {
  if (kind === "integer" || kind === "decimal") return toNumber(value);
  if (kind === "date" || kind === "timestamp") {
    const match = DATE_PREFIX.exec(String(value ?? ""));
    return match ? match[1] : null;
  }
  return null;
}

async function fetchProfile(sql: string, column: string, kind: ColumnKind): Promise<ColumnProfileData> {
  const [values, bounds] = await Promise.all([
    executeQuery(buildDistinctValuesSql(sql, column)),
    executeQuery(buildBoundsSql(sql, column)),
  ]);
  const raw = values.rows.map((row) => String(row.v));
  const truncated = raw.length > OPTIONS_LIMIT;
  const options = sortOptionValues(raw.slice(0, OPTIONS_LIMIT), kind);
  const boundsRow = bounds.rows[0] ?? {};
  const counted = toNumber(boundsRow.d);
  return {
    options,
    truncated,
    distinctCount: truncated ? counted : options.length,
    min: toBound(boundsRow.lo, kind),
    max: toBound(boundsRow.hi, kind),
    source: "query",
    sampleSize: null,
  };
}

/** Loads (or reuses) the profile of `column` over `sql`. Rejects when a query fails; failures are not cached. */
export function loadColumnProfile(sql: string, column: string, kind: ColumnKind, version = 0): Promise<ColumnProfileData> {
  const key = cacheKey(sql, column, kind, version);
  const cached = cache.get(key);
  if (cached) {
    remember(key, cached);
    return Promise.resolve(cached);
  }
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = fetchProfile(sql, column, kind)
    .then((data) => {
      remember(key, data);
      return data;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

/** Profile computed from the rows already in memory (at most the 250 preview rows of the upstream step). */
export function profileFromRows(rows: readonly Record<string, unknown>[], column: string, kind: ColumnKind): ColumnProfileData {
  const seen = new Set<string>();
  let min: number | string | null = null;
  let max: number | string | null = null;
  for (const row of rows) {
    const value = row[column];
    if (value === null || value === undefined) continue;
    seen.add(String(value));
    const bound = toBound(value, kind);
    if (bound === null) continue;
    if (min === null || bound < min) min = bound;
    if (max === null || bound > max) max = bound;
  }
  const all = sortOptionValues([...seen].sort(), kind);
  return {
    options: all.slice(0, OPTIONS_LIMIT),
    truncated: all.length > OPTIONS_LIMIT,
    distinctCount: all.length,
    min,
    max,
    source: "sample",
    sampleSize: rows.length,
  };
}

interface Params {
  /** The upstream step's `result.sql`, only when that step is successful; null otherwise. */
  upstreamSql: string | null;
  /** `upstreamResultVersion` of the upstream result, so a re-run with the same SQL is not served stale data. */
  upstreamVersion?: number;
  /** The upstream preview rows, used as fallback. */
  upstreamRows: readonly Record<string, unknown>[] | undefined;
  column: string;
  /** Kind of the column; undefined (column missing) or "unsupported" disables the profile. */
  kind: ColumnKind | undefined;
}

const EMPTY_ROWS: readonly Record<string, unknown>[] = [];

/**
 * Options and bounds of `column`. Latest wins: a response for an older SQL / column / kind is dropped.
 * `loading` is true only while the queries of the current key are in flight and nothing is cached.
 */
export function useColumnProfile({ upstreamSql, upstreamVersion = 0, upstreamRows, column, kind }: Params): ColumnProfile {
  const rows = upstreamRows ?? EMPTY_ROWS;
  const usable = Boolean(column) && kind !== undefined && kind !== "unsupported";
  const key = usable && upstreamSql ? cacheKey(upstreamSql, column, kind, upstreamVersion) : null;

  const [loaded, setLoaded] = useState<{ key: string; data: ColumnProfileData | "failed" } | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!key || !upstreamSql || !kind) return;
    const requestId = ++requestRef.current;
    let cancelled = false;
    loadColumnProfile(upstreamSql, column, kind, upstreamVersion)
      .then((data) => {
        if (!cancelled && requestId === requestRef.current) setLoaded({ key, data });
      })
      .catch(() => {
        if (!cancelled && requestId === requestRef.current) setLoaded({ key, data: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [key, upstreamSql, upstreamVersion, column, kind]);

  const sample = useMemo(
    () => (usable && kind ? profileFromRows(rows, column, kind) : profileFromRows(EMPTY_ROWS, column, "text")),
    [usable, rows, column, kind]
  );

  if (!key) return { ...sample, loading: false };
  const fromCache = cache.get(key);
  if (fromCache) return { ...fromCache, loading: false };
  if (loaded && loaded.key === key) {
    return loaded.data === "failed" ? { ...sample, loading: false } : { ...loaded.data, loading: false };
  }
  return { ...sample, loading: true };
}
