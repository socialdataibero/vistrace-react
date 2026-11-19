"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  /** id of the visible heading that names the dialog. Use `label` when there is no visible heading. */
  labelledBy?: string;
  label?: string;
  /** id of the element that describes the dialog. */
  describedBy?: string;
  /** Element that receives focus on open; defaults to the first focusable element, then the panel. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Where focus goes on close when the element that had focus before opening is gone (for example the menu
   * item that opened the dialog). Falls back to the canvas (`#lienzo`).
   */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Close when the backdrop is clicked (default true). */
  closeOnBackdrop?: boolean;
  /** Sizing/visual classes for the panel; defaults to "w-full max-w-sm". */
  className?: string;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, iframe, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

const RETURN_FOCUS_FALLBACK_ID = "lienzo";

/** Open modals, bottom to top. Only the top one reacts to Escape/Tab and guards focus. */
const modalStack: string[] = [];

const subscribeNoop = () => () => {};
const useIsClient = () => useSyncExternalStore(subscribeNoop, () => true, () => false);

type VisibilityCheck = Element & { checkVisibility?: (options?: { visibilityProperty?: boolean }) => boolean };

function insideClosedDetails(element: Element): boolean {
  for (let details = element.closest("details:not([open])"); details; details = details.parentElement?.closest("details:not([open])") ?? null) {
    const isOwnSummary = element.tagName === "SUMMARY" && element.parentElement === details;
    if (!isOwnSummary) return true;
  }
  return false;
}

/** Reachable with Tab: enabled, not hidden, not inert, actually rendered, not tabindex < 0. */
function isTabbable(element: HTMLElement, container: HTMLElement): boolean {
  const tabindex = element.getAttribute("tabindex");
  if (tabindex !== null && Number(tabindex) < 0) return false;
  if (element.closest("[inert], [hidden]") || element.getAttribute("aria-hidden") === "true") return false;
  if (insideClosedDetails(element)) return false;
  const withCheck = element as VisibilityCheck;
  if (typeof withCheck.checkVisibility === "function") return withCheck.checkVisibility({ visibilityProperty: true });
  // Fallback for engines without checkVisibility (and jsdom): walk the styles up to the panel.
  if (getComputedStyle(element).visibility === "hidden") return false;
  for (let node: Element | null = element; node && node !== container.parentElement; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return false;
  }
  return true;
}

function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => isTabbable(element, container));
}

/**
 * Focuses without letting the browser scroll ancestors (the page or the canvas behind the fixed overlay), then
 * scrolls only the panel itself when the control sits outside its visible area.
 */
function focusInPanel(element: HTMLElement, panel: HTMLElement | null) {
  element.focus({ preventScroll: true });
  if (!panel || element === panel) return;
  const panelRect = panel.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  if (rect.top < panelRect.top) panel.scrollTop -= panelRect.top - rect.top;
  else if (rect.bottom > panelRect.bottom) panel.scrollTop += rect.bottom - panelRect.bottom;
}

function canReceiveFocus(element: HTMLElement | null | undefined): element is HTMLElement {
  return Boolean(element && element.isConnected && element !== document.body && element !== document.documentElement);
}

/**
 * React events bubble along the React tree, so without this a modal rendered under the canvas would pan, zoom
 * or open the canvas menu behind it. Keys are stopped too, so window shortcuts (Delete…) never act behind it.
 * Pointer moves and releases are left alone: document-level drag code inside the modal (text selection in a
 * code editor) needs them, and the canvas can no longer start a drag because mousedown is stopped.
 */
const stop = (event: SyntheticEvent) => event.stopPropagation();
const ISOLATED_EVENTS = {
  onWheel: stop,
  onMouseDown: stop,
  onPointerDown: stop,
  onClick: stop,
  onDoubleClick: stop,
  onContextMenu: stop,
  onKeyDown: stop,
  onKeyUp: stop,
  onTouchStart: stop,
} as const;

export default function ModalShell({
  open,
  onClose,
  labelledBy,
  label,
  describedBy,
  initialFocusRef,
  returnFocusRef,
  closeOnBackdrop = true,
  className,
  children,
}: ModalShellProps) {
  const id = useId();
  const isClient = useIsClient();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const returnFocusRefRef = useRef(returnFocusRef);
  /** Native focus events that went through this modal's React tree (including children rendered in portals). */
  const ownFocusEvents = useRef(new WeakSet<Event>());
  const visible = open && isClient;

  // Capture the opener while rendering the open state: by the time effects run, an autoFocus child may
  // already have taken focus, or the opener may have unmounted and left focus on <body>.
  const [wasVisible, setWasVisible] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setOpener(visible && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
    returnFocusRefRef.current = returnFocusRef;
  });

  useEffect(() => {
    if (!visible) return;
    const panel = panelRef.current;
    if (!panel) return;
    modalStack.push(id);
    const isTop = () => modalStack[modalStack.length - 1] === id;
    const focusEdge = (last: boolean) => {
      const items = focusableIn(panel);
      focusInPanel(last ? items[items.length - 1] : items[0] ?? panel, panel);
    };

    // Initial focus never scrolls, so the panel opens showing its heading.
    (initialFocusRef?.current ?? focusableIn(panel)[0] ?? panel).focus({ preventScroll: true });

    // Keys from inside the modal are handled and stopped by the React tree; this catches the rest, e.g. when
    // the focused control was removed or disabled and focus fell to <body>.
    const onDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!isTop()) return;
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "Tab") {
        event.preventDefault();
        focusEdge(event.shiftKey);
      }
    };
    // Focus that lands outside the modal (and outside its React children) is sent back to the panel.
    const onDocumentFocusIn = (event: FocusEvent) => {
      if (!isTop() || ownFocusEvents.current.has(event)) return;
      focusEdge(false);
    };
    document.addEventListener("keydown", onDocumentKeyDown);
    document.addEventListener("focusin", onDocumentFocusIn);

    return () => {
      document.removeEventListener("keydown", onDocumentKeyDown);
      document.removeEventListener("focusin", onDocumentFocusIn);
      const index = modalStack.lastIndexOf(id);
      if (index !== -1) modalStack.splice(index, 1);
      const returnTarget = [opener, returnFocusRefRef.current?.current, document.getElementById(RETURN_FOCUS_FALLBACK_ID)].find(
        (element) => canReceiveFocus(element) && !panel.contains(element),
      );
      returnTarget?.focus({ preventScroll: true });
    };
  }, [visible, id, initialFocusRef, opener]);

  if (!visible) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (modalStack[modalStack.length - 1] !== id) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    const items = focusableIn(panelRef.current);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    // Wrap when no tabbable element is left in the direction of travel (also from the panel itself or from a
    // tabindex="-1" control after the last one), instead of letting the browser move focus out of the modal.
    const active = document.activeElement ?? document.body;
    const isBefore = (item: HTMLElement) => {
      const position = active.compareDocumentPosition(item);
      return Boolean(position & Node.DOCUMENT_POSITION_PRECEDING) && !(position & Node.DOCUMENT_POSITION_CONTAINS);
    };
    const isAfter = (item: HTMLElement) => Boolean(active.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (event.shiftKey) {
      if (!items.some(isBefore)) {
        event.preventDefault();
        focusInPanel(items[items.length - 1], panelRef.current);
      }
    } else if (!items.some(isAfter)) {
      event.preventDefault();
      focusInPanel(items[0], panelRef.current);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--vt-z-modal)] flex items-center justify-center p-4"
      {...ISOLATED_EVENTS}
      onFocusCapture={(event) => {
        ownFocusEvents.current.add(event.nativeEvent);
      }}
    >
      <div
        className="absolute inset-0 bg-black/30"
        aria-hidden="true"
        data-testid="modal-backdrop"
        onMouseDown={(event) => event.preventDefault()}
        onClick={closeOnBackdrop ? onClose : undefined}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={cn(
          "relative max-h-full overflow-auto rounded-xl bg-surface text-ink shadow-xl",
          className ?? "w-full max-w-sm",
        )}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
