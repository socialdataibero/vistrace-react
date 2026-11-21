import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SANDBOX_QUARANTINE_KEY,
  SANDBOX_QUARANTINE_MS,
  isSandboxQuarantined,
  quarantineSandbox,
  resetSandboxQuarantine,
  subscribeSandboxQuarantine,
} from "./sandboxQuarantine";

const T0 = new Date("2026-11-20T10:00:00Z").getTime();
const pendingTimers = () => vi.getTimerCount();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  // jsdom queues a timer for every storage event, which would blur the timer counts: a Map stands in for it.
  const items = new Map<string, string>();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key: string) => items.get(key) ?? null);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation((key: string, value: string) => void items.set(key, String(value)));
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation((key: string) => void items.delete(key));
  vi.spyOn(Storage.prototype, "clear").mockImplementation(() => items.clear());
  resetSandboxQuarantine();
});

afterEach(() => {
  resetSandboxQuarantine();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe("sandboxQuarantine", () => {
  it("uses the documented key and duration", () => {
    expect(SANDBOX_QUARANTINE_KEY).toBe("vt-ui:chart-sandbox-quarantine");
    expect(SANDBOX_QUARANTINE_MS).toBe(11_000);
  });

  it("is not quarantined at first and leaves no timer", () => {
    expect(isSandboxQuarantined()).toBe(false);
    expect(pendingTimers()).toBe(0);
  });

  it("starts now, notifies, and ends after SANDBOX_QUARANTINE_MS with one more notification", () => {
    const listener = vi.fn();
    subscribeSandboxQuarantine(listener);
    quarantineSandbox();
    expect(isSandboxQuarantined()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(pendingTimers()).toBe(1);

    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS - 1);
    expect(isSandboxQuarantined()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(isSandboxQuarantined()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(pendingTimers()).toBe(0);
  });

  it("extending moves the end and keeps a single timer", () => {
    const listener = vi.fn();
    subscribeSandboxQuarantine(listener);
    quarantineSandbox();
    vi.advanceTimersByTime(5000);
    quarantineSandbox();
    expect(pendingTimers()).toBe(1);
    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS - 1);
    expect(isSandboxQuarantined()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isSandboxQuarantined()).toBe(false);
    // Two starts and one end.
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("the snapshot is stable between notifications", () => {
    quarantineSandbox();
    const first = isSandboxQuarantined();
    vi.setSystemTime(T0 + SANDBOX_QUARANTINE_MS + 5000);
    // Time alone does not change the snapshot: only the end notification does.
    expect(isSandboxQuarantined()).toBe(first);
    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS);
    expect(isSandboxQuarantined()).toBe(false);
  });

  it("unsubscribe stops the notifications", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSandboxQuarantine(listener);
    unsubscribe();
    quarantineSandbox();
    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS);
    expect(listener).not.toHaveBeenCalled();
  });

  it("writes the deadline to sessionStorage and removes it at the end", () => {
    quarantineSandbox();
    expect(window.sessionStorage.getItem(SANDBOX_QUARANTINE_KEY)).toBe(String(T0 + SANDBOX_QUARANTINE_MS));
    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS);
    expect(window.sessionStorage.getItem(SANDBOX_QUARANTINE_KEY)).toBeNull();
  });

  it("reads a stored deadline on first use (the stuck process survives a reload)", () => {
    window.sessionStorage.setItem(SANDBOX_QUARANTINE_KEY, String(T0 + 4000));
    const listener = vi.fn();
    subscribeSandboxQuarantine(listener);
    expect(isSandboxQuarantined()).toBe(true);
    vi.advanceTimersByTime(3999);
    expect(isSandboxQuarantined()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isSandboxQuarantined()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(SANDBOX_QUARANTINE_KEY)).toBeNull();
  });

  it.each([
    ["already past", String(T0 - 1)],
    ["exactly now", String(T0)],
    ["not a number", "mañana"],
    ["infinite", "Infinity"],
    ["empty", ""],
    ["too far away (wrong clock)", String(T0 + SANDBOX_QUARANTINE_MS + 1)],
  ])("ignores and removes a stored deadline that is %s", (_label, stored) => {
    window.sessionStorage.setItem(SANDBOX_QUARANTINE_KEY, stored);
    expect(isSandboxQuarantined()).toBe(false);
    expect(pendingTimers()).toBe(0);
    expect(window.sessionStorage.getItem(SANDBOX_QUARANTINE_KEY)).toBeNull();
  });

  it("reads the stored deadline only once", () => {
    expect(isSandboxQuarantined()).toBe(false);
    window.sessionStorage.setItem(SANDBOX_QUARANTINE_KEY, String(T0 + 4000));
    expect(isSandboxQuarantined()).toBe(false);
  });

  it("reset forgets the quarantine, its timer, its listeners and the stored deadline", () => {
    const listener = vi.fn();
    subscribeSandboxQuarantine(listener);
    quarantineSandbox();
    listener.mockClear();
    resetSandboxQuarantine();
    expect(isSandboxQuarantined()).toBe(false);
    expect(pendingTimers()).toBe(0);
    expect(window.sessionStorage.getItem(SANDBOX_QUARANTINE_KEY)).toBeNull();
    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS);
    expect(listener).not.toHaveBeenCalled();
  });

  it("works when the storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const listener = vi.fn();
    subscribeSandboxQuarantine(listener);
    expect(isSandboxQuarantined()).toBe(false);
    quarantineSandbox();
    expect(isSandboxQuarantined()).toBe(true);
    vi.advanceTimersByTime(SANDBOX_QUARANTINE_MS);
    expect(isSandboxQuarantined()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
