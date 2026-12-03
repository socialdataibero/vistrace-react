import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { getPanToReveal, useCanvasScrollGuard } from "./useCanvasScrollGuard";

const area = { left: 16, top: 72, right: 374, bottom: 664 };

describe("getPanToReveal", () => {
  it("pans left to bring an element that sits off the right edge into view", () => {
    expect(getPanToReveal({ left: 800, top: 300, right: 900, bottom: 330 }, area)).toEqual({ x: -526, y: 0 });
  });

  it("aligns an element wider than the view to its left edge", () => {
    expect(getPanToReveal({ left: -113, top: 400, right: 400, bottom: 480 }, area)).toEqual({ x: 129, y: 0 });
  });

  it("leaves a visible element alone", () => {
    expect(getPanToReveal({ left: 40, top: 100, right: 200, bottom: 140 }, area)).toEqual({ x: 0, y: 0 });
  });
});

describe("useCanvasScrollGuard", () => {
  it("puts a container around the canvas back at 0 when the browser scrolls it", () => {
    const root = document.createElement("div");
    const canvas = document.createElement("div");
    root.appendChild(canvas);
    document.body.appendChild(root);
    renderHook(() => useCanvasScrollGuard({ current: canvas }, vi.fn()));

    const setLeft = vi.fn();
    Object.defineProperty(root, "scrollLeft", { configurable: true, get: () => 632, set: setLeft });
    root.dispatchEvent(new Event("scroll"));

    expect(setLeft).toHaveBeenCalledWith(0);
    root.remove();
  });

  it("ignores scrolling inside a node, such as a wide table preview", () => {
    const canvas = document.createElement("div");
    const table = document.createElement("div");
    canvas.appendChild(table);
    document.body.appendChild(canvas);
    renderHook(() => useCanvasScrollGuard({ current: canvas }, vi.fn()));

    const setLeft = vi.fn();
    Object.defineProperty(table, "scrollLeft", { configurable: true, get: () => 200, set: setLeft });
    table.dispatchEvent(new Event("scroll"));

    expect(setLeft).not.toHaveBeenCalled();
    canvas.remove();
  });
});
