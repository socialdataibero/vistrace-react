import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { fetchAISettings, type AISettingsView } from "@/lib/aiSettings";
import { useAssistantSettings } from "./useAssistantSettings";

vi.mock("@/lib/aiSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/aiSettings")>()),
  fetchAISettings: vi.fn(),
}));

const mk = (model: string): AISettingsView => ({
  canEdit: true, source: "env", active: { provider: "openai", model }, privateHostsAllowed: false, saved: null,
});
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.mocked(fetchAISettings).mockReset();
});

describe("useAssistantSettings", () => {
  it("does not fetch while disabled, fetches once when enabled", async () => {
    vi.mocked(fetchAISettings).mockResolvedValue(mk("a"));
    const { result, rerender } = renderHook(({ on }) => useAssistantSettings(on), { initialProps: { on: false } });
    expect(result.current).toMatchObject({ view: null, status: "idle" });
    expect(fetchAISettings).not.toHaveBeenCalled();
    rerender({ on: true });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.view).toEqual(mk("a"));
    rerender({ on: false });
    rerender({ on: true });
    expect(fetchAISettings).toHaveBeenCalledTimes(1);
  });

  it("reports an error and keeps the view null", async () => {
    vi.mocked(fetchAISettings).mockRejectedValue(new Error("x"));
    const { result } = renderHook(() => useAssistantSettings(true));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.view).toBeNull();
  });

  it("reload keeps the last good view while loading, and keeps it after a failed reload", async () => {
    const second = deferred<AISettingsView>();
    vi.mocked(fetchAISettings).mockResolvedValueOnce(mk("a")).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useAssistantSettings(true));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe("loading"));
    expect(result.current.view).toEqual(mk("a"));
    await act(async () => second.reject(new Error("down")));
    expect(result.current.status).toBe("error");
    expect(result.current.view).toEqual(mk("a"));
  });

  it("ignores a stale answer after a newer reload", async () => {
    const first = deferred<AISettingsView>();
    const second = deferred<AISettingsView>();
    vi.mocked(fetchAISettings).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useAssistantSettings(true));
    act(() => result.current.reload());
    await act(async () => second.resolve(mk("new")));
    await act(async () => first.resolve(mk("old")));
    expect(result.current.view).toEqual(mk("new"));
  });

  it("setView replaces the view and beats an answer still in flight", async () => {
    const pending = deferred<AISettingsView>();
    vi.mocked(fetchAISettings).mockReturnValueOnce(pending.promise);
    const { result } = renderHook(() => useAssistantSettings(true));
    act(() => result.current.setView(mk("fresh")));
    expect(result.current).toMatchObject({ status: "ready", view: mk("fresh") });
    await act(async () => pending.resolve(mk("late")));
    expect(result.current.view).toEqual(mk("fresh"));
  });

  it("aborts the request on unmount", async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(fetchAISettings).mockImplementation((s) => { signal = s; return new Promise(() => {}); });
    const { unmount } = renderHook(() => useAssistantSettings(true));
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
