"use client";

import { useCallback, useEffect, type KeyboardEvent, type RefObject } from "react";

const ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemradio"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

export interface UseMenuKeyboardOptions {
  /** Whether the menu is rendered. Focus moves to the first item when it becomes true. */
  open: boolean;
  /** The element with role="menu". */
  menuRef: RefObject<HTMLElement | null>;
  /** The button that opened the menu; focus returns to it on Escape and Tab. */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Closes the menu. Without it, Escape and Tab are left to the surrounding handlers. */
  onClose?: () => void;
}

function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return menu ? Array.from(menu.querySelectorAll<HTMLElement>(ITEM_SELECTOR)) : [];
}

function focusItem(item: HTMLElement | undefined) {
  if (!item) return;
  item.focus({ preventScroll: true });
  // preventScroll keeps the page still; "nearest" then scrolls only a scrollable list inside the menu so the
  // focused item is never clipped. jsdom and old engines may not implement scrollIntoView.
  if (typeof item.scrollIntoView === "function") item.scrollIntoView({ block: "nearest" });
}

/**
 * WAI-ARIA menu keyboard pattern for any menu whose items carry role="menuitem" and tabIndex={-1}:
 * focus the first item on open, ArrowUp/ArrowDown (wrapping), Home/End, type-ahead by first letter,
 * Escape closes and returns focus to the trigger, Tab closes. Attach the returned handler as the
 * menu's onKeyDown.
 */
export function useMenuKeyboard({ open, menuRef, triggerRef, onClose }: UseMenuKeyboardOptions) {
  useEffect(() => {
    if (open) focusItem(menuItems(menuRef.current)[0]);
  }, [open, menuRef]);

  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const items = menuItems(menuRef.current);
      const index = items.indexOf(document.activeElement as HTMLElement);
      const move = (next: number) => {
        event.preventDefault();
        event.stopPropagation();
        focusItem(items[(next + items.length) % items.length]);
      };

      switch (event.key) {
        case "ArrowDown":
          if (items.length) move(index + 1);
          return;
        case "ArrowUp":
          if (items.length) move(index === -1 ? -1 : index - 1);
          return;
        case "Home":
          if (items.length) move(0);
          return;
        case "End":
          if (items.length) move(items.length - 1);
          return;
        case "Escape":
          if (!onClose) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
          triggerRef?.current?.focus({ preventScroll: true });
          return;
        case "Tab":
          if (!onClose) return;
          if (triggerRef?.current) {
            event.preventDefault();
            triggerRef.current.focus({ preventScroll: true });
          }
          onClose();
          return;
      }

      if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey && items.length) {
        const letter = event.key.toLocaleLowerCase("es-MX");
        const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)];
        const match = ordered.find((item) => item.textContent?.trim().toLocaleLowerCase("es-MX").startsWith(letter));
        if (match) {
          event.preventDefault();
          event.stopPropagation();
          focusItem(match);
        }
      }
    },
    [menuRef, triggerRef, onClose],
  );
}
