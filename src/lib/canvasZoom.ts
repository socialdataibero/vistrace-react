import { fitViewportToBounds, type CanvasViewportBounds, type CanvasViewportState } from "@/lib/canvasViewport";

export const ZOOM_MIN = 0.15;
export const ZOOM_MAX = 3;
/** Levels used by the zoom buttons and the +/− keys. */
export const ZOOM_STEPS = [0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3] as const;
/** Presets offered in the zoom menu. */
export const ZOOM_PRESETS = [0.5, 1, 2] as const;
export const FIT_PADDING = 80;

const EPSILON = 1e-3;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}

export function nextZoomStep(zoom: number): number {
  return ZOOM_STEPS.find((step) => step > zoom + EPSILON) ?? ZOOM_MAX;
}

export function prevZoomStep(zoom: number): number {
  return [...ZOOM_STEPS].reverse().find((step) => step < zoom - EPSILON) ?? ZOOM_MIN;
}

/** Zooms to `next` keeping the screen point `anchor` (relative to the canvas) over the same canvas point. */
export function zoomViewportTo(
  viewport: CanvasViewportState,
  anchor: { x: number; y: number },
  next: number
): CanvasViewportState {
  const zoom = clampZoom(next);
  const ratio = zoom / viewport.zoom;
  return {
    zoom,
    pan: {
      x: anchor.x - (anchor.x - viewport.pan.x) * ratio,
      y: anchor.y - (anchor.y - viewport.pan.y) * ratio,
    },
  };
}

/**
 * Part of the canvas that is not covered by the app chrome, in pixels relative to the canvas element.
 * `left` / `top` default to 0, so a plain `{ width, height }` means "the whole canvas".
 */
export interface VisibleArea {
  left?: number;
  top?: number;
  width: number;
  height: number;
}

/** Chrome that covers the canvas edges: top-right cluster, bottom bar + gap, right margin. */
export const VISIBLE_AREA_INSETS = { top: 72, right: 12, bottom: 96 } as const;
/** Below this size the insets would leave almost nothing: use the whole canvas instead. */
const MIN_VISIBLE_SIZE = 160;

/**
 * Visible canvas area: the canvas rectangle minus the docked sidebar (`sidebarWidth`, 0 when it is
 * collapsed or an overlay), the bottom bar and the top-right cluster.
 */
export function computeVisibleArea(
  surface: { width: number; height: number },
  sidebarWidth = 0
): Required<VisibleArea> {
  const left = Math.max(0, sidebarWidth);
  let area: Required<VisibleArea> = {
    left,
    top: VISIBLE_AREA_INSETS.top,
    width: surface.width - left - VISIBLE_AREA_INSETS.right,
    height: surface.height - VISIBLE_AREA_INSETS.top - VISIBLE_AREA_INSETS.bottom,
  };
  if (area.width < MIN_VISIBLE_SIZE) area = { ...area, left: 0, width: surface.width };
  if (area.height < MIN_VISIBLE_SIZE) area = { ...area, top: 0, height: surface.height };
  return area;
}

/** Centre of the visible area, relative to the canvas element. */
export function visibleAreaCenter(area: VisibleArea): { x: number; y: number } {
  return { x: (area.left ?? 0) + area.width / 2, y: (area.top ?? 0) + area.height / 2 };
}

/** Zooms around the centre of the visible area. */
export function zoomViewportAtCenter(
  viewport: CanvasViewportState,
  area: VisibleArea,
  next: number
): CanvasViewportState {
  return zoomViewportTo(viewport, visibleAreaCenter(area), next);
}

/**
 * Pan that brings `rect` (screen pixels relative to the canvas element) into the visible area, moving
 * as little as possible. Returns null when the rect is already fully inside the area (nothing moves,
 * so a control the person can already see never jumps away). A rect that is not fully visible is
 * brought in with `margin` when it fits with it, flush with the area edge when it fits only without it.
 * Along an axis where it is larger than the area, it stays put when it already covers the whole area,
 * otherwise the edge that is inside the area is moved to the area's edge (showing as much as possible).
 */
export function panToReveal(
  pan: { x: number; y: number },
  rect: { left: number; top: number; width: number; height: number },
  area: VisibleArea,
  margin = 24
): { x: number; y: number } | null {
  const shift = (start: number, size: number, areaStart: number, areaSize: number) => {
    const min = areaStart;
    const max = areaStart + areaSize;
    const end = start + size;
    if (start >= min && end <= max) return 0;
    if (size <= areaSize - 2 * margin) {
      return start < min + margin ? min + margin - start : max - margin - end;
    }
    if (size <= areaSize) return start < min ? min - start : max - end;
    if (start <= min && end >= max) return 0;
    return start > min ? min - start : max - end;
  };
  const dx = shift(rect.left, rect.width, area.left ?? 0, area.width);
  const dy = shift(rect.top, rect.height, area.top ?? 0, area.height);
  if (dx === 0 && dy === 0) return null;
  return { x: pan.x + dx, y: pan.y + dy };
}

/** Union of several rectangles; null when there is none. */
export function mergeBounds(bounds: Array<CanvasViewportBounds | null | undefined>): CanvasViewportBounds | null {
  let merged: CanvasViewportBounds | null = null;
  for (const entry of bounds) {
    if (!entry) continue;
    merged = merged
      ? {
          minX: Math.min(merged.minX, entry.minX),
          minY: Math.min(merged.minY, entry.minY),
          maxX: Math.max(merged.maxX, entry.maxX),
          maxY: Math.max(merged.maxY, entry.maxY),
        }
      : { ...entry };
  }
  return merged;
}

/** Viewport that frames every given rectangle inside the visible area, or null when there is nothing to frame. */
export function fitViewportToContent(
  area: VisibleArea,
  bounds: Array<CanvasViewportBounds | null | undefined>,
  padding = FIT_PADDING
): CanvasViewportState | null {
  const merged = mergeBounds(bounds);
  if (!merged || !area.width || !area.height) return null;
  // Smaller padding when the area is small, so content is never squeezed to nothing.
  const pad = Math.min(padding, area.width / 4, area.height / 4);
  const viewport = fitViewportToBounds({ width: area.width, height: area.height }, merged, pad);
  return {
    zoom: viewport.zoom,
    pan: { x: viewport.pan.x + (area.left ?? 0), y: viewport.pan.y + (area.top ?? 0) },
  };
}
