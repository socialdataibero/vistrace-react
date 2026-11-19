"use client";

import React from "react";
import Tooltip from "@/components/ui/Tooltip";
import { t } from "@/i18n";

interface Props {
  title: string;
  description: string;
}

/** The "?" next to a step's intro title: opens on hover and keyboard focus, closes with Escape. */
export default function NodeInfoTooltip({ title, description }: Props) {
  return (
    <Tooltip label={description} mode="description" placement="right">
      <button
        type="button"
        aria-label={t("nodes.info.label", { title })}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border-strong bg-white text-[11px] font-semibold text-ink-muted transition hover:bg-slate-100 hover:text-ink"
      >
        <span aria-hidden="true">?</span>
      </button>
    </Tooltip>
  );
}
