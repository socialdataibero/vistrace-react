import { useEffect } from "react";

const APP_NAME = "vistrace";

/** Keeps the browser tab title specific to what is on screen, e.g. "Brecha escolar · vistrace" (SDI-139 a11y #4). */
export function documentTitle(subject: string | null | undefined): string {
  const clean = subject?.trim();
  return clean ? `${clean} · ${APP_NAME}` : APP_NAME;
}

export function useDocumentTitle(subject: string | null | undefined): void {
  useEffect(() => {
    const wanted = documentTitle(subject);
    const apply = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    apply();
    // Next re-inserts the static metadata <title> after hydration; put the specific title back when that happens.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [subject]);
}
