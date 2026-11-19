"use client";

/**
 * Local draft of one widget. The draft follows the committed state while nothing is pending; a change is
 * committed at once (`immediate`) or after a pause (`delay` ms), and `flush()` commits a pending change now
 * (Enter, blur, slider release). A pending change is also committed when the widget unmounts (view change,
 * collapsed step). Each gesture therefore commits once.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface Params<T> {
  committed: T;
  /** Stable text key of `committed`; the draft re-syncs when it changes and nothing is pending. */
  committedKey: string;
  onCommit: (value: T) => void;
  onPendingChange?: (pending: boolean) => void;
  /**
   * True when the draft holds input that cannot be stored (crossed range, invalid number…): it is then kept on
   * screen with its inline error instead of being replaced by the stored (inactive) value.
   */
  keepDraft?: (draft: T) => boolean;
  /**
   * True when `committed` is only the stored (canonical) form of `draft`, e.g. "San" for "San " or 1 for "1.0".
   * The draft then stays as typed after a pause commit, so typing on does not lose characters. Outside changes
   * (undo, «Quitar filtros») still replace it.
   */
  sameValue?: (draft: T, committed: T) => boolean;
}

export interface Draft<T> {
  draft: T;
  /** Updates the draft; commits now with `immediate`, else after `delay` ms (no commit when delay is null). */
  change: (next: T, options?: { immediate?: boolean; delay?: number | null }) => void;
  flush: () => void;
  /**
   * Hands over a pending change instead of committing it: returns the draft and clears the pending state (no
   * `onCommit`), or undefined when nothing is pending. The caller stores it together with another change, in
   * one update. The draft stays on screen as typed.
   */
  take: () => T | undefined;
  pending: boolean;
}

export function useDraft<T>({ committed, committedKey, onCommit, onPendingChange, keepDraft, sameValue }: Params<T>): Draft<T> {
  const [draft, setDraft] = useState<T>(committed);
  const [syncedKey, setSyncedKey] = useState(committedKey);
  const [pending, setPendingState] = useState(false);
  const pendingRef = useRef(false);
  const draftRef = useRef(draft);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommit);
  const onPendingRef = useRef(onPendingChange);

  useLayoutEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useLayoutEffect(() => {
    onCommitRef.current = onCommit;
    onPendingRef.current = onPendingChange;
  });

  // Follow the stored value while the person is not editing (adjusting state during render).
  if (syncedKey !== committedKey && !pending) {
    setSyncedKey(committedKey);
    if (!keepDraft?.(draft) && !sameValue?.(draft, committed)) {
      setDraft(committed);
    }
  }

  const setPending = useCallback((next: boolean) => {
    if (pendingRef.current === next) return;
    pendingRef.current = next;
    setPendingState(next);
    onPendingRef.current?.(next);
  }, []);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const commitNow = useCallback(() => {
    clearTimer();
    if (!pendingRef.current) return;
    setPending(false);
    onCommitRef.current(draftRef.current);
  }, [setPending]);

  const take = useCallback((): T | undefined => {
    clearTimer();
    if (!pendingRef.current) return undefined;
    setPending(false);
    return draftRef.current;
  }, [setPending]);

  const change = useCallback(
    (next: T, options?: { immediate?: boolean; delay?: number | null }) => {
      draftRef.current = next;
      setDraft(next);
      setPending(true);
      clearTimer();
      if (options?.immediate) {
        commitNow();
        return;
      }
      const delay = options?.delay;
      if (typeof delay === "number") {
        timerRef.current = setTimeout(commitNow, delay);
      }
    },
    [commitNow, setPending]
  );

  useEffect(
    () => () => {
      // Unmount: commit what is pending instead of losing it.
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = null;
      if (pendingRef.current) {
        pendingRef.current = false;
        onPendingRef.current?.(false);
        onCommitRef.current(draftRef.current);
      }
    },
    []
  );

  return { draft, change, flush: commitNow, take, pending };
}
