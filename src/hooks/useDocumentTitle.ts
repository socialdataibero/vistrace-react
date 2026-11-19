"use client";

import { useEffect } from "react";
import { formatDocumentTitle } from "@/i18n/display";

/** Sets the browser tab title to "<title> — vistrace" and restores the previous one on unmount. */
export function useDocumentTitle(title?: string | null) {
  const value = formatDocumentTitle(title);
  useEffect(() => {
    const previous = document.title;
    document.title = value;
    return () => {
      document.title = previous;
    };
  }, [value]);
}
