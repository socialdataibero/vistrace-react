"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { FiPlay } from "react-icons/fi";
import { t } from "@/i18n";

// The card that holds the chart code: a header with the title and a link-style «Ejecutar», and the editor under it.
// Shared by the «Código» tab of «Crear gráfica» and the left side of «Crear gráfica desde código».

interface Props {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  onBlur?: () => void;
  /** Shown right after the title; only «Crear gráfica desde código» passes it. */
  titleAddon?: React.ReactNode;
}

const MIN_EDITOR_HEIGHT = 260;

export default function ChartCodeCard({ value, onChange, onRun, onBlur, titleAddon }: Props) {
  const editorRef = useRef<HTMLTextAreaElement>(null);

  // The editor grows with its content (never below the minimum) and never scrolls vertically by itself; long lines
  // scroll horizontally instead of wrapping. Shrinking it to measure makes the scrolling ancestors clamp their
  // position, so their offsets are put back afterwards.
  const syncHeight = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const scrolled: Array<[HTMLElement, number]> = [];
    for (let el = editor.parentElement; el; el = el.parentElement) {
      if (el.scrollTop > 0) scrolled.push([el, el.scrollTop]);
    }
    editor.style.height = `${MIN_EDITOR_HEIGHT}px`;
    // scrollHeight leaves out a classic horizontal scrollbar, which sits inside the box and would cover the last line.
    const scrollbar = editor.offsetHeight - editor.clientHeight;
    editor.style.height = `${Math.max(MIN_EDITOR_HEIGHT, editor.scrollHeight + scrollbar)}px`;
    for (const [el, top] of scrolled) el.scrollTop = top;
  }, []);

  useEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  // The horizontal scrollbar appears or disappears when the editor's width changes (for example while its column is
  // still opening), and that changes the height the text needs.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || typeof ResizeObserver === "undefined") return;
    let lastWidth = editor.clientWidth;
    const observer = new ResizeObserver(() => {
      if (editor.clientWidth === lastWidth) return;
      lastWidth = editor.clientWidth;
      syncHeight();
    });
    observer.observe(editor);
    return () => observer.disconnect();
  }, [syncHeight]);

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2">
        {titleAddon ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <div className="text-[11px] font-medium text-ink-muted">{t("charts.code.heading")}</div>
            {titleAddon}
          </div>
        ) : (
          <div className="text-[11px] font-medium text-ink-muted">{t("charts.code.heading")}</div>
        )}
        <button type="button" onClick={onRun} className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 transition-colors hover:text-sky-800">{t("charts.code.run")} <FiPlay className="h-3 w-3" aria-hidden="true" /></button>
      </div>
      <textarea ref={editorRef} aria-label={t("charts.code.editorLabel")} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); onRun(); } }} spellCheck={false} wrap="off" className="subtle-scrollbar min-h-[260px] w-full resize-none overflow-x-auto overflow-y-hidden whitespace-pre bg-white px-3 py-3 font-mono text-[11px] leading-5 text-ink-secondary" />
    </div>
  );
}
