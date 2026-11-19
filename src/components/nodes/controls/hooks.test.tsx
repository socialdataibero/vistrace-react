import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { QueryResult } from "@/types/nodes";
import { getStepTypeGlossary } from "@/lib/helpContent";
import { t } from "@/i18n";
import { OPEN_MAX, type FilterControl } from "@/lib/filterControls";
import { useDraft } from "./useDraft";
import {
  PROFILE_CACHE_SIZE,
  getCachedColumnProfile,
  loadColumnProfile,
  profileFromRows,
  resetColumnProfileCache,
  upstreamResultVersion,
  useColumnProfile,
} from "./useColumnProfile";
import { useFilterExecution } from "./useFilterExecution";
import { describeActiveFilters } from "./describeText";

const db = vi.hoisted(() => ({ executeQuery: vi.fn() }));
vi.mock("@/db/duckdb", () => ({ executeQuery: db.executeQuery, executeQueryLimited: vi.fn(), importTableData: vi.fn() }));

function answer(rows: Record<string, unknown>[]): QueryResult {
  return { columns: [], rows, totalRows: rows.length, sql: "" };
}

beforeEach(() => {
  resetColumnProfileCache();
  db.executeQuery.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDraft", () => {
  it("commits a pending change once: on the pause, on flush, or on unmount", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const onPending = vi.fn();
    const { result, unmount } = renderHook(() => useDraft({ committed: "", committedKey: "", onCommit, onPendingChange: onPending }));
    act(() => result.current.change("a", { delay: 300 }));
    act(() => result.current.change("ab", { delay: 300 }));
    expect(onPending).toHaveBeenLastCalledWith(true);
    act(() => vi.advanceTimersByTime(300));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenLastCalledWith("ab");
    act(() => result.current.flush());
    expect(onCommit).toHaveBeenCalledTimes(1);
    act(() => result.current.change("abc", { delay: 300 }));
    unmount();
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit).toHaveBeenLastCalledWith("abc");
    expect(onPending).toHaveBeenLastCalledWith(false);
  });

  it("follows the stored value only while nothing is pending, and keeps a draft that cannot be stored", () => {
    let committed = "1";
    const keepDraft = (draft: string) => draft === "bad";
    const { result, rerender } = renderHook(() =>
      useDraft({ committed, committedKey: committed, onCommit: () => undefined, keepDraft })
    );
    act(() => result.current.change("2", { delay: null }));
    committed = "9";
    rerender();
    expect(result.current.draft).toBe("2");
    act(() => result.current.flush());
    committed = "10";
    rerender();
    expect(result.current.draft).toBe("10");
    act(() => result.current.change("bad", { immediate: true }));
    committed = "";
    rerender();
    expect(result.current.draft).toBe("bad");
  });

  it("keeps what was typed when the stored value is only its canonical form", () => {
    vi.useFakeTimers();
    let committed = "";
    const onCommit = vi.fn((value: string) => {
      committed = value.trim();
    });
    const { result, rerender } = renderHook(() =>
      useDraft({ committed, committedKey: committed, onCommit, sameValue: (draft, stored) => draft.trim() === stored })
    );
    act(() => result.current.change("San ", { delay: 400 }));
    act(() => vi.advanceTimersByTime(400));
    rerender();
    expect(committed).toBe("San");
    expect(result.current.draft).toBe("San ");
    // An outside change (undo, «Quitar filtros») still replaces the box.
    committed = "Oaxaca";
    rerender();
    expect(result.current.draft).toBe("Oaxaca");
  });
});

describe("useColumnProfile", () => {
  it("runs the options and bounds queries once per key and caches them (LRU)", async () => {
    db.executeQuery.mockImplementation((sql: string) =>
      Promise.resolve(sql.includes("AS v") ? answer([{ v: "10", n: 1 }, { v: "9", n: 2 }]) : answer([{ lo: 9, hi: 10, d: 2 }]))
    );
    const data = await loadColumnProfile("SELECT 1", "n", "integer");
    expect(data).toEqual({ options: ["9", "10"], truncated: false, distinctCount: 2, min: 9, max: 10, source: "query", sampleSize: null });
    await loadColumnProfile("SELECT 1", "n", "integer");
    expect(db.executeQuery).toHaveBeenCalledTimes(2);
    for (let i = 0; i < PROFILE_CACHE_SIZE; i += 1) await loadColumnProfile(`SELECT ${i + 2}`, "n", "integer");
    expect(getCachedColumnProfile("SELECT 1", "n", "integer")).toBeUndefined();
    expect(getCachedColumnProfile(`SELECT ${PROFILE_CACHE_SIZE + 1}`, "n", "integer")).toBeDefined();
  });

  it("drops a stale response (latest wins) and falls back to the rows when a query fails", async () => {
    const pending: Array<(value: QueryResult) => void> = [];
    db.executeQuery.mockImplementation(() => new Promise<QueryResult>((resolve) => pending.push(resolve)));
    const rows = [{ c: "x" }, { c: "y" }];
    const { result, rerender } = renderHook((props: { column: string }) =>
      useColumnProfile({ upstreamSql: "SELECT 1", upstreamRows: rows, column: props.column, kind: "text" }), { initialProps: { column: "c" } });
    expect(result.current.loading).toBe(true);
    rerender({ column: "d" });
    db.executeQuery.mockRejectedValue(new Error("down"));
    await act(async () => {
      pending[0](answer([{ v: "old", n: 1 }]));
      pending[1](answer([{ lo: "old", hi: "old", d: 1 }]));
      await Promise.resolve();
    });
    expect(result.current.options).not.toContain("old");
    await act(async () => {
      pending[2](answer([{ v: "new", n: 1 }]));
      pending[3](answer([{ lo: "new", hi: "new", d: 1 }]));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.options).toEqual(["new"]);
  });

  it("does not serve a cached profile of an older upstream result with the same SQL", async () => {
    let values = [{ v: "norte", n: 1 }];
    db.executeQuery.mockImplementation((sql: string) =>
      Promise.resolve(sql.includes("AS v") ? answer(values) : answer([{ lo: null, hi: null, d: values.length }]))
    );
    const sql = 'SELECT * FROM "_node_js_js"';
    const first = { columns: [], rows: [], totalRows: 1, sql };
    const second = { columns: [], rows: [], totalRows: 1, sql };
    const { result, rerender } = renderHook(
      (props: { upstream: QueryResult }) =>
        useColumnProfile({ upstreamSql: sql, upstreamVersion: upstreamResultVersion(props.upstream), upstreamRows: [], column: "region", kind: "text" }),
      { initialProps: { upstream: first } }
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.options).toEqual(["norte"]);
    values = [{ v: "sur", n: 1 }];
    rerender({ upstream: first });
    expect(result.current.options).toEqual(["norte"]);
    rerender({ upstream: second });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.options).toEqual(["sur"]);
    expect(upstreamResultVersion(first)).toBe(upstreamResultVersion(first));
    expect(upstreamResultVersion(first)).not.toBe(upstreamResultVersion(second));
  });

  it("builds a sample profile from the preview rows", () => {
    expect(profileFromRows([{ n: 3 }, { n: 1 }, { n: null }, { n: 3 }], "n", "integer")).toEqual({
      options: ["1", "3"],
      truncated: false,
      distinctCount: 2,
      min: 1,
      max: 3,
      source: "sample",
      sampleSize: 4,
    });
  });
});

describe("useFilterExecution", () => {
  it("writes with autoExecute false and skips identical lists", () => {
    const updateNodeConfig = vi.fn();
    const executeDirty = vi.fn(() => Promise.resolve());
    const controls = [{ id: "a", type: "text" as const, column: "c" }];
    const { result } = renderHook(() =>
      useFilterExecution({ nodeId: "n", controls, status: "idle", hasResult: false, upstreamReady: true, upstreamKey: "s", updateNodeConfig, executeDirty })
    );
    act(() => result.current.commitControls([{ id: "a", type: "text", column: "c" }]));
    expect(updateNodeConfig).not.toHaveBeenCalled();
    act(() => result.current.commitControls([{ id: "a", type: "text", column: "c", value: "x" }]));
    expect(updateNodeConfig).toHaveBeenCalledWith("n", { controls: [{ id: "a", type: "text", column: "c", value: "x" }] }, { autoExecute: false });
    expect(executeDirty).toHaveBeenCalledTimes(1);
  });

  it("empties the step again when the filters were cleared while a run was in flight", async () => {
    // Like the store: the props follow what was written.
    let controls: FilterControl[] = [{ id: "a", type: "dropdown", column: "c", value: "A" }];
    const updateNodeConfig = vi.fn((_id: string, patch: { controls?: FilterControl[] }) => {
      controls = patch.controls ?? controls;
    });
    let finish: () => void = () => undefined;
    const executeDirty = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { result } = renderHook(() =>
      useFilterExecution({ nodeId: "n", controls, status: "success", hasResult: true, upstreamReady: true, upstreamKey: "s", updateNodeConfig, executeDirty })
    );
    act(() => result.current.commitControls([{ id: "a", type: "dropdown", column: "c", value: "B" }]));
    expect(executeDirty).toHaveBeenCalledTimes(1);
    const cleared = [{ id: "a", type: "dropdown" as const, column: "c" }];
    act(() => result.current.commitControls(cleared));
    expect(updateNodeConfig).toHaveBeenCalledTimes(2);
    // The B run lands on the cleared step (the store writes its rows); the hook must reset the step after it.
    await act(async () => {
      finish();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(executeDirty).toHaveBeenCalledTimes(1);
    expect(updateNodeConfig).toHaveBeenCalledTimes(3);
    expect(updateNodeConfig).toHaveBeenLastCalledWith("n", { controls: cleared }, { autoExecute: false });
    expect(result.current.running).toBe(false);
  });

  it("does not write again when the last run used the newest config", async () => {
    const updateNodeConfig = vi.fn();
    let finish: () => void = () => undefined;
    const executeDirty = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const controls = [{ id: "a", type: "dropdown" as const, column: "c" }];
    const { result } = renderHook(() =>
      useFilterExecution({ nodeId: "n", controls, status: "idle", hasResult: false, upstreamReady: true, upstreamKey: "s", updateNodeConfig, executeDirty })
    );
    act(() => result.current.commitControls([{ id: "a", type: "dropdown", column: "c", value: "B" }]));
    await act(async () => {
      finish();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(updateNodeConfig).toHaveBeenCalledTimes(1);
  });
});

describe("read-only texts and help", () => {
  it("describes the active filters in Spanish", () => {
    const texts = describeActiveFilters(
      [
        { id: "1", type: "dropdown", column: "lengua", label: "Lengua", value: "Náhuatl" },
        { id: "2", type: "slider", column: "anio", label: "Año", value: [1990, 2025] },
        { id: "3", type: "slider", column: "pct", label: "Hablantes (%)", value: [1, OPEN_MAX] },
        { id: "4", type: "text", column: "nombre", label: "Nombre", value: "san" },
        { id: "5", type: "dropdown", column: "activo", value: "true" },
        { id: "6", type: "date", column: "fecha", value: ["2020-01-01", "9999-12-31"] },
        { id: "7", type: "dropdown", column: "otra" },
      ],
      [{ name: "activo", type: "BOOLEAN", nullable: true }]
    );
    expect(texts).toEqual([
      "Lengua: Náhuatl",
      "Año: de 1990 a 2025",
      "Hablantes (%): 1 o más",
      "Nombre contiene «san»",
      "activo: Sí",
      "fecha: desde 2020-01-01",
    ]);
    expect(describeActiveFilters([{ id: "1", type: "slider", column: "n", value: 1234567.5 }], [])).toEqual(["n: 1,234,567.5 o menos"]);
  });

  it("explains the step in the help center, with the «at least one value» caveat", () => {
    const entry = getStepTypeGlossary().find((item) => item.type === "controls");
    expect(entry?.description).toBe(t("help.stepTypes.descriptions.controls"));
    expect(entry?.description).toMatch(/al menos uno/);
  });
});
