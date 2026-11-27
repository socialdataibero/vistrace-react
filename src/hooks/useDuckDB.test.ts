import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { apiFetch } from "@/lib/session";
import { dataStoreApi } from "@/stores/dataStore";
import { useDuckDB } from "./useDuckDB";

vi.mock("@/lib/session", () => ({ apiFetch: vi.fn() }));

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  dataStoreApi.setState({ initialized: false, tables: [], loading: false, error: null });
});

describe("initial table catalog", () => {
  it.each(["http", "network"])("propagates a %s failure and accepts an empty catalog on retry", async (failure) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stale = [{ name: "stale", columns: [], rowCount: 1 }];
    dataStoreApi.setState({ tables: stale });
    vi.mocked(apiFetch).mockImplementation(async () => {
      if (failure === "network") throw new Error("Network unavailable");
      return new Response("{}", { status: 503 });
    });
    const { result, unmount } = renderHook(() => useDuckDB());
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current).toMatchObject({ ready: false, loading: false });
    expect(dataStoreApi.getState()).toMatchObject({ initialized: false, tables: stale });
    await expect(dataStoreApi.getState().initialize()).rejects.toThrow();
    unmount();
    vi.mocked(apiFetch).mockImplementation(async () => new Response("[]"));
    const retry = renderHook(() => useDuckDB());
    await waitFor(() => expect(retry.result.current.ready).toBe(true));
    expect(retry.result.current).toMatchObject({ error: null, loading: false });
    expect(dataStoreApi.getState()).toMatchObject({ initialized: true, tables: [] });
  });

  it("does not mark a pending empty catalog as ready", async () => {
    let resolve!: (response: Response) => void;
    vi.mocked(apiFetch).mockReturnValueOnce(new Promise((res) => { resolve = res; })).mockResolvedValue(new Response("[]"));
    const { result } = renderHook(() => useDuckDB());
    expect(result.current).toMatchObject({ ready: false, loading: true, error: null });
    resolve(new Response("[]"));
    await waitFor(() => expect(result.current.ready).toBe(true));
  });
});
