"use client";

import { useEffect, useRef, useState } from "react";
import { useCanvasStore } from "@/stores/canvasStore";
import { APP_ICONS } from "@/lib/iconography";

interface PageTabsProps {
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDeletePage: (pageId: string) => void;
  onDuplicatePage: (pageId: string) => string;
}

export default function PageTabs({
  onSelectPage,
  onAddPage,
  onRenamePage,
  onDeletePage,
  onDuplicatePage,
}: PageTabsProps) {
  const pages = useCanvasStore((s) => s.pages);
  const currentPageId = useCanvasStore((s) => s.currentPageId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const pageButtons = useRef(new Map<string, HTMLButtonElement>());
  const firstAction = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{
    pageId: string;
    pageCount: number;
    currentPageId: string;
  } | null>(null);
  const RenameIcon = APP_ICONS.rename;
  const DuplicateIcon = APP_ICONS.duplicate;
  const DeleteIcon = APP_ICONS.delete;
  const contextMenuId =
    contextMenuState &&
    contextMenuState.pageCount === pages.length &&
    contextMenuState.currentPageId === currentPageId &&
    pages.some((page) => page.id === contextMenuState.pageId)
      ? contextMenuState.pageId
      : null;

  function openMenu(pageId: string) {
    setContextMenuState({ pageId, pageCount: pages.length, currentPageId });
  }

  useEffect(() => {
    pageButtons.current.get(currentPageId)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [currentPageId]);

  useEffect(() => {
    const button = pendingFocus.current && pageButtons.current.get(pendingFocus.current);
    if (button) {
      pendingFocus.current = null;
      button.focus();
    }
  }, [contextMenuId, currentPageId, editingId, pages]);

  useEffect(() => {
    if (!contextMenuId) return;
    firstAction.current?.focus();

    const handlePointerDown = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest("[data-page-tabs-root]")) return;
      setContextMenuState(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        pendingFocus.current = contextMenuId;
        setContextMenuState(null);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [contextMenuId]);

  return (
    <div className="panel canvas-page-tabs relative flex max-w-full items-center gap-0.5 p-1" data-page-tabs-root>
      <div className="canvas-page-list flex min-w-0 items-center gap-0.5 overflow-x-auto">
        {pages.map((page) => (
          <div key={page.id} className="shrink-0">
            {editingId === page.id ? (
              <input
                autoFocus
                aria-label="Nombre de la página"
                defaultValue={page.name}
                className="canvas-page-button w-24 border px-2 text-xs"
                onBlur={(e) => {
                  onRenamePage(page.id, e.target.value || page.name);
                  setEditingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    pendingFocus.current = page.id;
                    onRenamePage(page.id, e.currentTarget.value || page.name);
                    setEditingId(null);
                  }
                  if (e.key === "Escape") {
                    pendingFocus.current = page.id;
                    setEditingId(null);
                  }
                }}
              />
            ) : (
              <button
                ref={(button) => {
                  if (button) pageButtons.current.set(page.id, button);
                  else pageButtons.current.delete(page.id);
                }}
                className="canvas-page-button whitespace-nowrap px-3 text-xs font-medium"
                aria-current={currentPageId === page.id ? "page" : undefined}
                aria-expanded={contextMenuId === page.id}
                aria-keyshortcuts="Shift+F10"
                onKeyDown={(event) => {
                  if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                    event.preventDefault();
                    openMenu(page.id);
                  }
                }}
                onClick={() => {
                  setContextMenuState(null);
                  onSelectPage(page.id);
                }}
                onDoubleClick={() => setEditingId(page.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMenu(page.id);
                }}
              >
                {page.name}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Page context menu */}
      {contextMenuId && (
        <div className="context-menu page-options-menu absolute bottom-full left-0 mb-1 z-50">
          <button ref={firstAction} className="context-menu-item" onClick={() => { setEditingId(contextMenuId); setContextMenuState(null); }}>
            <RenameIcon className="h-4 w-4" /> Cambiar nombre
          </button>
          <button className="context-menu-item" onClick={() => {
            pendingFocus.current = onDuplicatePage(contextMenuId);
            setContextMenuState(null);
          }}>
            <DuplicateIcon className="h-4 w-4" /> Duplicar
          </button>
          {pages.length > 1 && (
            <button className="context-menu-item danger" onClick={() => {
              pendingFocus.current = currentPageId === contextMenuId
                ? pages.find((page) => page.id !== contextMenuId)?.id ?? null
                : currentPageId;
              onDeletePage(contextMenuId);
              setContextMenuState(null);
            }}>
              <DeleteIcon className="h-4 w-4" /> Eliminar
            </button>
          )}
          <button className="context-menu-item" onClick={() => {
            pendingFocus.current = contextMenuId;
            setContextMenuState(null);
          }}>
            Cancelar
          </button>
        </div>
      )}

      <button
        onClick={() => {
          setContextMenuState(null);
          onAddPage();
        }}
        className="canvas-page-button flex shrink-0 items-center justify-center text-sm"
        title="Añadir página"
        aria-label="Añadir página"
      >
        +
      </button>
    </div>
  );
}
