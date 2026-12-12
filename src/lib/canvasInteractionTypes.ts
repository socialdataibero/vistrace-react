"use client";

export type ResizeDirection = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export type CanvasPoint = { x: number; y: number };
export type NodePosition = { x: number; y: number };
export type NodeSize = { width: number; height: number };
export type SelectionRect = { x: number; y: number; width: number; height: number };

export type CanvasContextMenuState = {
  x: number;
  y: number;
  canvasX: number;
  canvasY: number;
  /**
   * Opened by the «A» key or the menu key (not by a right click): the step goes to the first free
   * place at or below that point instead of exactly on it.
   */
  avoidOverlap?: boolean;
};

export type NodeContextMenuState = {
  x: number;
  y: number;
  nodeId: string;
  /** "connect": the menu lists the steps this one can be connected to (opened from «Conectar con…»). */
  view?: "connect";
};

export type FrameContextMenuState = {
  x: number;
  y: number;
  frameId: string;
};
