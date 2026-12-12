"use client";

import React, { useRef } from "react";
import { t } from "@/i18n";
import { ContextMenuItem } from "@/lib/contextMenu";
import { useMenuKeyboard } from "@/hooks/useMenuKeyboard";

interface ContextMenuProps {
  items: ContextMenuItem[];
  /** Visible heading; also the menu's accessible name. */
  title?: string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  onMouseDown?: React.MouseEventHandler<HTMLDivElement>;
  /** Called on Escape and Tab. Without it those keys are left to the canvas handlers. */
  onClose?: () => void;
  /**
   * Element that opened the menu; focus returns to it on Escape/Tab, and after an item's action when that
   * action left focus in the closing menu or on <body> (an action that moves focus itself wins).
   */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Runs in a microtask, after React has committed the update the action scheduled (the menu usually unmounts),
 * so an action that focused something else (a dialog, a renamed field) keeps that focus.
 */
function returnFocusAfterSelect(menu: HTMLElement | null, triggerRef: React.RefObject<HTMLElement | null>) {
  queueMicrotask(() => {
    const active = document.activeElement;
    const lost = !active || active === document.body || !active.isConnected || Boolean(menu?.contains(active));
    const trigger = triggerRef.current;
    if (lost && trigger?.isConnected && !menu?.contains(trigger)) trigger.focus({ preventScroll: true });
  });
}

export default function ContextMenu({
  items,
  title,
  className,
  style,
  onClick,
  onMouseDown,
  onClose,
  triggerRef,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const onKeyDown = useMenuKeyboard({ open: true, menuRef, triggerRef, onClose });

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={title || t("ui.menu.defaultLabel")}
      className={className ?? "context-menu"}
      style={style}
      onClick={onClick}
      onMouseDown={onMouseDown}
      onKeyDown={onKeyDown}
    >
      {title ? (
        <div className="context-menu-label" aria-hidden="true">
          {title}
        </div>
      ) : null}
      {items.map((item, index) => {
        if (item.type === "separator") {
          return <div key={`separator-${index}`} role="separator" className="context-menu-separator" />;
        }

        const Icon = item.icon;
        return (
          <button
            key={`${item.label}-${index}`}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={`context-menu-item${item.danger ? " danger" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              const menu = menuRef.current;
              item.onSelect();
              if (triggerRef) returnFocusAfterSelect(menu, triggerRef);
            }}
          >
            {Icon ? (
              <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" focusable="false" />
            ) : (
              <span className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            )}
            {item.label}
            {item.shortcut ? (
              <span className="shortcut" aria-hidden="true">
                {item.shortcut}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
