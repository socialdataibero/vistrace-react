import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { AUTOSAVE_DEBOUNCE_MS, AUTOSAVE_GRACE_MS, useSaveStatus } from "./useSaveStatus";

type Props = { enabled: boolean; trigger: unknown; onReconnect?: () => void };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function goOffline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event("offline"));
  });
}

function goOnline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
}

describe("useSaveStatus", () => {
  it("ignores the first run after hydration and goes pending on the next change", () => {
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: false, trigger: 0 },
    });
    expect(result.current.status).toBe("idle");
    rerender({ enabled: true, trigger: 1 });
    expect(result.current.status).toBe("idle");
    rerender({ enabled: true, trigger: 2 });
    expect(result.current).toMatchObject({ status: "pending", unsaved: true });
    act(() => vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + AUTOSAVE_GRACE_MS - 1));
    expect(result.current.status).toBe("pending");
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toMatchObject({ status: "idle", unsaved: false });
  });

  it("restarts the window on every change", () => {
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: true, trigger: 0 },
    });
    rerender({ enabled: true, trigger: 1 });
    act(() => vi.advanceTimersByTime(2000));
    rerender({ enabled: true, trigger: 2 });
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.status).toBe("pending");
  });

  it("never reports pending when disabled (guest view)", () => {
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: false, trigger: 0 },
    });
    rerender({ enabled: false, trigger: 1 });
    rerender({ enabled: false, trigger: 2 });
    expect(result.current).toMatchObject({ status: "idle", unsaved: false });
  });

  it("reports offline, keeps changes made offline unsaved and saves once when the connection returns", () => {
    const onReconnect = vi.fn();
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: true, trigger: 0, onReconnect },
    });
    goOffline();
    expect(result.current).toMatchObject({ status: "offline", unsaved: false });
    rerender({ enabled: true, trigger: 1, onReconnect });
    act(() => vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + AUTOSAVE_GRACE_MS + 10));
    // The timer is over, but nothing could reach the server: leaving is still guarded.
    expect(result.current).toMatchObject({ status: "offline", unsaved: true });
    goOnline();
    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ unsaved: true, reconnected: true });
    // A repeated "online" event is not a new transition.
    goOnline();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("guards a change whose save window was still open when the connection dropped", () => {
    const onReconnect = vi.fn();
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: true, trigger: 0, onReconnect },
    });
    rerender({ enabled: true, trigger: 1, onReconnect });
    act(() => vi.advanceTimersByTime(1000));
    goOffline();
    act(() => vi.advanceTimersByTime(2000));
    // The autosave fired while offline and failed: the change is still not saved.
    expect(result.current).toMatchObject({ status: "offline", unsaved: true });
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current.unsaved).toBe(true);
  });

  it("keeps leaving guarded for one full save window after the save made on reconnecting", () => {
    const onReconnect = vi.fn();
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: true, trigger: 0, onReconnect },
    });
    goOffline();
    rerender({ enabled: true, trigger: 1, onReconnect });
    act(() => vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + AUTOSAVE_GRACE_MS + 10));
    goOnline();
    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ status: "pending", unsaved: true, reconnected: true });
    act(() => vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS + AUTOSAVE_GRACE_MS - 1));
    expect(result.current.unsaved).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toMatchObject({ status: "idle", unsaved: false, reconnected: true });
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("re-guards a change if the connection drops again during the save window after reconnecting", () => {
    const { result, rerender } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: true, trigger: 0, onReconnect: vi.fn() },
    });
    goOffline();
    rerender({ enabled: true, trigger: 1, onReconnect: vi.fn() });
    goOnline();
    act(() => vi.advanceTimersByTime(500));
    goOffline();
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toMatchObject({ status: "offline", unsaved: true });
  });

  it("does not guard after reconnecting when nothing was pending", () => {
    const onReconnect = vi.fn();
    const { result } = renderHook((props: Props) => useSaveStatus(props), {
      initialProps: { enabled: true, trigger: 0, onReconnect },
    });
    goOffline();
    expect(result.current).toMatchObject({ status: "offline", unsaved: false });
    goOnline();
    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ status: "idle", unsaved: false, reconnected: true });
  });
});
