import { describe, expect, it } from "vitest";
import {
  ChartSetupError,
  coerceTemporalColumns,
  getChartSetupMessage,
  mergeAxisDisplayOptions,
  parseIsoDateValue,
  pickLabelColor,
  buildDateTickFormat,
  type ChartSetupErrorCode,
  formatAxisTickValue,
  toFiniteNumber,
  buildGridCartogramData,
} from "./chartUtils";
import { charts } from "@/i18n/es/charts";
import { t } from "@/i18n";
import { getChartCatalogEntry } from "@/lib/chartCatalog";
import type { ColumnInfo } from "@/types/nodes";

const dateColumns = [{ name: "fecha", type: "VARCHAR" }, { name: "v", type: "DOUBLE" }] as ColumnInfo[];

describe("parseIsoDateValue", () => {
  it("parses unambiguous ISO dates and timestamps as UTC", () => {
    expect(parseIsoDateValue("2020-01-01")?.toISOString()).toBe("2020-01-01T00:00:00.000Z");
    expect(parseIsoDateValue("2020-01-01T00:00:00.000Z")?.toISOString()).toBe("2020-01-01T00:00:00.000Z");
    expect(parseIsoDateValue("2020-01-01 10:30:00")?.toISOString()).toBe("2020-01-01T10:30:00.000Z");
    expect(parseIsoDateValue("2020-01-01T10:00:00+02:00")?.toISOString()).toBe("2020-01-01T08:00:00.000Z");
  });

  it("rejects everything else", () => {
    for (const value of ["abc", "2020", "2020-Q1", "01/02/2020", "2020-02-31", "2020-13-01", 2020, null, undefined, new Date()]) {
      expect(parseIsoDateValue(value)).toBeNull();
    }
  });
});

describe("date validation and ticks", () => {
  it("rejects impossible dates even with a time-zone offset", () => {
    expect(parseIsoDateValue("2020-02-31T10:00:00+02:00")).toBeNull();
    expect(parseIsoDateValue("2020-02-29T10:00:00+02:00")).not.toBeNull();
  });

  it("always shows the date for date-only data spanning under 2 days", () => {
    const format = buildDateTickFormat([new Date("2020-01-01T00:00:00Z"), new Date("2020-01-02T00:00:00Z")])!;
    expect(format(new Date("2020-01-02T00:00:00Z"))).toMatch(/2/);
    expect(format(new Date("2020-01-02T00:00:00Z"))).not.toMatch(/a\.\s?m\.|p\.\s?m\./i);
    const single = buildDateTickFormat([new Date("2020-01-01T00:00:00Z")])!;
    expect(single(new Date("2020-01-01T00:00:00Z"))).toMatch(/1/);
  });
});

describe("coerceTemporalColumns", () => {
  it("converts a column made only of ISO strings (nulls allowed) and copies only changed rows", () => {
    const rows = [{ fecha: "2020-01-01", v: 1 }, { fecha: null, v: 2 }];
    const out = coerceTemporalColumns(rows, dateColumns, ["fecha"]);
    expect(out).not.toBe(rows);
    expect(out[0].fecha).toBeInstanceOf(Date);
    expect(out[1]).toBe(rows[1]);
    expect(rows[0].fecha).toBe("2020-01-01");
  });

  it("returns the same array when nothing needs converting", () => {
    const rows = [{ fecha: "enero", v: 1 }, { fecha: "2020-01-01", v: 2 }];
    expect(coerceTemporalColumns(rows, dateColumns, ["fecha"])).toBe(rows);
    expect(coerceTemporalColumns(rows, dateColumns, [undefined])).toBe(rows);
    expect(coerceTemporalColumns(rows, dateColumns, ["v"])).toBe(rows);
    const already = [{ fecha: new Date(0), v: 1 }];
    expect(coerceTemporalColumns(already, dateColumns, ["fecha"])).toBe(already);
    const empty = [{ fecha: null, v: 1 }];
    expect(coerceTemporalColumns(empty, dateColumns, ["fecha"])).toBe(empty);
  });

  it("leaves numeric-typed columns alone", () => {
    const rows = [{ v: "2020-01-01" }];
    expect(coerceTemporalColumns(rows, [{ name: "v", type: "DOUBLE" }] as ColumnInfo[], ["v"])).toBe(rows);
  });
});

describe("mergeAxisDisplayOptions", () => {
  it("does not apply the compact number format to Date values", () => {
    const values = [new Date("2020-01-01T00:00:00Z"), new Date("2021-06-01T00:00:00Z")];
    const merged = mergeAxisDisplayOptions(undefined, "fecha", "fecha", values) as { label: string; tickFormat?: (d: Date) => string };
    expect(merged.label).toBe("fecha");
    expect(merged.tickFormat?.(values[0])).toBe("ene 2020");
  });

  it("keeps the number format for large numbers", () => {
    const merged = mergeAxisDisplayOptions(undefined, "v", "v", [5000, 12000]) as { tickFormat?: (n: number) => unknown };
    expect(merged.tickFormat?.(5000)).toBe("5K");
  });
});

describe("setup messages and errors", () => {
  it("explains what is missing in Spanish", () => {
    const entry = getChartCatalogEntry("line-chart", "line");
    expect(getChartSetupMessage({ chartType: "line" } as never, entry)).toContain(t("charts.fields.time"));
    expect(getChartSetupMessage({} as never, null)).toBe(t("charts.setup.noType"));
  });

  it("carries a typed code and a Spanish message", () => {
    const error = new ChartSetupError("no-valid-geometries");
    expect(error.code).toBe("no-valid-geometries");
    expect(error.message).toBe(t("charts.errors.noValidGeometries"));
  });

  it("no longer requires the code to call Plot.plot: custom-needs-plot is retired", () => {
    expect(Object.keys(charts.errors)).not.toContain("customNeedsPlot");
    // @ts-expect-error the code was removed from ChartSetupErrorCode
    const retired: ChartSetupErrorCode = "custom-needs-plot";
    expect(retired).toBe("custom-needs-plot");
    expect(new ChartSetupError("custom-bad-return").message).toBe(t("charts.errors.customBadReturn"));
  });

  it("picks a legible label color", () => {
    expect(pickLabelColor("#ffffff")).toBe("#0f172a");
    expect(pickLabelColor("#0f172a")).toBe("#ffffff");
  });
});

describe("formatAxisTickValue on years", () => {
  const years = [2018, 2019, 2020, 2021, 2022];

  it("writes the years of a year column whole, not as 2K", () => {
    expect(formatAxisTickValue(2019, "anio", years)).toBe("2019");
    expect(formatAxisTickValue(2020, "year", years)).toBe("2020");
    expect(formatAxisTickValue(2020, "año", years)).toBe("2020");
  });

  it("keeps the compact form for other columns and for numbers that are not years", () => {
    expect(formatAxisTickValue(2000, "ventas", years)).toBe("2K");
    expect(formatAxisTickValue(2000, "anio", [2018, 2019, 45000])).toBe("2K");
    expect(formatAxisTickValue(2000, "anio", [2018.5, 2019])).toBe("2K");
  });
});

describe("a missing value is not a zero", () => {
  it("reads null, undefined and empty text as no number", () => {
    expect(toFiniteNumber(null)).toBeNull();
    expect(toFiniteNumber(undefined)).toBeNull();
    expect(toFiniteNumber("")).toBeNull();
    expect(toFiniteNumber("  ")).toBeNull();
    expect(toFiniteNumber(0)).toBe(0);
    expect(toFiniteNumber("7")).toBe(7);
  });

  it("gives no cartogram cells for columns that are all null", () => {
    const rows = [{ gx: null, gy: null, v: null }, { gx: null, gy: null, v: null }];
    expect(buildGridCartogramData(rows, "gx", "gy", "v")).toEqual([]);
  });
});
