"use client";

import { useMemo } from "react";
import { useDagStore } from "@/stores/dagStore";
import type { ErrorContext } from "@/lib/errorMessages";
import type { JoinConfig, SQLConfig } from "@/types/nodes";

/**
 * Context for humanizeError: for join steps, the chosen key columns and their data types so the message
 * can say which column holds text and which holds numbers; for SQL steps, the query text so a misspelled first
 * word can be named instead of reported as a write attempt. Read-only: it never writes to the stores.
 * Selectors return primitives so the component only re-renders when one of them changes.
 */
export function useJoinErrorContext(nodeId: string, nodeType: string): ErrorContext {
  const isJoin = nodeType === "join";
  const leftColumn = useDagStore((s) => (isJoin ? (s.nodes[nodeId]?.config as JoinConfig | undefined)?.leftColumn : undefined));
  const rightColumn = useDagStore((s) => (isJoin ? (s.nodes[nodeId]?.config as JoinConfig | undefined)?.rightColumn : undefined));
  const leftType = useDagStore((s) => {
    if (!isJoin || !leftColumn) return undefined;
    const upstreamId = s.getUpstreamNodeIds(nodeId)[0];
    return upstreamId ? s.nodes[upstreamId]?.result?.columns.find((c) => c.name === leftColumn)?.type : undefined;
  });
  const rightType = useDagStore((s) => {
    if (!isJoin || !rightColumn) return undefined;
    const upstreamId = s.getUpstreamNodeIds(nodeId)[1];
    return upstreamId ? s.nodes[upstreamId]?.result?.columns.find((c) => c.name === rightColumn)?.type : undefined;
  });

  const isSql = nodeType === "sql";
  const sql = useDagStore((s) => (isSql ? (s.nodes[nodeId]?.config as SQLConfig | undefined)?.query : undefined));

  return useMemo<ErrorContext>(
    () => (isJoin ? { nodeType, join: { leftColumn, rightColumn, leftType, rightType } } : isSql ? { nodeType, sql } : { nodeType }),
    [isJoin, isSql, nodeType, sql, leftColumn, rightColumn, leftType, rightType],
  );
}
