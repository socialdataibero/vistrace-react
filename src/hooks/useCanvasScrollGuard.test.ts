import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useCanvasScrollGuard } from "./useCanvasScrollGuard";

describe("useCanvasScrollGuard", () => {
  it("turns a focus scroll of the canvas container into a pan and resets the container", () => {
    const root = document.createElement("div");
    const canvas = document.createElement("div");
    root.appendChild(canvas);
    document.body.appendChild(root);
    const setPan = vi.fn();
    renderHook(() => useCanvasScrollGuard({ current: canvas }, setPan));

    Object.defineProperty(root, "scrollLeft", { configurable: true, get: () => 632, set: vi.fn() });
    root.dispatchEvent(new Event("scroll"));

    const update = setPan.mock.calls[0][0] as (pan: { x: number; y: number }) => { x: number; y: number };
    expect(update({ x: 10, y: 20 })).toEqual({ x: -622, y: 20 });
    root.remove();
  });

  it("ignores scrolling inside a node, such as a wide table preview", () => {
    const canvas = document.createElement("div");
    const table = document.createElement("div");
    canvas.appendChild(table);
    document.body.appendChild(canvas);
    const setPan = vi.fn();
    renderHook(() => useCanvasScrollGuard({ current: canvas }, setPan));

    Object.defineProperty(table, "scrollLeft", { configurable: true, get: () => 200, set: vi.fn() });
    table.dispatchEvent(new Event("scroll"));

    expect(setPan).not.toHaveBeenCalled();
    canvas.remove();
  });
});
