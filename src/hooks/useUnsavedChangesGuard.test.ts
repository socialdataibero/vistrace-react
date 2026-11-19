import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useAuthStore } from "@/stores/authStore";
import { sessionToken } from "@/test/iberoFixtures";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard";

function dispatchBeforeUnload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  useAuthStore.setState({ token: sessionToken("ana") });
});

describe("useUnsavedChangesGuard", () => {
  it("asks before leaving only while a save is pending", () => {
    const onFlush = vi.fn();
    const { rerender } = renderHook((props: { enabled: boolean; pending: boolean }) => useUnsavedChangesGuard({ ...props, onFlush }), {
      initialProps: { enabled: true, pending: false },
    });
    expect(dispatchBeforeUnload()).toBe(false);
    rerender({ enabled: true, pending: true });
    expect(dispatchBeforeUnload()).toBe(true);
    rerender({ enabled: true, pending: false });
    expect(dispatchBeforeUnload()).toBe(false);
  });

  it("never guards when disabled (guest or before hydration)", () => {
    renderHook(() => useUnsavedChangesGuard({ enabled: false, pending: true, onFlush: vi.fn() }));
    expect(dispatchBeforeUnload()).toBe(false);
  });

  it("saves right away on pagehide while pending", () => {
    const onFlush = vi.fn();
    const { rerender } = renderHook((props: { pending: boolean }) => useUnsavedChangesGuard({ enabled: true, pending: props.pending, onFlush }), {
      initialProps: { pending: false },
    });
    window.dispatchEvent(new Event("pagehide"));
    expect(onFlush).not.toHaveBeenCalled();
    rerender({ pending: true });
    window.dispatchEvent(new Event("pagehide"));
    expect(onFlush).toHaveBeenCalledTimes(1);
  });

  it("does not prompt or save after logout or session expiry (no token)", () => {
    const onFlush = vi.fn();
    renderHook(() => useUnsavedChangesGuard({ enabled: true, pending: true, onFlush }));
    useAuthStore.setState({ token: null });
    expect(dispatchBeforeUnload()).toBe(false);
    window.dispatchEvent(new Event("pagehide"));
    expect(onFlush).not.toHaveBeenCalled();
  });
});
