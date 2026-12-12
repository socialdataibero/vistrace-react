"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  LuBookmarkPlus,
  LuCheck,
  LuCircleHelp,
  LuDownload,
  LuFolderOpen,
  LuHistory,
  LuMenu,
  LuShare2,
} from "react-icons/lu";
import { t } from "@/i18n";
import { displayCanvasTitle } from "@/i18n/display";
import { formatDateTime } from "@/i18n/format";
import { canvasStoreApi, useCanvasStore } from "@/stores/canvasStore";
import { useIberoStore } from "@/stores/iberoStore";
import { parsePersistedAppState } from "@/lib/persistence";
import { CANVAS_VIEWPORT_CHANGE_EVENT } from "@/lib/canvasViewportEvents";
import { humanizeError, joinSentences } from "@/lib/errorMessages";
import { openHelp } from "@/lib/helpState";
import { useMenuKeyboard } from "@/hooks/useMenuKeyboard";
import { cn } from "@/lib/utils";
import Dialog from "@/components/ui/Dialog";
import IconButton from "@/components/ui/IconButton";
import ModalShell from "@/components/ui/ModalShell";
import Tooltip from "@/components/ui/Tooltip";
import SaveVersionDialog from "@/components/ui/SaveVersionDialog";
import type { VersionSnapshot } from "@/types/canvas";

/**
 * The «Viendo versión» strip. Its text is cut with «…» when the name is long: only then it takes the keyboard focus
 * and shows the tooltip with the full text (the strip already holds the same text, so the tooltip adds nothing to a screen reader).
 */
function ViewingStrip({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setTruncated(node.scrollWidth > node.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text]);
  return (
    <Tooltip label={text} disabled={!truncated}>
      <span
        ref={ref}
        role="status"
        // Focusable only when cut, on purpose: the tooltip with the full name must open with the keyboard too.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={truncated ? 0 : undefined}
        className="max-w-full truncate rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-warning-ink ring-1 ring-amber-200"
      >
        {text}
      </span>
    </Tooltip>
  );
}

interface TitleCardProps {
  onSaveSnapshot?: (label: string) => void;
  onRestoreSnapshot?: (snapshotId: string) => void;
  onExportVistrace?: () => Promise<void> | void;
  onImportVistrace?: (file: File) => Promise<void> | void;
  onSharePage?: () => Promise<void> | void;
  /** Saved version currently open (UI-only state owned by CanvasApp). */
  activeVersionId?: string | null;
  /** Slot for the save-status indicator. */
  saveStatus?: ReactNode;
  /** Extra control at the end of the first row (the sidebar hide/show button). */
  trailing?: ReactNode;
  /** Collapsed sidebar card: only the menu, the title and `trailing`. */
  compact?: boolean;
}

const MENU_WIDTH = 280;
const VIEWPORT_PADDING = 12;

function versionLabel(label: string | undefined, fallback: string) {
  return displayCanvasTitle(label?.trim() || fallback);
}

/** Id of the analysis a saved version belongs to, or null when its data cannot be read. */
function snapshotCanvasId(snapshot: VersionSnapshot): string | null {
  try {
    const parsed = JSON.parse(snapshot.data) as { canvas?: { id?: unknown } } | null;
    return typeof parsed?.canvas?.id === "string" ? parsed.canvas.id : null;
  } catch {
    return null;
  }
}

export default function TitleCard({
  onSaveSnapshot,
  onRestoreSnapshot,
  onExportVistrace,
  onImportVistrace,
  onSharePage,
  activeVersionId = null,
  saveStatus,
  trailing,
  compact = false,
}: TitleCardProps) {
  const id = useId();
  const menuId = `${id}-menu`;
  const versionsHelpId = `${id}-versions-help`;
  const versionsEmptyId = `${id}-versions-empty`;
  const renameHintId = `${id}-rename-hint`;
  const importTitleId = `${id}-import-title`;
  const importMessageId = `${id}-import-message`;
  const importNoteId = `${id}-import-note`;

  const title = useCanvasStore((s) => s.title);
  const canvasId = useCanvasStore((s) => s.id);
  const snapshots = useCanvasStore((s) => s.snapshots);
  const iberoContext = useIberoStore((s) => s.context);
  const displayTitle = displayCanvasTitle(title);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [saveVersionOpen, setSaveVersionOpen] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState<string | null>(null);
  const [importConfirmOpen, setImportConfirmOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const importCancelRef = useRef<HTMLButtonElement>(null);
  const returnTitleFocusRef = useRef(false);

  const closeMenu = () => setMenuOpen(false);
  const onMenuKeyDown = useMenuKeyboard({ open: menuOpen, menuRef, triggerRef: menuButtonRef, onClose: closeMenu });

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (returnTitleFocusRef.current) {
      returnTitleFocusRef.current = false;
      titleButtonRef.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (menuButtonRef.current?.contains(target) || menuRef.current?.contains(target))) return;
      setMenuOpen(false);
    };
    const handleViewportChange = () => setMenuOpen(false);
    document.addEventListener("mousedown", handlePointerDown, true);
    window.addEventListener(CANVAS_VIEWPORT_CHANGE_EVENT, handleViewportChange);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown, true);
      window.removeEventListener(CANVAS_VIEWPORT_CHANGE_EVENT, handleViewportChange);
    };
  }, [menuOpen]);

  // The open version is always visible when the menu opens, even when it is far down the scrolling list.
  useEffect(() => {
    if (!menuOpen) return;
    const current = menuRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (current && typeof current.scrollIntoView === "function") current.scrollIntoView({ block: "nearest" });
  }, [menuOpen]);

  useLayoutEffect(() => {
    if (!menuOpen) return;
    const updatePosition = () => {
      const rect = menuButtonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuPosition({
        top: Math.min(rect.bottom + 8, window.innerHeight - VIEWPORT_PADDING),
        left: Math.max(VIEWPORT_PADDING, Math.min(rect.left, window.innerWidth - MENU_WIDTH - VIEWPORT_PADDING)),
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [menuOpen]);

  const showError = (err: unknown) => {
    const human = humanizeError(err instanceof Error || typeof err === "string" ? err : t("shell.titleCard.actionFailed"));
    setError({ title: human.title, message: joinSentences(human.detail, human.hint) });
  };

  const runAction = async (callback: () => Promise<void> | void) => {
    try {
      await callback();
    } catch (err) {
      showError(err);
    }
  };

  /** Closes the menu and puts focus back on its button; dialogs opened next return focus there too. */
  const leaveMenu = () => {
    setMenuOpen(false);
    menuButtonRef.current?.focus({ preventScroll: true });
  };

  const startEditing = () => {
    setDraft(displayTitle);
    setEditing(true);
  };

  const finishEditing = (save: boolean) => {
    const next = draft.trim();
    if (save && next && next !== displayTitle) canvasStoreApi.getState().setTitle(next);
    returnTitleFocusRef.current = true;
    setEditing(false);
  };

  // The storage is shared by every analysis in this browser: versions of THIS analysis first, then every other
  // stored version (including those whose analysis cannot be read), each group newest first. Nothing stored is
  // hidden, so the versions of an analysis replaced by "Abrir copia" stay reachable.
  const { ownSnapshots, otherSnapshots } = useMemo(() => {
    const newestFirst = [...snapshots].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    const own: VersionSnapshot[] = [];
    const other: VersionSnapshot[] = [];
    for (const snapshot of newestFirst) (snapshotCanvasId(snapshot) === canvasId ? own : other).push(snapshot);
    return { ownSnapshots: own, otherSnapshots: other };
  }, [snapshots, canvasId]);
  const restoreIsForeign = restoreCandidate ? otherSnapshots.some((snapshot) => snapshot.id === restoreCandidate) : false;
  const activeSnapshot = activeVersionId ? snapshots.find((snapshot) => snapshot.id === activeVersionId) : undefined;
  const restoreSnapshot = restoreCandidate ? snapshots.find((snapshot) => snapshot.id === restoreCandidate) : undefined;
  // A version that "Abrir" itself could not open (same parser as CanvasApp) says so right away, instead of passing for one of another analysis.
  const restoreUnreadable = restoreSnapshot ? parsePersistedAppState(restoreSnapshot.data) === null : false;

  const badge = iberoContext
    ? t("shell.titleCard.badgeIbero", { dataset: iberoContext.datasetTitle || iberoContext.organizationName })
    : t("shell.titleCard.badgeDefault");

  const menuItemClass = "context-menu-item w-full";

  const renderVersionItem = (snapshot: VersionSnapshot) => {
    const isActive = snapshot.id === activeVersionId;
    return (
      <button
        key={snapshot.id}
        type="button"
        role="menuitem"
        tabIndex={-1}
        aria-current={isActive ? "true" : undefined}
        className={cn(menuItemClass, "items-start")}
        onClick={() => {
          leaveMenu();
          setRestoreCandidate(snapshot.id);
        }}
      >
        {isActive ? (
          <LuCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-ink" aria-hidden="true" focusable="false" />
        ) : (
          <LuHistory className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
        )}
        <span className="flex min-w-0 flex-col text-left">
          <span className="truncate font-medium">{versionLabel(snapshot.label, title)}</span>
          <span className="text-xs text-ink-muted">{formatDateTime(snapshot.timestamp)}</span>
          {isActive ? <span className="sr-only">{t("shell.versions.activeMarker")}</span> : null}
        </span>
      </button>
    );
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-1", compact ? "" : "w-full")}>
      <div className="flex min-w-0 items-center gap-1">
        <IconButton
          ref={menuButtonRef}
          label={t("shell.titleCard.menu")}
          icon={LuMenu}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          onClick={() => setMenuOpen((open) => !open)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && !menuOpen) {
              event.preventDefault();
              setMenuOpen(true);
            }
          }}
        />

        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            aria-label={t("shell.titleCard.nameInput")}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => finishEditing(true)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                finishEditing(true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                finishEditing(false);
              }
            }}
            className="min-w-0 flex-1 rounded border border-border-strong bg-surface px-1.5 py-0.5 text-sm font-semibold text-ink"
          />
        ) : (
          <>
            <h1 className={cn("m-0 min-w-0 text-sm font-semibold leading-tight", compact ? "max-w-[10rem] vt-compact-title" : "flex-1")}>
              <button
                ref={titleButtonRef}
                type="button"
                onClick={startEditing}
                aria-describedby={renameHintId}
                className="block max-w-full truncate rounded px-1 py-0.5 text-left text-ink hover:bg-slate-100"
              >
                {displayTitle}
              </button>
            </h1>
            <span id={renameHintId} hidden>
              {t("shell.titleCard.renameHint")}
            </span>
          </>
        )}

        {trailing}
      </div>

      {!compact ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-1">
          <span className="max-w-full truncate rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
            {badge}
          </span>
          {saveStatus}
          {activeSnapshot ? (
            <ViewingStrip text={t("shell.versions.viewing", { label: versionLabel(activeSnapshot.label, title) })} />
          ) : null}
        </div>
      ) : null}

      <input
        ref={importInputRef}
        type="file"
        accept=".vistrace,.vzc,application/json"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = "";
          if (!file || !onImportVistrace) return;
          void runAction(() => onImportVistrace(file));
        }}
      />

      {menuOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              tabIndex={-1}
              aria-label={t("shell.titleCard.menu")}
              className="context-menu fixed z-[var(--vt-z-popover)]"
              style={{ top: menuPosition.top, left: menuPosition.left, width: MENU_WIDTH }}
              onKeyDown={onMenuKeyDown}
              onBlur={(event) => {
                const next = event.relatedTarget as Node | null;
                if (next && (menuRef.current?.contains(next) || menuButtonRef.current?.contains(next))) return;
                if (next) setMenuOpen(false);
              }}
            >
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={menuItemClass}
                onClick={() => {
                  leaveMenu();
                  setSaveVersionOpen(true);
                }}
              >
                <LuBookmarkPlus className="h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
                {t("shell.versions.save")}
              </button>

              <div role="none">
                <div className="context-menu-label" aria-hidden="true">
                  {t("shell.versions.group")}
                </div>
                <div role="none" id={versionsHelpId} className="px-3 pb-1 text-xs leading-snug text-ink-muted">
                  {t("shell.versions.helper")}
                </div>
                <div role="none" className="max-h-60 overflow-y-auto" data-versions-list>
                  <div
                    role="group"
                    aria-label={t("shell.versions.ownGroupName")}
                    aria-describedby={ownSnapshots.length === 0 ? `${versionsHelpId} ${versionsEmptyId}` : versionsHelpId}
                  >
                    <div className="context-menu-label" aria-hidden="true">
                      {t("shell.versions.ownGroup")}
                    </div>
                    {ownSnapshots.length === 0 ? (
                      <div role="none" id={versionsEmptyId} className="px-3 pb-2 text-xs text-ink-muted">
                        {t(otherSnapshots.length > 0 ? "shell.versions.emptyOwn" : "shell.versions.empty")}
                      </div>
                    ) : (
                      ownSnapshots.map(renderVersionItem)
                    )}
                  </div>
                  {otherSnapshots.length > 0 ? (
                    <div role="group" aria-label={t("shell.versions.otherGroupName")}>
                      <div className="context-menu-label" aria-hidden="true">
                        {t("shell.versions.otherGroup")}
                      </div>
                      {otherSnapshots.map(renderVersionItem)}
                    </div>
                  ) : null}
                </div>
              </div>

              <div role="separator" className="context-menu-separator" />

              {onSharePage ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={menuItemClass}
                  onClick={() => {
                    leaveMenu();
                    void runAction(onSharePage);
                  }}
                >
                  <LuShare2 className="h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
                  {t("shell.titleCard.shareCurrentPage")}
                </button>
              ) : null}
              {onExportVistrace ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={menuItemClass}
                  onClick={() => {
                    leaveMenu();
                    void runAction(onExportVistrace);
                  }}
                >
                  <LuDownload className="h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
                  {t("shell.titleCard.exportCopy")}
                </button>
              ) : null}
              {onImportVistrace ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={menuItemClass}
                  onClick={() => {
                    leaveMenu();
                    setImportNotice(null);
                    setImportConfirmOpen(true);
                  }}
                >
                  <LuFolderOpen className="h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
                  {t("shell.titleCard.importCopy")}
                </button>
              ) : null}

              <div role="separator" className="context-menu-separator" />

              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={menuItemClass}
                onClick={() => {
                  setMenuOpen(false);
                  openHelp("primeros-pasos");
                }}
              >
                <LuCircleHelp className="h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
                {t("shell.titleCard.help")}
              </button>
            </div>,
            document.body,
          )
        : null}

      {saveVersionOpen ? (
        <SaveVersionDialog
          open
          defaultLabel={t("shell.versions.defaultLabel", { title: displayTitle, date: formatDateTime(new Date()) })}
          onSave={(label) => onSaveSnapshot?.(label)}
          onClose={() => setSaveVersionOpen(false)}
          returnFocusRef={menuButtonRef}
        />
      ) : null}

      <Dialog
        open={Boolean(restoreSnapshot)}
        type={restoreUnreadable ? "error" : "confirm"}
        confirmTone="primary"
        title={t(restoreUnreadable ? "shell.versions.invalidTitle" : restoreIsForeign ? "shell.versions.openForeignTitle" : "shell.versions.openTitle")}
        message={
          restoreSnapshot
            ? restoreUnreadable
              ? t("shell.versions.invalidMessage")
              : t(restoreIsForeign ? "shell.versions.openForeignMessage" : "shell.versions.openMessage", {
                  label: versionLabel(restoreSnapshot.label, title),
                  date: formatDateTime(restoreSnapshot.timestamp),
                })
            : ""
        }
        confirmLabel={restoreUnreadable ? undefined : t(restoreIsForeign ? "shell.versions.openForeignConfirm" : "shell.versions.openConfirm")}
        returnFocusRef={menuButtonRef}
        onConfirm={() => {
          if (restoreSnapshot && !restoreUnreadable) onRestoreSnapshot?.(restoreSnapshot.id);
        }}
        onClose={() => setRestoreCandidate(null)}
      />

      <ModalShell
        open={importConfirmOpen}
        onClose={() => setImportConfirmOpen(false)}
        labelledBy={importTitleId}
        describedBy={importMessageId}
        initialFocusRef={importCancelRef}
        returnFocusRef={menuButtonRef}
        className="w-full max-w-md"
      >
        <div className="p-5">
          <h2 id={importTitleId} className="text-sm font-semibold text-ink">
            {t("shell.importCopy.title")}
          </h2>
          <p id={importMessageId} className="mt-1 text-sm leading-relaxed text-ink-muted">
            {t("shell.importCopy.message")}
          </p>
          {onExportVistrace ? (
            <p id={importNoteId} className="mt-2 text-xs leading-relaxed text-ink-muted">
              {t("shell.importCopy.downloadNote")}
            </p>
          ) : null}
          <p role="status" className="mt-2 text-xs text-success-ink">
            {importNotice}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-surface-subtle px-5 py-3">
          <button
            ref={importCancelRef}
            type="button"
            onClick={() => setImportConfirmOpen(false)}
            className="rounded-lg px-3 py-1.5 text-sm text-ink-secondary transition-colors hover:bg-slate-200"
          >
            {t("common.actions.cancel")}
          </button>
          {onExportVistrace ? (
            <button
              type="button"
              aria-describedby={importNoteId}
              onClick={() => {
                void runAction(async () => {
                  await onExportVistrace();
                  setImportNotice(t("shell.importCopy.downloaded"));
                });
              }}
              className="rounded-lg border border-border-strong px-3 py-1.5 text-sm text-ink-secondary transition-colors hover:bg-slate-100"
            >
              {t("shell.importCopy.downloadFirst")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setImportConfirmOpen(false);
              importInputRef.current?.click();
            }}
            className="rounded-lg bg-danger-strong px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-danger-strong-hover"
          >
            {t("shell.importCopy.chooseFile")}
          </button>
        </div>
      </ModalShell>

      <Dialog
        open={Boolean(error)}
        type="error"
        title={error?.title ?? ""}
        message={error?.message ?? ""}
        onClose={() => setError(null)}
      />
    </div>
  );
}
