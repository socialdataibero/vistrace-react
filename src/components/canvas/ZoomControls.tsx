"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuHand, LuMaximize, LuMinus, LuMousePointer2, LuPlus } from "react-icons/lu";
import IconButton from "@/components/ui/IconButton";
import Tooltip from "@/components/ui/Tooltip";
import { useMenuKeyboard } from "@/hooks/useMenuKeyboard";
import { t } from "@/i18n";
import { formatPercent } from "@/i18n/format";
import { ZOOM_PRESETS } from "@/lib/canvasZoom";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";
import { cn } from "@/lib/utils";

export type CanvasTool = "select" | "hand";

interface ZoomControlsProps {
  zoom: number;
  activeTool?: CanvasTool;
  /** Space is held: the hand tool is temporarily active. */
  spacePressed?: boolean;
  /** Omit to hide the tool buttons (presentation mode). */
  onToolChange?: (tool: CanvasTool) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomTo: (level: number) => void;
  onFitToScreen: () => void;
  /** False when there is nothing on the page to frame. */
  canFit?: boolean;
}

/** Wait before announcing a new zoom level, so a wheel gesture is announced once, not on every tick. */
const ANNOUNCE_DELAY_MS = 600;

// Compact variant (below 1100px, same breakpoint as --vt-zoom-w: 10rem in canvas-chrome.css, written as
// (width < 1100px)) — "Ajustar" moves into the percentage menu. Tailwind max-[1100px] is also "width < 1100px",
// so both agree at fractional widths too.
const BUTTON_CLASS = "max-[1100px]:h-6 max-[1100px]:w-6";
const MENU_GAP = 8;
const VIEWPORT_PADDING = 8;

export default function ZoomControls({
  zoom,
  activeTool = "select",
  spacePressed = false,
  onToolChange,
  onZoomIn,
  onZoomOut,
  onZoomTo,
  onFitToScreen,
  canFit = true,
}: ZoomControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstZoomRef = useRef(true);
  const [menuPosition, setMenuPosition] = useState({ bottom: 0, right: 0 });
  const percent = formatPercent(zoom);
  const isMac = isMacPlatform();
  const keyLabel = (combo: string[]) => formatCombo(combo, isMac);

  const closeMenu = () => setMenuOpen(false);
  const onMenuKeyDown = useMenuKeyboard({ open: menuOpen, menuRef, triggerRef: menuButtonRef, onClose: closeMenu });

  useEffect(() => {
    if (firstZoomRef.current) {
      firstZoomRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => setAnnouncement(t("canvas.zoom.announce", { percent })), ANNOUNCE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [percent]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [menuOpen]);

  // The menu is portaled to <body> with fixed positioning, so no floating panel (e.g. the AI
  // assistant) can cover it.
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const updatePosition = () => {
      const rect = menuButtonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuPosition({
        bottom: Math.max(VIEWPORT_PADDING, window.innerHeight - rect.top + MENU_GAP),
        right: Math.max(VIEWPORT_PADDING, window.innerWidth - rect.right),
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [menuOpen]);

  const runAndClose = (action: () => void) => () => {
    action();
    setMenuOpen(false);
    menuButtonRef.current?.focus({ preventScroll: true });
  };

  const handPressed = activeTool === "hand" || spacePressed;

  const menuItems: Array<{ id: string; label: string; shortcut?: string; keys?: string; disabled?: boolean; onSelect: () => void }> = [
    { id: "in", label: t("canvas.zoom.zoomIn"), shortcut: keyLabel(["+"]), keys: "+", onSelect: onZoomIn },
    { id: "out", label: t("canvas.zoom.zoomOut"), shortcut: keyLabel(["-"]), keys: "-", onSelect: onZoomOut },
    {
      id: "fit",
      label: t("canvas.zoom.fit"),
      shortcut: keyLabel(["Shift", "1"]),
      keys: "Shift+1",
      disabled: !canFit,
      onSelect: onFitToScreen,
    },
    ...ZOOM_PRESETS.map((level) => ({
      id: `preset-${level}`,
      label: t("canvas.zoom.zoomTo", { percent: formatPercent(level) }),
      shortcut: level === 1 ? keyLabel(["Shift", "0"]) : undefined,
      keys: level === 1 ? "Shift+0" : undefined,
      onSelect: () => onZoomTo(level),
    })),
  ];

  return (
    <div
      role="group"
      aria-label={t("canvas.zoom.group")}
      className="absolute bottom-3 right-3 z-20 flex max-w-[var(--vt-zoom-w,15rem)] items-center gap-0.5 rounded-xl bg-surface p-1 shadow-md ring-1 ring-slate-200"
    >
      {onToolChange ? (
        <>
          <IconButton
            label={t("canvas.zoom.select")}
            icon={LuMousePointer2}
            shortcut="V"
            ariaKeyShortcuts="V"
            pressed={!handPressed}
            className={BUTTON_CLASS}
            onClick={() => onToolChange("select")}
          />
          <IconButton
            label={t("canvas.zoom.hand")}
            icon={LuHand}
            shortcut="H"
            ariaKeyShortcuts="H"
            pressed={handPressed}
            className={BUTTON_CLASS}
            onClick={() => onToolChange("hand")}
          />
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-slate-200 max-[1100px]:hidden" />
        </>
      ) : null}

      <IconButton
        label={t("canvas.zoom.zoomOut")}
        icon={LuMinus}
        shortcut={keyLabel(["-"])}
        ariaKeyShortcuts="-"
        className={BUTTON_CLASS}
        onClick={onZoomOut}
      />

      <div className="relative">
        <Tooltip label={t("canvas.zoom.menuLabel")} mode="description">
          <button
            ref={menuButtonRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t("canvas.zoom.menuButton", { percent })}
            className="h-8 w-12 rounded-md text-xs font-medium tabular-nums text-ink-secondary hover:bg-slate-100 hover:text-ink max-[1100px]:h-6 max-[1100px]:w-10"
            onClick={() => setMenuOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                setMenuOpen(true);
              }
            }}
          >
            {percent}
          </button>
        </Tooltip>

        {menuOpen && typeof document !== "undefined" ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            tabIndex={-1}
            aria-label={t("canvas.zoom.menuLabel")}
            className="context-menu fixed z-[var(--vt-z-popover)]"
            style={{ bottom: menuPosition.bottom, right: menuPosition.right }}
            onKeyDown={onMenuKeyDown}
          >
            {menuItems.map((item, index) => (
              <React.Fragment key={item.id}>
                {index === 3 ? <div role="separator" className="context-menu-separator" /> : null}
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={item.disabled}
                  aria-keyshortcuts={item.keys}
                  className={cn("context-menu-item", item.disabled && "cursor-not-allowed opacity-60")}
                  onClick={runAndClose(item.onSelect)}
                >
                  {item.label}
                  {item.shortcut ? (
                    <span className="shortcut" aria-hidden="true">
                      {item.shortcut}
                    </span>
                  ) : null}
                </button>
              </React.Fragment>
            ))}
          </div>,
          document.body
        ) : null}
      </div>

      <IconButton
        label={t("canvas.zoom.zoomIn")}
        icon={LuPlus}
        shortcut={keyLabel(["+"])}
        ariaKeyShortcuts="+"
        className={BUTTON_CLASS}
        onClick={onZoomIn}
      />
      <IconButton
        label={t("canvas.zoom.fit")}
        icon={LuMaximize}
        shortcut={keyLabel(["Shift", "1"])}
        ariaKeyShortcuts="Shift+1"
        disabled={!canFit}
        className="max-[1100px]:hidden"
        onClick={onFitToScreen}
      />

      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
