"use client";

import React, { useId, useRef, useState } from "react";
import { LuCircleHelp } from "react-icons/lu";
import ModalShell from "@/components/ui/ModalShell";
import { t } from "@/i18n";

/** The «Estructura» help of «Crear gráfica desde código». false = the step ships without it (owner's choice). */
export const SHOW_CODE_STRUCTURE_HELP = true;

export default function CodeStructureHelp() {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      {/* A text link with the look of «Ejecutar» in the same column; its name is its visible text. */}
      <button ref={buttonRef} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-link-run-ink transition-colors hover:text-link-run-ink-hover">
        <LuCircleHelp className="h-3 w-3" aria-hidden="true" />{t("charts.codeStep.help.button")}
      </button>
      <ModalShell open={open} onClose={() => setOpen(false)} labelledBy={titleId} returnFocusRef={buttonRef} className="w-full max-w-lg">
        <div className="space-y-3 p-5 text-[12px] leading-relaxed text-ink-secondary">
          <h2 id={titleId} className="text-sm font-semibold text-ink">{t("charts.codeStep.help.title")}</h2>
          <p>{t("charts.codeStep.help.intro")}</p>
          <pre className="whitespace-pre-wrap break-words rounded-md border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-[11px] text-ink-secondary">{t("charts.codeStep.help.template")}</pre>
          <ul className="list-disc space-y-1 pl-4">
            <li>{t("charts.codeStep.help.ruleFilas")}</li>
            <li>{t("charts.codeStep.help.rulePlot")}</li>
            <li>{t("charts.codeStep.help.ruleOrder")}</li>
            <li>{t("charts.codeStep.help.ruleData")}</li>
            <li>{t("charts.codeStep.help.ruleInput")}</li>
          </ul>
          <div className="flex justify-end">
            <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-gray-200 px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-gray-50">{t("common.actions.close")}</button>
          </div>
        </div>
      </ModalShell>
    </>
  );
}
