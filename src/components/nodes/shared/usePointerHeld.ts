import { useSyncExternalStore } from "react";

/**
 * True while any pointer button is held anywhere in the window. Canvas tooltips use it to stay shut during
 * a drag (a connection being pulled, a step being moved), so a bubble never covers the drop target.
 * The window listeners are shared and live only while some component is subscribed.
 */
let held = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (held === next) return;
  held = next;
  listeners.forEach((listener) => listener());
}

const onDown = () => set(true);
const onUp = () => set(false);
const onMove = (event: Event) => {
  // A button released outside the window never fires pointerup here; the next move reports no buttons.
  if ((event as PointerEvent).buttons === 0) set(false);
};

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("blur", onUp);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("blur", onUp);
      held = false;
    }
  };
}

export function usePointerHeld(): boolean {
  return useSyncExternalStore(subscribe, () => held, () => false);
}
