"use client";

import { useId } from "react";
import { t } from "@/i18n";
import { openHelp } from "@/lib/helpState";

interface EmptyCanvasHintProps {
  onOpenData: () => void;
  onAddSource: () => void;
  dataPanelOpen: boolean;
}

/**
 * Non-modal card centered over an empty page. Only the card takes pointer events, so panning, zooming and
 * the canvas context menu keep working around it.
 */
export default function EmptyCanvasHint({ onOpenData, onAddSource, dataPanelOpen }: EmptyCanvasHintProps) {
  const titleId = useId();
  return (
    <div
      className="pointer-events-none absolute inset-y-0 right-0 z-[var(--vt-z-node)] flex items-center justify-center p-4"
      style={{ left: "var(--vt-sidebar-w, 0px)" }}
    >
      <section
        aria-labelledby={titleId}
        className="pointer-events-auto w-full max-w-sm rounded-xl border border-slate-200 bg-surface p-5 text-center shadow-lg"
      >
        <h2 id={titleId} className="m-0 text-base font-semibold text-ink">
          {t("help.emptyHint.title")}
        </h2>
        <p className="mb-4 mt-1.5 text-sm text-ink-secondary">{t("help.emptyHint.body")}</p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onAddSource}
            className="rounded-lg bg-accent-strong px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong-hover"
          >
            {t("help.emptyHint.addSource")}
          </button>
          {!dataPanelOpen && (
            <button
              type="button"
              onClick={onOpenData}
              className="rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-slate-50"
            >
              {t("help.emptyHint.openData")}
            </button>
          )}
          <button
            type="button"
            onClick={() => openHelp("primeros-pasos")}
            className="rounded-lg px-4 py-2 text-sm font-medium text-accent-ink underline-offset-2 hover:underline"
          >
            {t("help.emptyHint.seeGuide")}
          </button>
        </div>
      </section>
    </div>
  );
}
