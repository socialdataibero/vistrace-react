"use client";

import React from "react";
import { getNodeHeaderColor } from "@/lib/nodeColors";
import NodeInfoTooltip from "./NodeInfoTooltip";

interface Props {
  title: string;
  description?: string;
  nodeType: string;
  /** Numbered pill for steps made of several parts ("1. Agrupar por", "2. Resumir"). */
  step?: number;
  /** Short text on the right ("Opcional", "2 seleccionadas"). */
  meta?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Static intro of a step's configuration. Neutral surface with a thin bar in the step's identity color:
 * it is help content, so it deliberately does not look like an alert (no amber/yellow/red, no alert role).
 */
export default function NodeIntroHeader({ title, description, nodeType, step, meta, children }: Props) {
  return (
    <div
      className="flex-shrink-0 rounded-lg border border-l-[3px] border-slate-200 bg-surface-subtle px-3 py-2"
      style={{ borderLeftColor: getNodeHeaderColor(nodeType) }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {step !== undefined && (
            <span aria-hidden="true" className="rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {step}
            </span>
          )}
          <h3 className="text-[12px] font-semibold text-ink">
            {title}
          </h3>
          {description && <NodeInfoTooltip title={title} description={description} />}
        </div>
        {meta !== undefined && meta !== null && <span className="text-[10px] text-ink-muted">{meta}</span>}
      </div>
      {children}
    </div>
  );
}
