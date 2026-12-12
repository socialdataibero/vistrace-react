import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DAGNode } from "@/engine/types";
import { useCanvasShareLinks } from "./useCanvasShareLinks";

const nodes = { "aaaaa-1": { id: "aaaaa-1", type: "table", config: {} } as unknown as DAGNode };

function setup(onCopied = vi.fn()) {
  const { result } = renderHook(() =>
    useCanvasShareLinks({ currentPageId: "p1", visibleNodes: nodes, getFrameById: () => null, onCopied }),
  );
  return { ...result.current, onCopied };
}

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });
}

afterEach(() => setClipboard(undefined));

describe("useCanvasShareLinks", () => {
  it.each([false, true])("copyFrameLink reports the copy once the link is on the clipboard (presentation: %s)", async (presentation) => {
    const writeText = vi.fn(async () => undefined);
    setClipboard({ writeText });
    const { copyFrameLink, onCopied } = setup();
    await copyFrameLink("f1", presentation);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(onCopied).toHaveBeenCalledWith(presentation);
  });

  it("copyNodeLink reports the presentation variant", async () => {
    setClipboard({ writeText: vi.fn(async () => undefined) });
    const { copyNodeLink, onCopied } = setup();
    await copyNodeLink(["aaaaa-1"], true);
    expect(onCopied).toHaveBeenCalledWith(true);
  });

  it("says nothing when there is no clipboard (nothing was copied)", async () => {
    setClipboard(undefined);
    const { copyFrameLink, copyNodeLink, onCopied } = setup();
    await copyFrameLink("f1");
    await copyNodeLink(["aaaaa-1"]);
    expect(onCopied).not.toHaveBeenCalled();
  });
});
