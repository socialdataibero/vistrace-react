import { describe, expect, it } from "vitest";
import { getJoinSuggestions } from "@/lib/columnSemantics";
import {
  describeJoinReason,
  formatColumnDisplayName,
  getColumnRoleLabel,
  getJoinTypeMismatch,
} from "@/lib/columnLabels";
import { t } from "@/i18n";

describe("column display helpers", () => {
  it("puts the role after the column name in Spanish", () => {
    expect(formatColumnDisplayName({ name: "id", type: "BIGINT", nullable: false, role: "join_key" })).toBe("id (clave)");
    expect(formatColumnDisplayName({ name: "edad", type: "BIGINT", nullable: false })).toBe("edad");
    expect(getColumnRoleLabel(undefined)).toBeNull();
  });

  it("detects text vs number key columns but not integer vs decimal", () => {
    const col = (type: string) => ({ name: "c", type, nullable: true });
    expect(getJoinTypeMismatch(col("VARCHAR"), col("BIGINT"))).toEqual({ leftType: "texto", rightType: "números enteros" });
    expect(getJoinTypeMismatch(col("BIGINT"), col("DOUBLE"))).toBeNull();
    expect(getJoinTypeMismatch(col("VARCHAR"), col("GEOMETRY"))).toBeNull();
    expect(getJoinTypeMismatch(undefined, col("BIGINT"))).toBeNull();
  });
});

describe("describeJoinReason", () => {
  it("describes a suggestion produced by getJoinSuggestions in Spanish", () => {
    const left = [{ name: "id", type: "BIGINT", nullable: false }];
    const right = [{ name: "id", type: "BIGINT", nullable: false }];
    const [suggestion] = getJoinSuggestions(left, [{ id: 1 }, { id: 2 }], right, [{ id: 1 }, { id: 2 }]);
    expect(describeJoinReason(suggestion)).toBe("2 valores en común · 100% de coincidencia");
  });

  it("uses the singular form for one shared value", () => {
    expect(describeJoinReason({ sharedValueCount: 1, sampleCoverage: 0.5, reason: "1 shared sample values · 50% overlap" }))
      .toBe("1 valor en común · 50% de coincidencia");
  });

  it("falls back to the numbers in the English reason when the counts are missing", () => {
    expect(describeJoinReason({ sharedValueCount: 0, sampleCoverage: 0, reason: "3 shared sample values · 75% overlap" }))
      .toBe("3 valores en común · 75% de coincidencia");
  });

  it("maps the name-based reasons to the catalog", () => {
    const base = { sharedValueCount: 0, sampleCoverage: 0 };
    expect(describeJoinReason({ ...base, reason: "matching column names" })).toBe(t("nodes.join.reason.sameNames"));
    expect(describeJoinReason({ ...base, reason: "similar key columns" })).toBe(t("nodes.join.reason.similarKeys"));
    expect(describeJoinReason({ ...base, reason: "possible join keys" })).toBe(t("nodes.join.reason.possible"));
  });

  it("never shows unknown English text", () => {
    const text = describeJoinReason({ sharedValueCount: 0, sampleCoverage: 0, reason: "some new heuristic" });
    expect(text).toBe(t("nodes.join.reason.fallback"));
    expect(text).not.toContain("heuristic");
  });
});
