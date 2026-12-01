import { describe, expect, it } from "vitest";
import { executeFrom } from "./from";
import type { DAGNode, ExecutionContext } from "../types";
import type { FromConfig } from "@/types/nodes";

describe("executeFrom", () => {
  it("writes IS NULL / IS NOT NULL filters without a value (filters sent by Ibero, SDI-140)", async () => {
    const config: FromConfig = {
      tableName: "personas",
      filters: [
        { column: "EDAD", operator: "IS NOT NULL", value: undefined },
        { column: "HLI", operator: "IS NULL", value: null },
        { column: "ENT", operator: "=", value: "01" },
      ],
    } as FromConfig;
    const sql = await executeFrom({ id: "n1", config } as unknown as DAGNode, {} as ExecutionContext);
    expect(sql).toContain(`WHERE "EDAD" IS NOT NULL AND "HLI" IS NULL AND "ENT" = '01'`);
  });
});
