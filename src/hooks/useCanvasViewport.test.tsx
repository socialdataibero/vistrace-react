import { act, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCanvasViewport, type CanvasRevealRequest } from "./useCanvasViewport";

let latest: ReturnType<typeof useCanvasViewport>;

function report(viewport: ReturnType<typeof useCanvasViewport>) {
  latest = viewport;
}

function Harness({
  children,
  revealRequest = null,
  canRevealNode = () => true,
}: {
  children?: React.ReactNode;
  revealRequest?: CanvasRevealRequest | null;
  canRevealNode?: (nodeId: string) => boolean;
}) {
  const viewport = useCanvasViewport({
    currentPageId: "p1",
    visibleFrames: [],
    activePresentationFrame: null,
    activeLinkedNodeIds: [],
    presentationMode: false,
    getSelectionBounds: () => null,
    setSelectedFrameId: () => {},
    setNodeSelection: () => {},
    revealRequest,
    canRevealNode,
  });
  const { canvasRef } = viewport;
  useEffect(() => report(viewport));
  return (
    <div ref={canvasRef} data-testid="canvas">
      {children}
    </div>
  );
}

function wheel(target: Element, init: WheelEventInit) {
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("useCanvasViewport wheel handling", () => {
  it("zooms the canvas (not the page) on Ctrl/⌘ + wheel or pinch", () => {
    const { getByTestId } = render(<Harness />);
    const event = wheel(getByTestId("canvas"), { deltaY: -100, ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(latest.zoom).toBeCloseTo(1.2);
  });

  it("pans on a plain wheel", () => {
    const { getByTestId } = render(<Harness />);
    const event = wheel(getByTestId("canvas"), { deltaX: 10, deltaY: 30 });
    expect(event.defaultPrevented).toBe(true);
    expect(latest.pan).toEqual({ x: -10, y: -30 });
    expect(latest.zoom).toBe(1);
  });

  it("lets a step body, inputs and editors keep their own scrolling", () => {
    const { getByTestId } = render(
      <Harness>
        <div className="node-body">
          <span data-testid="cell">x</span>
        </div>
        <textarea data-testid="textarea" />
        <div className="cm-editor">
          <div data-testid="code" />
        </div>
      </Harness>
    );
    for (const id of ["cell", "textarea", "code"]) {
      const event = wheel(getByTestId(id), { deltaY: 40 });
      expect(event.defaultPrevented).toBe(false);
    }
    expect(latest.pan).toEqual({ x: 0, y: 0 });

    const zoomEvent = wheel(getByTestId("cell"), { deltaY: -50, ctrlKey: true });
    expect(zoomEvent.defaultPrevented).toBe(true);
    expect(latest.zoom).toBeCloseTo(1.1);
  });

  it("handles Safari pinch gestures", () => {
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId("canvas");
    const start = new Event("gesturestart", { cancelable: true });
    const change = Object.assign(new Event("gesturechange", { cancelable: true }), { scale: 2, clientX: 0, clientY: 0 });
    act(() => {
      canvas.dispatchEvent(start);
      canvas.dispatchEvent(change);
    });
    expect(start.defaultPrevented).toBe(true);
    expect(change.defaultPrevented).toBe(true);
    expect(latest.zoom).toBe(2);
  });

  it("zooms in and out by steps keeping the centre", () => {
    render(<Harness />);
    act(() => latest.zoomIn());
    expect(latest.zoom).toBe(1.25);
    act(() => latest.zoomOut());
    act(() => latest.zoomOut());
    expect(latest.zoom).toBe(0.9);
  });
});

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

/** Renders the canvas inside `.vt-app` with a docked sidebar of 284px and a 1440x900 canvas. */
function renderInApp(sidebar = "284px") {
  const app = document.createElement("div");
  app.className = "vt-app";
  app.style.setProperty("--vt-sidebar-w", sidebar);
  document.body.appendChild(app);
  const utils = render(
    <Harness>
      <div data-node-id="n1" tabIndex={0} data-testid="step">
        <button type="button" data-testid="run">Ejecutar</button>
      </div>
    </Harness>,
    { container: app }
  );
  const canvas = utils.getByTestId("canvas");
  vi.spyOn(app, "getBoundingClientRect").mockReturnValue(rect(0, 0, 1440, 900));
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(rect(0, 0, 1440, 900));
  return { ...utils, app, canvas };
}

describe("useCanvasViewport visible area", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("fits the content in the area not covered by the docked sidebar or the bottom bar", () => {
    renderInApp();
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 600 };
    act(() => {
      latest.fitToBounds([bounds]);
    });
    const left = bounds.minX * latest.zoom + latest.pan.x;
    const bottom = bounds.maxY * latest.zoom + latest.pan.y;
    expect(left).toBeGreaterThanOrEqual(284);
    expect(bottom).toBeLessThanOrEqual(900 - 96);
    expect(latest.getVisibleArea().left).toBe(284);
  });

  it("uses the whole width when the sidebar is collapsed", () => {
    renderInApp("0px");
    expect(latest.getVisibleArea().left).toBe(0);
  });

  it("pans with panBy", () => {
    render(<Harness />);
    act(() => latest.panBy(-40, 160));
    expect(latest.pan).toEqual({ x: -40, y: 160 });
  });

  it("pans to reveal a step that receives keyboard focus outside the visible area, never on pointer focus", () => {
    const { getByTestId } = renderInApp();
    const step = getByTestId("step");
    const run = getByTestId("run");
    // The step and its button sit under the sidebar.
    vi.spyOn(step, "getBoundingClientRect").mockReturnValue(rect(40, 200, 300, 200));
    vi.spyOn(run, "getBoundingClientRect").mockReturnValue(rect(50, 210, 80, 24));
    const matches = Element.prototype.matches;
    let focusVisible = false;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
      return selector === ":focus-visible" ? focusVisible : matches.call(this, selector);
    });

    act(() => run.focus());
    expect(latest.pan).toEqual({ x: 0, y: 0 });

    run.blur();
    focusVisible = true;
    act(() => run.focus());
    // The focused control is revealed (16px margin), not the whole step.
    expect(latest.pan).toEqual({ x: 284 + 16 - 50, y: 0 });

    // Focus right after a pointer press is pointer focus.
    run.blur();
    act(() => latest.panBy(-500, 0));
    act(() => {
      step.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      step.focus();
    });
    expect(latest.pan).toEqual({ x: 250 - 500, y: 0 });
  });

  it("with a step larger than the visible area, never moves a visible control and reveals only a hidden one", () => {
    const { getByTestId } = renderInApp();
    const step = getByTestId("step");
    const run = getByTestId("run");
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
      return selector === ":focus-visible" ? true : matches.call(this, selector);
    });
    // Visible area: top 72, bottom 804. The step (1400px tall) was panned so its top is at -400.
    vi.spyOn(step, "getBoundingClientRect").mockReturnValue(rect(400, -400, 600, 1400));
    const runRect = vi.spyOn(run, "getBoundingClientRect").mockReturnValue(rect(420, 300, 80, 24));

    // A visible control inside the big step: nothing moves.
    act(() => run.focus());
    expect(latest.pan).toEqual({ x: 0, y: 0 });

    // The root of the big step already fills the visible height: nothing moves either.
    run.blur();
    act(() => step.focus());
    expect(latest.pan).toEqual({ x: 0, y: 0 });

    // A control of the same step below the bottom bar: only it is brought into view.
    step.blur();
    runRect.mockReturnValue(rect(420, 850, 80, 24));
    act(() => run.focus());
    expect(latest.pan).toEqual({ x: 0, y: 804 - 16 - 874 });
  });

  it("reveals the whole step when its root gets focus and the step fits", () => {
    const { getByTestId } = renderInApp();
    const step = getByTestId("step");
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
      return selector === ":focus-visible" ? true : matches.call(this, selector);
    });
    vi.spyOn(step, "getBoundingClientRect").mockReturnValue(rect(600, 700, 300, 300));
    act(() => step.focus());
    expect(latest.pan).toEqual({ x: 0, y: 804 - 24 - 1000 });
  });
});

describe("useCanvasViewport reveal requests (a step just added)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  /** Canvas 1440x900 inside `.vt-app` with a 284px docked sidebar: visible area x 284…1428, y 72…804. */
  function renderWithStep(stepRect: DOMRect, canRevealNode: (nodeId: string) => boolean = () => true) {
    const app = document.createElement("div");
    app.className = "vt-app";
    app.style.setProperty("--vt-sidebar-w", "284px");
    document.body.appendChild(app);
    const tree = (request: CanvasRevealRequest | null) => (
      <Harness revealRequest={request} canRevealNode={canRevealNode}>
        <div data-node-id="n1" data-testid="step" />
      </Harness>
    );
    const utils = render(tree(null), { container: app });
    vi.spyOn(app, "getBoundingClientRect").mockReturnValue(rect(0, 0, 1440, 900));
    vi.spyOn(utils.getByTestId("canvas"), "getBoundingClientRect").mockReturnValue(rect(0, 0, 1440, 900));
    vi.spyOn(utils.getByTestId("step"), "getBoundingClientRect").mockReturnValue(stepRect);
    return { ...utils, request: (value: CanvasRevealRequest | null) => utils.rerender(tree(value)) };
  }

  it("pans the minimum so a step outside the visible area lies inside it, keeping the zoom", () => {
    // The new step was placed far to the right of the window.
    const { request } = renderWithStep(rect(1600, 200, 300, 200));
    act(() => request({ nodeId: "n1", token: 1 }));
    expect(latest.pan).toEqual({ x: 1428 - 24 - 1900, y: 0 });
    expect(latest.zoom).toBe(1);
  });

  it("does not move the canvas when the step is already fully visible", () => {
    const { request } = renderWithStep(rect(400, 200, 300, 200));
    act(() => request({ nodeId: "n1", token: 1 }));
    expect(latest.pan).toEqual({ x: 0, y: 0 });
  });

  it("applies each request once and never fights a later pan", () => {
    const { request } = renderWithStep(rect(1600, 200, 300, 200));
    const first = { nodeId: "n1", token: 1 };
    act(() => request(first));
    expect(latest.pan).toEqual({ x: -496, y: 0 });
    // The person pans away; re-renders with the same request do not pull the view back.
    act(() => latest.panBy(800, 0));
    act(() => request(first));
    act(() => request({ ...first }));
    expect(latest.pan).toEqual({ x: 304, y: 0 });
    // A new request (another step added) is applied from the current pan (the mocked rect is still at 1600).
    act(() => request({ nodeId: "n1", token: 2 }));
    expect(latest.pan).toEqual({ x: 304 - 496, y: 0 });
  });

  it("ignores a request for a step that is not on the current page or when the canvas is not interactive", () => {
    let revealable = false;
    const { request } = renderWithStep(rect(1600, 200, 300, 200), () => revealable);
    act(() => request({ nodeId: "n1", token: 1 }));
    expect(latest.pan).toEqual({ x: 0, y: 0 });
    // Becoming revealable later does not replay the dropped request.
    revealable = true;
    act(() => request({ nodeId: "n1", token: 1 }));
    expect(latest.pan).toEqual({ x: 0, y: 0 });
  });

  it("waits until the step element exists before revealing it", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    const { request, getByTestId } = renderWithStep(rect(1600, 200, 300, 200));
    getByTestId("step").removeAttribute("data-node-id");
    act(() => request({ nodeId: "n1", token: 1 }));
    expect(latest.pan).toEqual({ x: 0, y: 0 });
    // The step shows up on a later commit.
    getByTestId("step").setAttribute("data-node-id", "n1");
    act(() => request({ nodeId: "n1", token: 1 }));
    expect(latest.pan).toEqual({ x: -496, y: 0 });
  });
});
