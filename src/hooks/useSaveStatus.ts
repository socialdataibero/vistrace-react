"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Same debounce as the autosave effect in CanvasApp. */
export const AUTOSAVE_DEBOUNCE_MS = 1500;
/** Extra time for the request itself before the indicator goes back to "Guardado automático activado". */
export const AUTOSAVE_GRACE_MS = 1000;

export type SaveStatus = "pending" | "idle" | "offline";

interface UseSaveStatusOptions {
  /** True once the analysis is hydrated and it is not the guest view (the autosave runs only then). */
  enabled: boolean;
  /**
   * The value whose identity triggers the autosave (CanvasApp passes `buildRemoteSaveState`). The real save
   * result is not observable from here, so the status never claims that a change reached the server.
   */
  trigger: unknown;
  /** Called once when the connection comes back (CanvasApp passes its existing persistCanvasStateNow). */
  onReconnect?: () => void;
}

export interface SaveStatusState {
  status: SaveStatus;
  /** True while leaving the page could lose a change: a save is pending, or a change was made while offline. */
  unsaved: boolean;
  /** True after the connection came back during this session (for a one-time announcement). */
  reconnected: boolean;
}

function readOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/**
 * Approximate save status: "pending" from a change until the debounce plus a short grace have passed, and
 * "offline" while the browser reports no connection (the autosave cannot reach the server then).
 * A change whose save window was still open when the connection dropped counts as made offline. After the
 * connection returns, the single immediate save gets one full window before leaving stops being guarded.
 */
export function useSaveStatus({ enabled, trigger, onReconnect }: UseSaveStatusOptions): SaveStatusState {
  const [pending, setPending] = useState(false);
  const [reconnectPending, setReconnectPending] = useState(false);
  const [online, setOnline] = useState(readOnline);
  const [changedOffline, setChangedOffline] = useState(false);
  const [reconnected, setReconnected] = useState(false);
  const skipNextRef = useRef(true);
  const onlineRef = useRef(online);
  const enabledRef = useRef(enabled);
  const onReconnectRef = useRef(onReconnect);
  /** Mirrors "a save window is open" (a change or the save after reconnecting) for the event handlers. */
  const windowOpenRef = useRef(false);
  const changedOfflineRef = useRef(false);
  useLayoutEffect(() => {
    onReconnectRef.current = onReconnect;
    enabledRef.current = enabled;
    windowOpenRef.current = pending || reconnectPending;
    changedOfflineRef.current = changedOffline;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    let reconnectTimeout: ReturnType<typeof setTimeout> | undefined;
    const handleOnline = () => {
      if (onlineRef.current) return;
      onlineRef.current = true;
      setOnline(true);
      setReconnected(true);
      if (!enabledRef.current) {
        setChangedOffline(false);
        return;
      }
      const hadUnsaved = changedOfflineRef.current || windowOpenRef.current;
      onReconnectRef.current?.();
      if (!hadUnsaved) return;
      // The save just started is not observable: keep leaving guarded for one full save window.
      windowOpenRef.current = true;
      setReconnectPending(true);
      setChangedOffline(false);
      clearTimeout(reconnectTimeout);
      reconnectTimeout = setTimeout(() => setReconnectPending(false), AUTOSAVE_DEBOUNCE_MS + AUTOSAVE_GRACE_MS);
    };
    const handleOffline = () => {
      if (!onlineRef.current) return;
      onlineRef.current = false;
      setOnline(false);
      // A change still inside its save window may not have reached the server.
      if (windowOpenRef.current) {
        changedOfflineRef.current = true;
        setChangedOffline(true);
      }
      clearTimeout(reconnectTimeout);
      setReconnectPending(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      clearTimeout(reconnectTimeout);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      skipNextRef.current = true;
      return;
    }
    // The first run after hydration is the loaded state itself, not a change.
    if (skipNextRef.current) {
      skipNextRef.current = false;
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the status mirrors the autosave timer started by the same change.
    setPending(true);
    windowOpenRef.current = true;
    if (!onlineRef.current) {
      changedOfflineRef.current = true;
      setChangedOffline(true);
    }
    const timeout = setTimeout(() => setPending(false), AUTOSAVE_DEBOUNCE_MS + AUTOSAVE_GRACE_MS);
    return () => clearTimeout(timeout);
  }, [enabled, trigger]);

  if (!enabled) return { status: "idle", unsaved: false, reconnected: false };
  if (!online) return { status: "offline", unsaved: pending || changedOffline, reconnected: false };
  const saving = pending || reconnectPending;
  return { status: saving ? "pending" : "idle", unsaved: saving, reconnected };
}
