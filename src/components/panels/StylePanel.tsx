"use client";

import React, { useEffect, useId, useState } from "react";
import { LuContrast, LuPalette, LuX } from "react-icons/lu";
import { useUIStore } from "@/stores/uiStore";
import { t } from "@/i18n";
import IconButton from "@/components/ui/IconButton";
import { applyUiTheme, currentUiTheme, storeUiTheme, subscribeUiTheme } from "@/lib/uiTheme";

/** «Apariencia»: the greyscale switch (a preference of this device; other open tabs follow it). */
function ThemeSection() {
  // The panel only mounts after the «Estilo» button is pressed (never on the server), so <html> can be read here.
  const [mono, setMono] = useState(() => currentUiTheme() === "mono");
  const hintId = useId();

  useEffect(() => subscribeUiTheme((theme) => setMono(theme === "mono")), []);

  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const theme = event.target.checked ? "mono" : "color";
    applyUiTheme(theme);
    storeUiTheme(theme);
    setMono(theme === "mono");
  };

  return (
    <div className="flex flex-col gap-2 border-b border-slate-200 px-3 py-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
        <LuContrast className="h-3.5 w-3.5" aria-hidden="true" focusable="false" />
        {t("sidebar.style.theme.heading")}
      </h3>
      <label className="flex items-center gap-2 text-xs text-ink">
        <input
          type="checkbox"
          className="h-4 w-4 accent-accent-strong"
          checked={mono}
          onChange={onChange}
          aria-describedby={hintId}
        />
        {t("sidebar.style.theme.mono")}
      </label>
      <p id={hintId} className="text-[11px] text-ink-subtle">
        {t("sidebar.style.theme.monoHint")}
      </p>
    </div>
  );
}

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
      <ThemeSection />
      <div className="flex flex-col items-center justify-center gap-2 p-3 py-8 text-center">
        <LuPalette className="h-8 w-8 text-ink-subtle" />
        <p className="text-xs text-ink-muted">{t("sidebar.style.soon")}</p>
        <p className="text-[10px] text-ink-subtle">{t("sidebar.style.hint")}</p>
      </div>
    </section>
  );
}
