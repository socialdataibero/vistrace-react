"use client";

import { useId, useRef, useState } from "react";
import ModalShell from "@/components/ui/ModalShell";
import { t } from "@/i18n";
import { openHelp } from "@/lib/helpState";

/** Device-level preference. Must not start with `vistrace-` / `vizcanvas-`: `clearUserStorage` wipes those at logout. */
export const WELCOME_DISMISSED_KEY = "vt-ui:welcome-dismissed:v1";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(WELCOME_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDismissed() {
  try {
    window.localStorage.setItem(WELCOME_DISMISSED_KEY, "1");
  } catch {
    // Storage unavailable (private window, blocked data): the welcome just shows again next time.
  }
}

/** First-run welcome. Mount it only when it may be shown; it decides by itself whether to appear. */
export default function WelcomeDialog() {
  const uid = useId();
  const titleId = `${uid}-title`;
  const bodyId = `${uid}-body`;
  const startRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(() => typeof window !== "undefined" && !readDismissed());
  const [dontShowAgain, setDontShowAgain] = useState(true);

  const finish = (showGuide: boolean) => {
    if (dontShowAgain) writeDismissed();
    setOpen(false);
    if (showGuide) openHelp("primeros-pasos");
  };

  return (
    <ModalShell
      open={open}
      onClose={() => finish(false)}
      labelledBy={titleId}
      describedBy={bodyId}
      initialFocusRef={startRef}
      className="w-full max-w-md"
    >
      <div className="px-6 pb-2 pt-6">
        <h2 id={titleId} className="m-0 text-lg font-semibold text-ink">
          {t("help.welcome.title")}
        </h2>
        <div id={bodyId} className="mt-3 space-y-2 text-sm text-ink-secondary">
          <p className="m-0">{t("help.welcome.line1")}</p>
          <p className="m-0">{t("help.welcome.line2")}</p>
          <p className="m-0">{t("help.welcome.line3")}</p>
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(event) => setDontShowAgain(event.target.checked)}
            className="h-4 w-4 accent-accent-strong"
          />
          {t("help.welcome.dontShowAgain")}
        </label>
      </div>
      <div className="flex flex-wrap justify-end gap-2 px-6 pb-6 pt-3">
        <button
          type="button"
          onClick={() => finish(true)}
          className="rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-slate-50"
        >
          {t("help.welcome.seeGuide")}
        </button>
        <button
          ref={startRef}
          type="button"
          onClick={() => finish(false)}
          className="rounded-lg bg-accent-strong px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong-hover"
        >
          {t("help.welcome.start")}
        </button>
      </div>
    </ModalShell>
  );
}
