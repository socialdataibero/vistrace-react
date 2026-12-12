"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { LuArrowDown, LuArrowUp, LuCopy, LuEllipsis, LuListChecks, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import { t, tp } from "@/i18n";
import { displayPageName } from "@/i18n/display";
import { canvasStoreApi, useCanvasStore } from "@/stores/canvasStore";
import { dagStoreApi } from "@/stores/dagStore";
import type { ContextMenuItem } from "@/lib/contextMenu";
import type { CanvasPage } from "@/types/canvas";
import { cn } from "@/lib/utils";
import ContextMenu from "@/components/ui/ContextMenu";
import Dialog from "@/components/ui/Dialog";
import IconButton from "@/components/ui/IconButton";

interface PagesPanelProps {
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDeletePages: (pageIds: string[]) => void;
  /** Returns the id of the new page when it can (CanvasApp does). */
  onDuplicatePage: (pageId: string) => string | void;
  className?: string;
}

/** Above this many pages a search field is shown. */
const SEARCH_THRESHOLD = 8;
const MENU_WIDTH = 220;

interface MenuState {
  pageId: string;
  items: ContextMenuItem[];
  top: number;
  left: number;
}

export default function PagesPanel({
  onSelectPage,
  onAddPage,
  onRenamePage,
  onDeletePages,
  onDuplicatePage,
  className,
}: PagesPanelProps) {
  const id = useId();
  const headingId = `${id}-heading`;
  const listId = `${id}-list`;
  const addHintId = `${id}-add-hint`;
  const pages = useCanvasStore((s) => s.pages);
  const currentPageId = useCanvasStore((s) => s.currentPageId);

  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const listRef = useRef<HTMLUListElement>(null);
  const menuTriggerRef = useRef<HTMLElement | null>(null);
  const focusAfterRef = useRef<string | null>(null);

  const pageIds = new Set(pages.map((page) => page.id));
  const selectedIds = selected.filter((pageId) => pageIds.has(pageId));
  const menuPage = menu ? pages.find((page) => page.id === menu.pageId) : undefined;
  const normalizedQuery = query.trim().toLocaleLowerCase("es-MX");
  const showSearch = pages.length > SEARCH_THRESHOLD;
  const visiblePages =
    showSearch && normalizedQuery
      ? pages.filter((page) => displayPageName(page.name).toLocaleLowerCase("es-MX").includes(normalizedQuery))
      : pages;

  const focusRow = (pageId: string) => findRow(listRef.current, pageId)?.focus();

  // Focus a row after it was renamed, moved or the page list changed.
  useEffect(() => {
    const pageId = focusAfterRef.current;
    if (!pageId) return;
    focusAfterRef.current = null;
    focusRow(pageId);
  });

  useEffect(() => {
    // Scroll the list by hand: scrollIntoView makes Chromium start the next Tab from that row, so the first
    // Tab skipped «Ir al lienzo».
    const list = listRef.current;
    const row = findRow(list, currentPageId);
    if (!list || !row) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < listRect.top) list.scrollTop -= listRect.top - rowRect.top;
    else if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom;
  }, [currentPageId, pages.length]);

  useEffect(() => {
    if (!menu) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-pages-menu]")) return;
      setMenu(null);
    };
    window.addEventListener("pointerdown", handlePointerDown, true);
    return () => window.removeEventListener("pointerdown", handlePointerDown, true);
  }, [menu]);

  /** Built when the menu opens (an event), so the actions always match the page order at that moment. */
  const buildMenuItems = (menuPage: CanvasPage): ContextMenuItem[] => {
    const index = pages.findIndex((page) => page.id === menuPage.id);
    const items: ContextMenuItem[] = [
      { type: "item", label: t("shell.pages.rename"), icon: LuPencil, shortcut: "F2", onSelect: () => startRename(menuPage.id) },
      {
        type: "item",
        label: t("shell.pages.duplicate"),
        icon: LuCopy,
        onSelect: () => {
          closeMenu();
          const newPageId = onDuplicatePage(menuPage.id) || canvasStoreApi.getState().currentPageId;
          const copy = canvasStoreApi.getState().pages.find((page) => page.id === newPageId);
          // The menu item unmounts: focus the new page's row (or this one) instead of letting it fall to <body>.
          focusAfterRef.current = copy ? copy.id : menuPage.id;
          if (copy) setAnnouncement(t("shell.pages.duplicated", { name: displayPageName(copy.name) }));
        },
      },
    ];
    if (index > 0) {
      items.push({
        type: "item",
        label: t("shell.pages.moveUp"),
        icon: LuArrowUp,
        shortcut: "Alt+↑",
        onSelect: () => {
          closeMenu();
          movePage(menuPage.id, -1);
        },
      });
    }
    if (index < pages.length - 1) {
      items.push({
        type: "item",
        label: t("shell.pages.moveDown"),
        icon: LuArrowDown,
        shortcut: "Alt+↓",
        onSelect: () => {
          closeMenu();
          movePage(menuPage.id, 1);
        },
      });
    }
    if (pages.length > 1) {
      items.push(
        { type: "separator" },
        {
          type: "item",
          label: t("shell.pages.delete"),
          icon: LuTrash2,
          shortcut: "Supr",
          danger: true,
          onSelect: () => {
            closeMenu();
            menuTriggerRef.current?.focus({ preventScroll: true });
            requestDelete([menuPage.id]);
          },
        },
      );
    }
    return items;
  };

  const openMenu = (pageId: string, anchor: HTMLElement, point?: { x: number; y: number }) => {
    const rect = anchor.getBoundingClientRect();
    const x = point?.x ?? rect.left;
    const y = point?.y ?? rect.bottom + 4;
    menuTriggerRef.current = anchor;
    const page = pages.find((entry) => entry.id === pageId);
    if (!page) return;
    setMenu({
      pageId,
      items: buildMenuItems(page),
      top: Math.max(8, Math.min(y, window.innerHeight - 260)),
      left: Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8)),
    });
  };

  const closeMenu = () => setMenu(null);

  /** The menu is fixed on the page: when its list scrolls it would be left far from its button, so it closes. */
  const handleListScroll = () => {
    if (!menu) return;
    const active = document.activeElement;
    const lost = !active || active === document.body || Boolean(active.closest("[data-pages-menu]"));
    setMenu(null);
    const trigger = menuTriggerRef.current;
    if (lost && trigger?.isConnected) trigger.focus({ preventScroll: true });
  };

  const movePage = (pageId: string, delta: -1 | 1) => {
    const from = pages.findIndex((page) => page.id === pageId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= pages.length) return;
    const next = [...pages];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    canvasStoreApi.getState().reorderPages(next.map((page, order) => ({ ...page, order })));
    focusAfterRef.current = pageId;
    setAnnouncement(
      t("shell.pages.moved", { name: displayPageName(moved.name), position: to + 1, total: pages.length }),
    );
  };

  const requestDelete = (ids: string[]) => {
    const valid = ids.filter((pageId) => pageIds.has(pageId));
    if (valid.length === 0 || valid.length >= pages.length) return;
    setPendingDelete(valid);
  };

  const startRename = (pageId: string) => {
    closeMenu();
    setEditingId(pageId);
  };

  const finishRename = (page: CanvasPage, value: string, save: boolean) => {
    const next = value.trim();
    if (save && next && next !== displayPageName(page.name)) onRenamePage(page.id, next);
    focusAfterRef.current = page.id;
    setEditingId(null);
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLButtonElement>, page: CanvasPage, index: number) => {
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.key === "F2") {
      handled();
      startRename(page.id);
    } else if ((event.key === "Delete" || event.key === "Backspace") && !event.altKey) {
      handled();
      requestDelete([page.id]);
    } else if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      handled();
      movePage(page.id, event.key === "ArrowUp" ? -1 : 1);
    } else if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
      handled();
      openMenu(page.id, event.currentTarget);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const target = visiblePages[index + (event.key === "ArrowUp" ? -1 : 1)];
      if (target) {
        handled();
        focusRow(target.id);
      }
    }
  };

  const deleteTargets = (pendingDelete ?? []).map((pageId) => pages.find((page) => page.id === pageId)).filter(Boolean) as CanvasPage[];
  const deleteStepCount = (() => {
    if (deleteTargets.length === 0) return 0;
    const targetIds = new Set(deleteTargets.map((page) => page.id));
    return Object.values(dagStoreApi.getState().nodes).filter((node) => targetIds.has(node.pageId)).length;
  })();
  const deleteMessage =
    deleteTargets.length === 1
      ? t("shell.pages.deleteMessageOne", {
          name: displayPageName(deleteTargets[0].name),
          steps: tp("common.counts.steps", deleteStepCount),
        })
      : t("shell.pages.deleteMessageMany", {
          count: deleteTargets.length,
          steps: tp("common.counts.steps", deleteStepCount),
        });
  const deleteHasIbero = deleteTargets.some((page) => Boolean(page.iberoAnalysisId));
  const canDeleteSelected = selectedIds.length > 0 && selectedIds.length < pages.length;

  return (
    <nav aria-labelledby={headingId} className={cn("flex min-h-0 flex-col", className)} data-pages-panel>
      <div className="flex items-center gap-1 px-3 pb-1 pt-2">
        <h2 id={headingId} className="text-xs font-semibold text-ink-secondary">
          {t("shell.pages.heading")}
        </h2>
        <span className="text-xs text-ink-muted">({pages.length})</span>
        <span className="ml-auto flex items-center gap-0.5">
          <IconButton
            label={t("shell.pages.select")}
            icon={LuListChecks}
            size="sm"
            pressed={selecting}
            onClick={() => {
              setSelecting((value) => !value);
              setSelected([]);
            }}
          />
          <IconButton
            label={t("shell.pages.add")}
            icon={LuPlus}
            size="sm"
            aria-describedby={addHintId}
            onClick={() => {
              closeMenu();
              onAddPage();
              const latest = canvasStoreApi.getState();
              const added = latest.pages.find((page) => page.id === latest.currentPageId);
              if (added) setAnnouncement(t("shell.pages.added", { name: displayPageName(added.name) }));
            }}
          />
          <span id={addHintId} hidden>
            {t("shell.pages.addHint")}
          </span>
        </span>
      </div>

      {showSearch ? (
        <div className="px-3 pb-1">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
            aria-label={t("shell.pages.search")}
            aria-controls={listId}
            placeholder={t("shell.pages.searchPlaceholder")}
            className="w-full rounded-md border border-border-strong px-2 py-1 text-xs text-ink placeholder:text-ink-subtle"
          />
        </div>
      ) : null}

      <ul ref={listRef} id={listId} onScroll={handleListScroll} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {visiblePages.length === 0 ? <li className="px-2 py-1 text-xs text-ink-muted">{t("shell.pages.noResults")}</li> : null}
        {visiblePages.map((page, index) => {
          const isCurrent = page.id === currentPageId;
          const name = displayPageName(page.name);
          const menuOpen = menu?.pageId === page.id;
          return (
            <li key={page.id} className="group relative flex items-center gap-1">
              {selecting ? (
                <input
                  type="checkbox"
                  className="h-4 w-4 flex-shrink-0 accent-accent-strong"
                  aria-label={t("shell.pages.selectPage", { name })}
                  checked={selectedIds.includes(page.id)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setSelected((current) => (checked ? [...current, page.id] : current.filter((value) => value !== page.id)));
                  }}
                />
              ) : null}
              {editingId === page.id ? (
                <RenameInput page={page} onDone={finishRename} />
              ) : (
                <button
                  type="button"
                  data-page-row={page.id}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={() => {
                    closeMenu();
                    onSelectPage(page.id);
                  }}
                  onDoubleClick={() => startRename(page.id)}
                  onContextMenu={(event: ReactMouseEvent<HTMLButtonElement>) => {
                    event.preventDefault();
                    openMenu(page.id, event.currentTarget, { x: event.clientX, y: event.clientY });
                  }}
                  onKeyDown={(event) => handleRowKeyDown(event, page, index)}
                  className={cn(
                    "flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-xs transition-colors",
                    isCurrent ? "bg-accent-soft font-semibold text-accent-strong-hover" : "text-ink-secondary hover:bg-slate-100",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {page.iberoAnalysisId ? (
                    <span className="flex-shrink-0 rounded bg-indigo-50 px-1 text-[10px] font-medium text-indigo-700">
                      <span aria-hidden="true">{t("shell.pages.iberoMarker")}</span>
                      <span className="sr-only">{`, ${t("shell.pages.iberoMarkerLabel")}`}</span>
                    </span>
                  ) : null}
                </button>
              )}
              {editingId !== page.id ? (
                <IconButton
                  label={t("shell.pages.moreActions", { name })}
                  icon={LuEllipsis}
                  size="sm"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  data-pages-menu
                  onClick={(event) => (menuOpen ? closeMenu() : openMenu(page.id, event.currentTarget))}
                  className={cn(
                    "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100",
                    (isCurrent || menuOpen) && "opacity-100",
                  )}
                />
              ) : null}
            </li>
          );
        })}
      </ul>

      {selecting ? (
        <div className="border-t border-slate-200 px-3 py-2">
          <button
            type="button"
            disabled={!canDeleteSelected}
            aria-describedby={selectedIds.length >= pages.length ? `${id}-keep-one` : undefined}
            onClick={() => requestDelete(selectedIds)}
            className="w-full rounded-md bg-danger-strong px-2 py-1.5 text-xs font-medium text-white hover:bg-danger-strong-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t("shell.pages.deleteSelected", { count: selectedIds.length })}
          </button>
          <p id={`${id}-keep-one`} className="mt-1 text-[11px] text-ink-muted">
            {t("shell.pages.keepOne")}
          </p>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {menu && menuPage && typeof document !== "undefined"
        ? createPortal(
            <div data-pages-menu>
              <ContextMenu
                items={menu.items}
                title={t("shell.pages.menuLabel", { name: displayPageName(menuPage.name) })}
                className="context-menu fixed"
                style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
                onClose={closeMenu}
                triggerRef={menuTriggerRef}
              />
            </div>,
            document.body,
          )
        : null}

      <Dialog
        open={deleteTargets.length > 0}
        type="confirm"
        title={tp("shell.pages.deleteTitle", deleteTargets.length)}
        message={deleteMessage}
        confirmLabel={t("shell.pages.deleteConfirm")}
        onConfirm={() => {
          const ids = deleteTargets.map((page) => page.id);
          onDeletePages(ids);
          setSelected([]);
          setSelecting(false);
          setAnnouncement(tp("shell.pages.deleted", ids.length));
          requestAnimationFrame(() => focusRow(canvasStoreApi.getState().currentPageId));
        }}
        onClose={() => setPendingDelete(null)}
      >
        {deleteHasIbero ? (
          <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-warning-ink">{t("shell.pages.deleteIberoWarning")}</p>
        ) : null}
      </Dialog>
    </nav>
  );
}

function findRow(list: HTMLElement | null, pageId: string): HTMLButtonElement | undefined {
  return Array.from(list?.querySelectorAll<HTMLButtonElement>("[data-page-row]") ?? []).find(
    (row) => row.dataset.pageRow === pageId,
  );
}

function RenameInput({ page, onDone }: { page: CanvasPage; onDone: (page: CanvasPage, value: string, save: boolean) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  const [value, setValue] = useState(() => displayPageName(page.name));

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const finish = (save: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(page, value, save);
  };

  return (
    <input
      ref={inputRef}
      value={value}
      aria-label={t("shell.pages.renameInput")}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      }}
      className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2 text-xs text-ink"
    />
  );
}
