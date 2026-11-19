"use client";

import { useEffect, useState } from "react";
import { formatDocumentTitle } from "@/i18n/display";

/**
 * Every mounted `useDocumentTitle` owns one entry, keyed by the order of its first render (parents render
 * before their children, later mounts render later), so the innermost / most recently mounted title wins.
 * While at least one entry exists, a MutationObserver on <head> re-applies the winning title whenever
 * something else (Next's metadata <title>, a script) overwrites it. When the last entry goes away the title
 * that was there before the first one is restored.
 */
const titles = new Map<number, string>();
let sequence = 0;
let titleBeforeFirst: string | null = null;
let observer: MutationObserver | null = null;

/** Re-applications triggered by the observer since the last task; stops a ping-pong with another writer. */
const MAX_REAPPLY_PER_TASK = 10;
let reapplyCount = 0;

function topTitle(): string | undefined {
  let topOrder = -Infinity;
  let value: string | undefined;
  for (const [order, title] of titles) {
    if (order > topOrder) {
      topOrder = order;
      value = title;
    }
  }
  return value;
}

function apply() {
  const value = topTitle();
  if (value !== undefined && document.title !== value) document.title = value;
}

function reapplyAfterOverwrite() {
  const value = topTitle();
  if (value === undefined || document.title === value) return;
  if (reapplyCount === 0) setTimeout(() => (reapplyCount = 0), 0);
  reapplyCount += 1;
  if (reapplyCount > MAX_REAPPLY_PER_TASK) return;
  document.title = value;
}

function sync() {
  if (titles.size === 0) {
    observer?.disconnect();
    observer = null;
    if (titleBeforeFirst !== null) document.title = titleBeforeFirst;
    titleBeforeFirst = null;
    return;
  }
  if (titleBeforeFirst === null) titleBeforeFirst = document.title;
  apply();
  if (!observer && typeof MutationObserver !== "undefined" && document.head) {
    observer = new MutationObserver(reapplyAfterOverwrite);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  }
}

/** Sets the browser tab title to "<title> — vistrace" while mounted and keeps it there; see above. */
export function useDocumentTitle(title?: string | null) {
  const value = formatDocumentTitle(title);
  const [order] = useState(() => ++sequence);

  useEffect(
    () => () => {
      titles.delete(order);
      sync();
    },
    [order],
  );

  useEffect(() => {
    titles.set(order, value);
    sync();
  }, [order, value]);
}
