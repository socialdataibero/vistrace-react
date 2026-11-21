"use client";

// The frame of every chart (catalog and code, editor and presentation): title, subtitle, the chart, description
// and the row-limit note. Every text is React text; colours are ink tokens only.
import React, { useId } from "react";

interface ChartFrameProps {
  variant: "editor" | "presentation";
  /** Omit when the frame must not draw it. */
  title?: string;
  subtitle?: string;
  description?: string;
  /** id given to the description element. */
  descriptionId: string;
  /** The row-limit note. */
  note?: string;
  /** Warnings and the chart area. */
  children: React.ReactNode;
}

const CLASSES = {
  editor: {
    title: "text-[13px] font-semibold leading-snug text-ink",
    subtitle: "text-[11px] leading-snug text-ink-muted",
    description: "text-[11px] leading-relaxed text-ink-muted",
    note: "text-[10px] leading-snug text-warning-ink",
  },
  presentation: {
    title: "text-base font-semibold leading-snug text-ink",
    subtitle: "text-[13.5px] leading-snug text-ink-muted",
    description: "text-[12.5px] leading-relaxed text-ink-muted",
    note: "text-[11px] leading-snug text-warning-ink",
  },
} as const;

export default function ChartFrame({ variant, title, subtitle, description, descriptionId, note, children }: ChartFrameProps) {
  const titleId = `vt-chart-frame-title-${useId().replace(/:/g, "")}`;
  const classes = CLASSES[variant];
  const gap = variant === "presentation" ? "gap-2" : "gap-1.5";
  return (
    <figure aria-labelledby={title ? titleId : undefined} className={`m-0 flex h-full min-h-0 min-w-0 flex-col ${gap}`}>
      {title && <p id={titleId} className={`px-1 ${classes.title}`}>{title}</p>}
      {subtitle && <p className={`px-1 ${classes.subtitle}`}>{subtitle}</p>}
      <div className="flex min-h-0 flex-1 flex-col gap-2">{children}</div>
      {description && <figcaption id={descriptionId} className={`px-1 ${classes.description}`}>{description}</figcaption>}
      {note && <p className={`px-1 ${classes.note}`}>{note}</p>}
    </figure>
  );
}
