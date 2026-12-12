import { act, render } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersistedAppState } from "@/lib/persistence";
import { useCanvasHistory } from "./useCanvasHistory";

type Api = ReturnType<typeof useCanvasHistory>;
let api: Api;
let shown = "";
let setShownValue: (value: string) => void = () => {};

const asState = (value: string) => ({ canvas: { title: value } }) as unknown as PersistedAppState;

/**
 * The live state is one string. Restoring an entry shows it, and then, one frame later, the app settles it
 * (a frame refits to the measured size of its steps), which is what `settles` simulates.
 */
function Harness({ settles }: { settles: (value: string) => string | null }) {
  const [value, setValue] = useState("a");
  const build = useCallback(() => asState(value), [value]);
  const apply = useCallback(
    (state: PersistedAppState) => {
      const restored = (state as unknown as { canvas: { title: string } }).canvas.title;
      setValue(restored);
      const settled = settles(restored);
      if (settled) setTimeout(() => setValue(settled), 16);
    },
    [settles]
  );
  const history = useCanvasHistory({ hydrated: true, buildHistoryState: build, applyHistoryState: apply });
  useEffect(() => {
    setShownValue = setValue;
    shown = value;
    api = history;
  }, [history, value]);
  return null;
}

async function edit(value: string) {
  await act(async () => {
    setShownValue(value);
    await vi.advanceTimersByTimeAsync(200);
  });
}

async function undo() {
  act(() => api.undoCanvas());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30);
  });
}

describe("useCanvasHistory", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("walks back through every entry when nothing settles after a restore", async () => {
    render(<Harness settles={() => null} />);
    await edit("b");
    await edit("c");
    await undo();
    expect(shown).toBe("b");
    await undo();
    expect(shown).toBe("a");
  });

  it("keeps walking back when a restored state is settled by the app right after", async () => {
    render(<Harness settles={(v) => (v === "c" || v === "b" ? `${v}*` : null)} />);
    await edit("b");
    await edit("c");
    await undo();
    expect(shown).toBe("b*");
    await undo();
    expect(shown).toBe("a");
  });

  it("still records a real edit made after the restore has settled", async () => {
    render(<Harness settles={(v) => (v === "b" ? "b*" : null)} />);
    await edit("b");
    await edit("c");
    await undo();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await edit("d");
    await undo();
    expect(shown).toBe("b*");
  });
});
