"use client";

import React from "react";
import { t } from "@/i18n";
import ChartCodeCard from "./ChartCodeCard";

// Content of the «Código» tabpanel (the tabpanel itself stays in ChartNode): the editor, or the reason there is none.

export type ChartCodePanelView =
  | { kind: "editor"; value: string; onChange: (v: string) => void; onRun: () => void; onRestore?: () => void }
  | { kind: "message"; text: string }
  | { kind: "not-convertible" };

export default function ChartCodePanel({ view }: { view: ChartCodePanelView }): React.ReactElement {
  if (view.kind === "message") {
    return <p className="text-[11px] text-ink-muted">{view.text}</p>;
  }
  if (view.kind === "not-convertible") {
    return (
      <>
        <p className="text-[11px] text-ink-muted">{t("charts.code.notConvertible")}</p>
        <p className="text-[11px] text-ink-muted">{t("charts.code.notConvertibleHint")}</p>
      </>
    );
  }
  return (
    <>
      <ChartCodeCard value={view.value} onChange={view.onChange} onRun={view.onRun} />
      {view.onRestore && (
        <button type="button" onClick={view.onRestore} className="text-[11px] text-accent-ink hover:underline">
          {t("charts.code.restoreSaved")}
        </button>
      )}
    </>
  );
}
