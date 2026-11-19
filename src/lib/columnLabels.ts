/**
 * Spanish display helpers for column semantics. UI layer only: `@/lib/columnSemantics` is imported by
 * the stores, so it must stay free of the text catalog (see src/test/restrictedImportGraph.test.ts).
 */
import { t, tp } from "@/i18n";
import { formatPercent } from "@/i18n/format";
import { describeType, typeFamily, type TypeFamily } from "@/lib/errorMessages";
import type { JoinSuggestion } from "@/lib/columnSemantics";
import type { ColumnInfo } from "@/types/nodes";

export function getColumnRoleLabel(role: ColumnInfo["role"]): string | null {
  if (!role) return null;
  return t(`nodes.roles.${role}`);
}

/** "id (clave)", "ubicación (geo)"; the role goes after the name so the name is read first. */
export function formatColumnDisplayName(column: ColumnInfo): string {
  const roleLabel = getColumnRoleLabel(column.role);
  return roleLabel ? `${column.name} (${roleLabel.toLocaleLowerCase("es-MX")})` : column.name;
}

type JoinKind = "number" | "text" | "date" | "boolean";

function joinKindOf(family: TypeFamily): JoinKind | null {
  switch (family) {
    case "integer":
    case "number":
      return "number";
    case "text":
    case "date":
    case "boolean":
      return family;
    default:
      return null;
  }
}

export interface JoinTypeMismatch {
  leftType: string;
  rightType: string;
}

/**
 * Returns a plain-Spanish description of both column types when they hold different kinds of data
 * (text vs. number, …). Integers and decimals count as the same kind. Unknown types never warn.
 */
export function getJoinTypeMismatch(left?: ColumnInfo, right?: ColumnInfo): JoinTypeMismatch | null {
  if (!left || !right) return null;
  const leftKind = joinKindOf(typeFamily(left.type));
  const rightKind = joinKindOf(typeFamily(right.type));
  if (!leftKind || !rightKind || leftKind === rightKind) return null;
  return { leftType: describeType(left.type), rightType: describeType(right.type) };
}

/**
 * Spanish description of a join suggestion. The numbers come from the suggestion itself; the
 * name-based cases are recognized from the English `reason` produced by columnSemantics.
 */
export function describeJoinReason(
  suggestion: Pick<JoinSuggestion, "sharedValueCount" | "sampleCoverage" | "reason">,
): string {
  const reason = (suggestion.reason ?? "").trim().toLowerCase();
  if (suggestion.sharedValueCount > 0 || /shared sample values/.test(reason)) {
    let count = suggestion.sharedValueCount;
    let coverage = suggestion.sampleCoverage;
    const parsed = /^(\d+) shared sample values · (\d+)% overlap$/.exec(reason);
    if (!(count > 0) && parsed) {
      count = Number(parsed[1]);
      coverage = Number(parsed[2]) / 100;
    }
    if (count > 0) {
      return tp("nodes.join.reason.shared", count, { percent: formatPercent(coverage) });
    }
  }
  if (reason === "matching column names") return t("nodes.join.reason.sameNames");
  if (reason === "similar key columns") return t("nodes.join.reason.similarKeys");
  if (reason === "possible join keys") return t("nodes.join.reason.possible");
  return t("nodes.join.reason.fallback");
}
