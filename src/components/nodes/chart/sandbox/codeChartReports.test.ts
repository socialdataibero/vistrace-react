import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetCodeChartReport,
  getCodeChartReport,
  onCodeChartRerunRequest,
  reportCodeChartState,
  requestCodeChartRerun,
  waitForCodeChartVerdict,
  type CodeChartReport,
  type CodeChartVerdict,
} from "./codeChartReports";

const CODE = "Plot.plot({ marks: [] })";

/** Tracks whether a promise has settled, and with what. */
function track<T>(promise: Promise<T>) {
  const box: { done: boolean; value?: T } = { done: false };
  void promise.then((value) => {
    box.done = true;
    box.value = value;
  });
  return box;
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const advance = async (ms: number) => {
  vi.advanceTimersByTime(ms);
  await flush();
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  forgetCodeChartReport("n1");
  forgetCodeChartReport("n2");
  vi.useRealTimers();
});

describe("codeChartReports registry", () => {
  it("stores the latest report with its code, and forget removes it", () => {
    reportCodeChartState("n1", { phase: "loading", hasDrawing: false }, CODE);
    reportCodeChartState("n1", { phase: "drawn", warnings: ["w"] }, CODE);
    expect(getCodeChartReport("n1")).toEqual({ phase: "drawn", warnings: ["w"], code: CODE });
    forgetCodeChartReport("n1");
    expect(getCodeChartReport("n1")).toBeUndefined();
  });

  it("a terminal report already present for the same code resolves after quietMs", async () => {
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400 }));
    await advance(399);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.done).toBe(true);
    expect(verdict.value).toEqual({ status: "drawn", report: { phase: "drawn", warnings: [], code: CODE } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses the default quiet time of 400 ms", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(399);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value?.status).toBe("drawn");
  });

  it("a report for other code is ignored", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 100, timeoutMs: 1000 }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, "other code");
    await advance(500);
    expect(verdict.done).toBe(false);
    await advance(500);
    expect(verdict.done).toBe(true);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it("a report for other code that arrives during the quiet wait cancels it", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 100, timeoutMs: 1000 }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(50);
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, "other code");
    await advance(950);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it("loading after a terminal report cancels the quiet wait; the next terminal report restarts it", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400 }));
    // First draw without rows, then the rows arrive and the step draws again.
    reportCodeChartState("n1", { phase: "error", error: { kind: "runtime", message: "no rows" }, hasDrawing: false }, CODE);
    await advance(300);
    reportCodeChartState("n1", { phase: "loading", hasDrawing: false }, CODE);
    await advance(300);
    expect(verdict.done).toBe(false);
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(399);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value?.status).toBe("drawn");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("error reports carry kind, message, line and name", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE }));
    reportCodeChartState("n1", { phase: "error", error: { kind: "retired-helper", message: "x is gone", line: 3, name: "colorDe" }, hasDrawing: false }, CODE);
    await advance(400);
    expect(verdict.value).toEqual<CodeChartVerdict>({ status: "error", report: { phase: "error", kind: "retired-helper", message: "x is gone", line: 3, name: "colorDe", code: CODE } satisfies CodeChartReport });
  });

  it("timeout resolves with status timeout and leaves no timers or listeners", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, timeoutMs: 9000 }));
    reportCodeChartState("n1", { phase: "loading", hasDrawing: false }, CODE);
    await advance(8999);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value).toEqual({ status: "timeout" });
    expect(vi.getTimerCount()).toBe(0);
    // The finished wait no longer listens: a later report starts no timer.
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a verdict leaves no timers and stops listening", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(400);
    expect(verdict.done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("forget during the quiet wait of a terminal report for this code resolves with that report at once", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400, timeoutMs: 1000 }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(200);
    expect(verdict.done).toBe(false);
    forgetCodeChartReport("n1");
    await flush();
    expect(verdict.value).toEqual({ status: "drawn", report: { phase: "drawn", warnings: [], code: CODE } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("forget outside a quiet wait gives no verdict", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 100, timeoutMs: 1000 }));
    reportCodeChartState("n1", { phase: "loading", hasDrawing: false }, CODE);
    forgetCodeChartReport("n1");
    await advance(999);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it("two waits on the same node both resolve", async () => {
    const first = track(waitForCodeChartVerdict("n1", { code: CODE }));
    const second = track(waitForCodeChartVerdict("n1", { code: CODE }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(400);
    expect(first.value?.status).toBe("drawn");
    expect(second.value?.status).toBe("drawn");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports of another node do not count", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, timeoutMs: 1000 }));
    reportCodeChartState("n2", { phase: "drawn", warnings: [] }, CODE);
    await advance(1000);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it("a step with no report at all that gets none within shownMs (default 1500) is not shown", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE }));
    await advance(1499);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value).toEqual({ status: "not-shown" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("any report within shownMs, even loading or for other code, means the step is shown", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, shownMs: 500, timeoutMs: 3000 }));
    await advance(400);
    reportCodeChartState("n1", { phase: "loading", hasDrawing: false }, "other code");
    await advance(2599);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it("a report already in place means the step is shown", async () => {
    reportCodeChartState("n1", { phase: "loading", hasDrawing: false }, CODE);
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, shownMs: 100, timeoutMs: 1000 }));
    await advance(999);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it.each<[string, Parameters<typeof reportCodeChartState>[1]]>([
    ["paused", { phase: "paused" }],
    ["restarting", { phase: "restarting" }],
  ])("%s never counts as a verdict", async (_name, state) => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, timeoutMs: 2000 }));
    reportCodeChartState("n1", state, CODE);
    await advance(1999);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value).toEqual({ status: "timeout" });
  });

  it("while the input is busy the quiet time is checked again after another quietMs", async () => {
    let busy = true;
    const inputBusy = vi.fn(() => busy);
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400, inputBusy }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(400);
    expect(inputBusy).toHaveBeenCalledTimes(1);
    expect(verdict.done).toBe(false);
    await advance(400);
    expect(inputBusy).toHaveBeenCalledTimes(2);
    expect(verdict.done).toBe(false);
    busy = false;
    await advance(399);
    expect(verdict.done).toBe(false);
    await advance(1);
    expect(verdict.value?.status).toBe("drawn");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a busy input never stretches the wait past the timeout", async () => {
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400, timeoutMs: 2000, inputBusy: () => true }));
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(2000);
    expect(verdict.value).toEqual({ status: "timeout" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a newer report during a busy recheck replaces the candidate", async () => {
    let busy = true;
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400, inputBusy: () => busy }));
    reportCodeChartState("n1", { phase: "error", error: { kind: "runtime", message: "no rows" }, hasDrawing: false }, CODE);
    await advance(600);
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    busy = false;
    await advance(400);
    expect(verdict.value?.status).toBe("drawn");
  });

  it("a rerun request reaches only the listener of that node, and unsubscribing works", () => {
    const one = vi.fn();
    const two = vi.fn();
    const offOne = onCodeChartRerunRequest("n1", one);
    const offTwo = onCodeChartRerunRequest("n2", two);
    requestCodeChartRerun("n1");
    expect(one).toHaveBeenCalledTimes(1);
    expect(two).not.toHaveBeenCalled();
    offOne();
    requestCodeChartRerun("n1");
    expect(one).toHaveBeenCalledTimes(1);
    offTwo();
    requestCodeChartRerun("n2");
    expect(two).not.toHaveBeenCalled();
  });
});

describe("reports while the step waits for its previous step", () => {
  it("an «input» report is not a verdict; a «drawn» one after it is", async () => {
    reportCodeChartState("n1", { phase: "input", input: "loading" }, CODE);
    const verdict = track(waitForCodeChartVerdict("n1", { code: CODE, quietMs: 400 }));
    await advance(1000);
    expect(verdict.done).toBe(false);
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE);
    await advance(400);
    expect(verdict.done).toBe(true);
    expect(verdict.value).toMatchObject({ status: "drawn" });
  });

  it("an «input» report keeps why the step waits and the code", () => {
    reportCodeChartState("n1", { phase: "input", input: "error" }, CODE);
    expect(getCodeChartReport("n1")).toEqual({ phase: "input", input: "error", code: CODE });
  });

  it("the numbers of the frame (shrink factor, invalid measures) never reach the report", () => {
    const state = { phase: "drawn", warnings: ["w"], reduction: 0.7, invalidMeasures: 4 } as unknown as Parameters<typeof reportCodeChartState>[1];
    reportCodeChartState("n1", state, CODE);
    expect(Object.keys(getCodeChartReport("n1") ?? {}).sort()).toEqual(["code", "phase", "warnings"]);
  });

  it("without a previous step the report says so", () => {
    reportCodeChartState("n1", { phase: "drawn", warnings: [] }, CODE, { noPreviousStep: true });
    expect(getCodeChartReport("n1")).toEqual({ phase: "drawn", warnings: [], input: "none", code: CODE });
  });
});
