"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { getToken } from "@/stores/authStore";

interface UseUnsavedChangesGuardOptions {
  /** False for the guest view and before hydration: nothing is saved there, so nothing is guarded. */
  enabled: boolean;
  /** True while leaving could lose a change (useSaveStatus `unsaved`: a pending save, or a change made offline). */
  pending: boolean;
  /** Saves right away (CanvasApp passes its existing persistCanvasStateNow). */
  onFlush: () => void;
}

/**
 * While a save is pending: asks the browser to confirm leaving the page (it shows its own generic text) and,
 * if the page is hidden anyway, starts the save immediately instead of waiting for the debounce.
 * Without a session token (logout, expired session) there is nothing to save, so it does nothing.
 */
export function useUnsavedChangesGuard({ enabled, pending, onFlush }: UseUnsavedChangesGuardOptions) {
  const onFlushRef = useRef(onFlush);
  useLayoutEffect(() => {
    onFlushRef.current = onFlush;
  });

  useEffect(() => {
    if (!enabled || !pending) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!getToken()) return;
      event.preventDefault();
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = "";
    };
    const handlePageHide = () => {
      if (getToken()) onFlushRef.current();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [enabled, pending]);
}
