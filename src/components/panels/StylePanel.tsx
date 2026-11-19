"use client";

import React from "react";
import { LuPalette, LuX } from "react-icons/lu";
import { useUIStore } from "@/stores/uiStore";
import { t } from "@/i18n";
import IconButton from "@/components/ui/IconButton";

export default function StylePanel() {
  const toggleStylePanel = useUIStore((s) => s.toggleStylePanel);

  return (
    <section aria-labelledby="vt-style-heading" className="panel w-56">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <h2 id="vt-style-heading" className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          {t("sidebar.style.heading")}
        </h2>
        <IconButton label={t("sidebar.style.close")} size="sm" icon={LuX} onClick={toggleStylePanel} />
      </div>
      <div className="flex flex-col items-center justify-center gap-2 p-3 py-8 text-center">
        <LuPalette className="h-8 w-8 text-ink-subtle" />
        <p className="text-xs text-ink-muted">{t("sidebar.style.soon")}</p>
        <p className="text-[10px] text-ink-subtle">{t("sidebar.style.hint")}</p>
      </div>
    </section>
  );
}
