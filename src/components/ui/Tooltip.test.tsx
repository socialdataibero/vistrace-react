import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Tooltip, { computeTooltipPosition } from "./Tooltip";

const bubble = () => document.querySelector(".vt-tooltip");

function mockFocusVisible(value: boolean) {
  const original = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? value : original.call(this, selector);
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Tooltip", () => {
  it("names an icon-only child and shows the bubble after the hover delay", () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Acercar" shortcut="+">
        <button type="button">
          <svg aria-hidden="true" />
        </button>
      </Tooltip>,
    );
    const button = screen.getByRole("button", { name: "Acercar" });
    expect(button).not.toHaveAttribute("title");

    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    expect(bubble()).toBeNull();
    act(() => vi.advanceTimersByTime(150));
    expect(bubble()).toHaveTextContent("Acercar+");
    expect(bubble()).toHaveAttribute("aria-hidden", "true");
    expect(bubble()?.querySelector("kbd")).toHaveTextContent("+");

    fireEvent.pointerLeave(button, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(100));
    expect(bubble()).toBeNull();
  });

  it("stays open while the pointer moves onto the bubble (WCAG 1.4.13)", () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Acercar">
        <button type="button">+</button>
      </Tooltip>,
    );
    const button = screen.getByRole("button");
    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    const tip = bubble()!;
    fireEvent.pointerLeave(button, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(50));
    fireEvent.pointerEnter(tip, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(500));
    expect(bubble()).toBe(tip);

    fireEvent.pointerLeave(tip, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(100));
    expect(bubble()).toBeNull();
  });

  it("keeps the child's React 19 ref cleanup instead of calling it with null", () => {
    const calls: string[] = [];
    let cleanups = 0;
    const childRef = (element: HTMLButtonElement | null) => {
      calls.push(element ? "el" : "null");
      return () => {
        cleanups += 1;
      };
    };
    const { unmount } = render(
      <Tooltip label="Acercar">
        <button type="button" ref={childRef}>
          +
        </button>
      </Tooltip>,
    );
    unmount();
    expect(calls).toEqual(["el"]);
    expect(cleanups).toBe(1);
  });

  it("opens instantly when moving to another tooltip right after one closed", () => {
    vi.useFakeTimers();
    render(
      <>
        <Tooltip label="Uno">
          <button type="button">1</button>
        </Tooltip>
        <Tooltip label="Dos">
          <button type="button">2</button>
        </Tooltip>
      </>,
    );
    fireEvent.pointerEnter(screen.getByText("1"), { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(150));
    fireEvent.pointerLeave(screen.getByText("1"), { pointerType: "mouse" });
    fireEvent.pointerEnter(screen.getByText("2"), { pointerType: "mouse" });
    expect(bubble()).toHaveTextContent("Dos");
  });

  it("never opens for touch pointers", () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Acercar">
        <button type="button">+</button>
      </Tooltip>,
    );
    fireEvent.pointerEnter(screen.getByRole("button"), { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(500));
    expect(bubble()).toBeNull();
  });

  it("shows instantly on keyboard focus and hides on blur", async () => {
    mockFocusVisible(true);
    const user = userEvent.setup();
    render(
      <Tooltip label="Panel de datos">
        <button type="button">
          <svg aria-hidden="true" />
        </button>
      </Tooltip>,
    );
    await user.tab();
    expect(bubble()).toHaveTextContent("Panel de datos");
    await user.tab();
    expect(bubble()).toBeNull();
  });

  it("does not open on focus that is not focus-visible (mouse click)", () => {
    mockFocusVisible(false);
    render(
      <Tooltip label="Panel de datos">
        <button type="button">x</button>
      </Tooltip>,
    );
    act(() => screen.getByRole("button").focus());
    expect(bubble()).toBeNull();
  });

  it("hides on Escape without letting the key reach global shortcuts", async () => {
    mockFocusVisible(true);
    const user = userEvent.setup();
    const globalHandler = vi.fn();
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") globalHandler();
    };
    window.addEventListener("keydown", onWindowKey);
    render(
      <Tooltip label="Acercar">
        <button type="button">+</button>
      </Tooltip>,
    );
    await user.tab();
    expect(bubble()).not.toBeNull();
    await user.keyboard("{Escape}");
    expect(bubble()).toBeNull();
    expect(globalHandler).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(globalHandler).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", onWindowKey);
  });

  it("hides on pointerdown and wheel", () => {
    mockFocusVisible(true);
    render(
      <Tooltip label="Acercar">
        <button type="button">+</button>
      </Tooltip>,
    );
    const button = screen.getByRole("button");
    act(() => button.focus());
    expect(bubble()).not.toBeNull();
    fireEvent.pointerDown(button);
    expect(bubble()).toBeNull();

    act(() => button.blur());
    act(() => button.focus());
    expect(bubble()).not.toBeNull();
    fireEvent.wheel(window);
    expect(bubble()).toBeNull();
  });

  it("hides when the child becomes disabled", () => {
    mockFocusVisible(true);
    const { rerender } = render(
      <Tooltip label="Acercar">
        <button type="button">+</button>
      </Tooltip>,
    );
    act(() => screen.getByRole("button").focus());
    expect(bubble()).not.toBeNull();
    rerender(
      <Tooltip label="Acercar">
        <button type="button" disabled>
          +
        </button>
      </Tooltip>,
    );
    expect(bubble()).toBeNull();
  });

  it("removes the bubble when the trigger unmounts", () => {
    mockFocusVisible(true);
    const { rerender } = render(
      <Tooltip label="Acercar">
        <button type="button">+</button>
      </Tooltip>,
    );
    act(() => screen.getByRole("button").focus());
    expect(bubble()).not.toBeNull();
    rerender(<div />);
    expect(bubble()).toBeNull();
  });

  it("composes the child's handlers and ref instead of replacing them", async () => {
    mockFocusVisible(true);
    const user = userEvent.setup();
    const onFocus = vi.fn();
    const onKeyDown = vi.fn();
    const onClick = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(
      <Tooltip label="Acercar">
        <button ref={ref} type="button" onFocus={onFocus} onKeyDown={onKeyDown} onClick={onClick}>
          +
        </button>
      </Tooltip>,
    );
    await user.tab();
    await user.keyboard("a");
    await user.click(screen.getByRole("button"));
    expect(onFocus).toHaveBeenCalled();
    expect(onKeyDown).toHaveBeenCalled();
    expect(onClick).toHaveBeenCalled();
    expect(ref.current).toBe(screen.getByRole("button"));
  });

  it("keeps an existing accessible name in label mode", () => {
    render(
      <>
        <Tooltip label="Acercar">
          <button type="button" aria-label="Acercar vista">
            +
          </button>
        </Tooltip>
        <Tooltip label="Guarda una versión">
          <button type="button">Guardar</button>
        </Tooltip>
      </>,
    );
    expect(screen.getByRole("button", { name: "Acercar vista" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).not.toHaveAttribute("aria-label");
  });

  it("adds aria-keyshortcuts when given", () => {
    render(
      <Tooltip label="Restablecer vista" shortcut="⇧0" ariaKeyShortcuts="Shift+0">
        <button type="button">
          <svg aria-hidden="true" />
        </button>
      </Tooltip>,
    );
    expect(screen.getByRole("button", { name: "Restablecer vista" })).toHaveAttribute("aria-keyshortcuts", "Shift+0");
  });

  it("links the text with aria-describedby in description mode", () => {
    render(
      <Tooltip label="Se guarda en Ibero Data" shortcut="⌘S" mode="description">
        <button type="button" aria-describedby="otra">
          Guardar
        </button>
      </Tooltip>,
    );
    const button = screen.getByRole("button", { name: "Guardar" });
    expect(button).toHaveAccessibleDescription(/Se guarda en Ibero Data \(Atajo: ⌘S\)/);
    expect(button.getAttribute("aria-describedby")).toMatch(/^otra /);
  });

  it("renders nothing extra when disabled", () => {
    vi.useFakeTimers();
    render(
      <Tooltip label="Acercar" disabled>
        <button type="button">+</button>
      </Tooltip>,
    );
    fireEvent.pointerEnter(screen.getByRole("button"), { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(300));
    expect(bubble()).toBeNull();
  });
});

describe("computeTooltipPosition", () => {
  const viewport = { width: 800, height: 600 };
  const size = { width: 100, height: 30 };
  const rect = (top: number, left: number) => ({ top, left, right: left + 40, bottom: top + 20, width: 40, height: 20 });

  it("centers the bubble above the trigger", () => {
    expect(computeTooltipPosition(rect(300, 300), size, "top", viewport)).toEqual({ top: 264, left: 270, placement: "top" });
  });

  it("flips to the opposite side when there is no room", () => {
    expect(computeTooltipPosition(rect(10, 300), size, "top", viewport).placement).toBe("bottom");
    expect(computeTooltipPosition(rect(300, 780), size, "right", viewport).placement).toBe("left");
  });

  it("clamps the bubble inside the viewport", () => {
    expect(computeTooltipPosition(rect(300, 0), size, "top", viewport).left).toBe(8);
    expect(computeTooltipPosition(rect(300, 790), size, "bottom", viewport).left).toBe(692);
  });
});
