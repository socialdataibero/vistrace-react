import { vi } from "vitest";
import type { GoldenSize } from "./goldenCases";

/**
 * jsdom has no layout and no canvas. These stubs make the catalog chart (and Plot's ramp legends) render the same
 * way on every run. `installJsdomStubs` returns a function that removes them; `afterEach` in the test setup also
 * calls `vi.restoreAllMocks`, which undoes the spies.
 */
export function installJsdomStubs(size: GoldenSize): () => void {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(size.width + 16);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(size.height + 16);

  // Plot's ramp legends call `canvas.getContext("2d")` and `toDataURL()`; jsdom has no canvas package.
  const context = { font: "", fillStyle: "", fillRect() {}, measureText: (text: string) => ({ width: text.length * 6 }) };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context) as unknown as HTMLCanvasElement["getContext"]);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => "data:image/png;base64,AAAA");

  // A synchronous ResizeObserver: it reports once, as soon as an element is observed.
  class SyncResizeObserver {
    private readonly callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
    }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", SyncResizeObserver);

  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
}
