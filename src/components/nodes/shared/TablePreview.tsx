"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { LuArrowDownNarrowWide, LuArrowUpNarrowWide, LuChartColumnBig, LuCopy, LuEllipsisVertical } from "react-icons/lu";
import IconButton from "@/components/ui/IconButton";
import Tooltip from "@/components/ui/Tooltip";
import { useMenuKeyboard } from "@/hooks/useMenuKeyboard";
import { t, tp } from "@/i18n";
import { formatCompact, formatInteger, formatNumber } from "@/i18n/format";
import { getTablePreviewMinHeight, INITIAL_TABLE_VISIBLE_ROWS } from "@/lib/canvasLayout";
import { formatColumnCount, formatRowsSummary } from "@/lib/tablePreviewSummary";
import { QueryResult, ColumnInfo } from "@/types/nodes";

interface ColumnContextMenu {
  col: string;
  x: number;
  y: number;
}

interface Props {
  result: QueryResult;
  maxRows?: number;
  /** Called with just the column to toggle the direction, or with an explicit direction from the column menu. */
  onSort?: (column: string, direction?: "asc" | "desc") => void;
  sortColumn?: string;
  sortDirection?: "asc" | "desc";
  onCreateChart?: (column: string) => void;
  readOnly?: boolean;
  presentation?: boolean;
  fillAvailableHeight?: boolean;
  initialVisibleRows?: number;
}

function getColTypeIcon(type: string): { icon: string; cls: string } {
  if (/int|float|double|decimal|numeric|real|bigint/i.test(type)) return { icon: "#", cls: "col-type-badge col-type-num" };
  if (/date|timestamp|time/i.test(type)) return { icon: "📅", cls: "col-type-badge col-type-date" };
  if (/bool/i.test(type)) return { icon: "?", cls: "col-type-badge col-type-bool" };
  return { icon: "T", cls: "col-type-badge col-type-str" };
}

function isNumericType(type: string): boolean {
  return /int|float|double|decimal|numeric|real|bigint/i.test(type);
}

function isTextType(type: string): boolean {
  return /varchar|text|char|string|category/i.test(type) || (!isNumericType(type) && !/date|timestamp|time|bool/i.test(type));
}

function isDateType(type: string): boolean {
  return /date|timestamp|time/i.test(type);
}

/** Build mini sparkline: 10 bars from data distribution */
function buildSparkline(rows: Record<string, unknown>[], col: ColumnInfo): number[] {
  const vals = rows.map((r) => r[col.name]).filter((v) => v !== null && v !== undefined);
  if (vals.length === 0) return [];

  if (isNumericType(col.type)) {
    const nums = vals.map(Number).filter((n) => !isNaN(n));
    if (nums.length === 0) return [];
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    if (min === max) return new Array(10).fill(1);
    const bins = new Array(10).fill(0);
    nums.forEach((n) => {
      const idx = Math.min(9, Math.floor(((n - min) / (max - min)) * 10));
      bins[idx]++;
    });
    const peak = Math.max(...bins);
    return bins.map((b) => (peak > 0 ? b / peak : 0));
  }
  return [];
}

/** Get top categories and their proportions */
function buildCategorySummary(rows: Record<string, unknown>[], colName: string): { label: string; count: number; pct: number }[] {
  const counts: Record<string, number> = {};
  rows.forEach((r) => {
    const v = String(r[colName] ?? "∅");
    counts[v] = (counts[v] || 0) + 1;
  });
  const total = rows.length;
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, count]) => ({ label, count, pct: count / total }));
}

function countDistinctValues(rows: Record<string, unknown>[], colName: string) {
  return new Set(rows.map((row) => String(row[colName] ?? "∅"))).size;
}

function formatCompactCount(value: number) {
  return value >= 1000 ? formatCompact(value) : formatInteger(value);
}

function typeLabel(type: string): string {
  if (isNumericType(type)) return t("nodes.preview.typeLabel.number");
  if (isDateType(type)) return t("nodes.preview.typeLabel.date");
  if (/bool/i.test(type)) return t("nodes.preview.typeLabel.boolean");
  return t("nodes.preview.typeLabel.text");
}

export default function TablePreview({
  result,
  maxRows = 250,
  onSort,
  sortColumn,
  sortDirection,
  onCreateChart,
  readOnly = false,
  presentation = false,
  fillAvailableHeight = false,
  initialVisibleRows = INITIAL_TABLE_VISIBLE_ROWS,
}: Props) {
  const [colMenu, setColMenu] = useState<ColumnContextMenu | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  // Measures whether the rows or columns do not fit: only then does the area need a stop in the Tab order.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [result, maxRows, fillAvailableHeight, initialVisibleRows]);

  const closeMenu = useCallback(() => setColMenu(null), []);
  const onMenuKeyDown = useMenuKeyboard({
    open: colMenu !== null,
    menuRef,
    triggerRef: menuTriggerRef,
    onClose: closeMenu,
  });

  // Outside click closes the menu (Escape is handled by the menu itself).
  useEffect(() => {
    if (!colMenu) return;
    const handler = (event: PointerEvent) => {
      const target = event.target as Node;
      // The trigger toggles the menu itself in its click handler.
      if (menuRef.current?.contains(target) || menuTriggerRef.current?.contains(target)) return;
      setColMenu(null);
    };
    document.addEventListener("pointerdown", handler, true);
    return () => document.removeEventListener("pointerdown", handler, true);
  }, [colMenu]);

  if (!result || !result.columns || result.columns.length === 0) {
    return <div className="p-3 text-center text-xs text-ink-muted">{t("nodes.preview.noData")}</div>;
  }

  const previewRowLimit = fillAvailableHeight
    ? maxRows
    : Math.min(maxRows, initialVisibleRows);
  const rows = result.rows.slice(0, previewRowLimit);
  const initialPreviewHeight = getTablePreviewMinHeight(initialVisibleRows, !presentation);

  const formatValue = (val: unknown, colType: string): React.ReactNode => {
    if (val === null || val === undefined) {
      return (
        <span role="img" aria-label={t("nodes.preview.nullValue")} className="text-ink-subtle italic text-[10px]">∅</span>
      );
    }
    if (typeof val === "number") {
      if (Number.isInteger(val)) return formatInteger(val);
      return formatNumber(val, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (typeof val === "boolean") return val ? t("nodes.preview.trueValue") : t("nodes.preview.falseValue");
    if (val instanceof Date) return val.toISOString().split("T")[0];
    const s = String(val);
    const display = s.length > 30 ? s.slice(0, 28) + "…" : s;
    // Highlight text/category values
    if (isTextType(colType)) {
      return <span className="category-chip">{display}</span>;
    }
    return display;
  };

  const handleColRightClick = (e: React.MouseEvent, colName: string) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    menuTriggerRef.current = e.currentTarget.querySelector<HTMLElement>("[data-column-menu-trigger]");
    setColMenu({ col: colName, x: e.clientX, y: e.clientY });
  };

  // Keyboard equivalent of the right click: the Menu key or Shift+F10 on a column header.
  const handleColKeyDown = (e: React.KeyboardEvent<HTMLElement>, colName: string) => {
    if (readOnly) return;
    if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    menuTriggerRef.current = e.currentTarget;
    setColMenu({ col: colName, x: rect.left, y: rect.bottom });
  };

  // Opens the column menu from its own named button (pointer, Enter or Space).
  const handleColMenuButton = (e: React.MouseEvent<HTMLButtonElement>, colName: string) => {
    e.stopPropagation();
    if (colMenu?.col === colName) {
      setColMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    menuTriggerRef.current = e.currentTarget;
    setColMenu({ col: colName, x: rect.left, y: rect.bottom });
  };

  // After an item runs, focus goes back to the control that opened the menu, never to <body>.
  const closeMenuAndRestoreFocus = () => {
    closeMenu();
    menuTriggerRef.current?.focus({ preventScroll: true });
  };

  const shownRows = Math.min(rows.length, result.totalRows);
  const visibleRowsLabel = formatRowsSummary(shownRows, result.totalRows);
  const columnCountLabel = formatColumnCount(result.columns.length);

  return (
    <div
      className={`relative flex min-h-0 flex-col overflow-hidden ${
        fillAvailableHeight ? "h-full min-h-0 flex-1" : ""
      }`}
      style={
        fillAvailableHeight
          ? undefined
          : {
              height: initialPreviewHeight,
              maxHeight: initialPreviewHeight,
            }
      }
    >
      {/* Without sortable headers nothing inside takes focus: when the rows do not fit, the scrolling area itself must, or the keyboard cannot reach them. */}
      <div
        ref={scrollRef}
        className="subtle-scrollbar min-h-0 flex-1 overflow-auto"
        {...(onSort || !overflows ? {} : { tabIndex: 0, role: "region", "aria-label": t("nodes.preview.scrollRegion") })}
      >
        <table className="preview-table">
          <thead>
            <tr>
              {result.columns.map((col) => {
                const { icon, cls } = getColTypeIcon(col.type);
                const isSorted = sortColumn === col.name;
                const headerTop = (
                  <>
                    <span className={cls} aria-hidden="true">{icon}</span>
                    <span className="sr-only">{typeLabel(col.type)}: </span>
                    <span className="preview-header-name">{col.name}</span>
                    {isSorted && (
                      <span className="preview-header-sort" aria-hidden="true">{sortDirection === "asc" ? "↑" : "↓"}</span>
                    )}
                  </>
                );
                return (
                  <Tooltip key={col.name} label={col.name}>
                  <th
                    aria-sort={onSort ? (isSorted ? (sortDirection === "desc" ? "descending" : "ascending") : "none") : undefined}
                    onContextMenu={(e) => handleColRightClick(e, col.name)}
                    className={isSorted ? "sorted" : ""}
                  >
                    <div className="preview-header-top">
                      {onSort ? (
                        <button
                          type="button"
                          aria-label={t("nodes.preview.sortBy", { column: col.name })}
                          onClick={() => onSort(col.name)}
                          onKeyDown={(e) => handleColKeyDown(e, col.name)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-sm bg-transparent p-0 text-left"
                        >
                          {headerTop}
                        </button>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">{headerTop}</div>
                      )}
                      {!readOnly && (
                        <IconButton
                          data-column-menu-trigger=""
                          label={t("nodes.preview.columnActions", { column: col.name })}
                          icon={LuEllipsisVertical}
                          size="sm"
                          aria-haspopup="menu"
                          aria-expanded={colMenu?.col === col.name}
                          onClick={(e) => handleColMenuButton(e, col.name)}
                          className="flex-shrink-0"
                        />
                      )}
                    </div>
                    {!presentation && (
                      <div className="preview-header-bottom">
                        {isNumericType(col.type) ? (
                          <>
                            {(() => {
                              const bars = buildSparkline(rows, col);
                              const numericCount = rows.filter((row) => row[col.name] !== null && row[col.name] !== undefined).length;
                              return (
                                <>
                                  {bars.length > 0 ? (
                                    <div className="mini-sparkline mini-sparkline--header">
                                      {bars.map((h, i) => (
                                        <div
                                          key={i}
                                          className="bar"
                                          style={{ height: `${Math.max(4, h * 18)}px` }}
                                        />
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="preview-header-empty">—</div>
                                  )}
                                  <div className="preview-header-meta">{tp("nodes.preview.values", numericCount, { count: formatCompactCount(numericCount) })}</div>
                                </>
                              );
                            })()}
                          </>
                        ) : isTextType(col.type) ? (
                          <>
                            {(() => {
                              const cats = buildCategorySummary(rows, col.name);
                              const topN = cats.slice(0, 2);
                              const distinctCount = countDistinctValues(rows, col.name);
                              return (
                                <>
                                  <div className="preview-chip-row">
                                    {topN.map((c) => (
                                      <Tooltip key={c.label} label={`${c.label}: ${c.count}`}>
                                        <span className="preview-chip">
                                          <span aria-hidden="true">{c.label.slice(0, 14)}</span>
                                          <span className="sr-only">{`${c.label}: ${c.count}`}</span>
                                        </span>
                                      </Tooltip>
                                    ))}
                                    {distinctCount > topN.length && (
                                      <span className="preview-chip-more">+{distinctCount - topN.length}</span>
                                    )}
                                  </div>
                                  <div className="preview-header-meta">
                                    {tp("nodes.preview.categories", distinctCount, { count: formatCompactCount(distinctCount) })}
                                  </div>
                                </>
                              );
                            })()}
                          </>
                        ) : isDateType(col.type) ? (
                          <div className="preview-header-meta">{(() => { const n = rows.filter((row) => row[col.name]).length; return tp("nodes.preview.dates", n, { count: formatCompactCount(n) }); })()}</div>
                        ) : (
                          <div className="preview-header-meta">{(() => { const n = rows.filter((row) => row[col.name] !== null && row[col.name] !== undefined).length; return tp("nodes.preview.values", n, { count: formatCompactCount(n) }); })()}</div>
                        )}
                      </div>
                    )}
                  </th>
                  </Tooltip>
                );
              })}
            </tr>

          </thead>

          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {result.columns.map((col) => (
                  <td key={col.name}>
                    {formatValue(row[col.name], col.type)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <p
        className={`border-t border-slate-100 px-3 py-1.5 text-[10px] text-ink-muted ${
          presentation
            ? "bg-white text-right"
            : "flex items-center justify-between bg-surface-subtle"
        }`}
      >
        {presentation ? (
          <span>{visibleRowsLabel}</span>
        ) : (
          <>
            <span>{columnCountLabel}</span>
            <span>{visibleRowsLabel}</span>
          </>
        )}
      </p>

      {/* Column context menu */}
      {colMenu && !readOnly && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="menu"
          tabIndex={-1}
          aria-label={t("nodes.preview.columnMenu", { column: colMenu.col })}
          className="context-menu fixed z-[var(--vt-z-popover)]"
          style={{ left: colMenu.x, top: colMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={onMenuKeyDown}
        >
          {onSort && (
            <>
              <MenuItem icon={LuArrowUpNarrowWide} label={t("nodes.preview.sortAsc")} onSelect={() => { onSort(colMenu.col, "asc"); closeMenuAndRestoreFocus(); }} />
              <MenuItem icon={LuArrowDownNarrowWide} label={t("nodes.preview.sortDesc")} onSelect={() => { onSort(colMenu.col, "desc"); closeMenuAndRestoreFocus(); }} />
              <div role="separator" className="context-menu-separator" />
            </>
          )}
          {onCreateChart && (
            <MenuItem icon={LuChartColumnBig} label={t("nodes.preview.createChart")} onSelect={() => { onCreateChart(colMenu.col); closeMenuAndRestoreFocus(); }} />
          )}
          <MenuItem
            icon={LuCopy}
            label={t("nodes.preview.copyColumnName")}
            onSelect={() => {
              void navigator.clipboard?.writeText(colMenu.col);
              closeMenuAndRestoreFocus();
            }}
          />
        </div>,
        document.body
      )}
    </div>
  );
}

function MenuItem({ icon: Icon, label, onSelect }: { icon: React.ComponentType<{ className?: string }>; label: string; onSelect: () => void }) {
  return (
    <button type="button" role="menuitem" tabIndex={-1} className="context-menu-item" onClick={onSelect}>
      <Icon className="h-4 w-4 flex-shrink-0" />
      {label}
    </button>
  );
}
