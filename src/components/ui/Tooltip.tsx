"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { t } from "@/i18n";

export type TooltipPlacement = "top" | "bottom" | "left" | "right";

export interface TooltipProps {
  /** Visible text (Spanish). In "label" mode it is also the child's accessible name. */
  label: string;
  /** Shortcut shown as <kbd>, e.g. "⌘K". */
  shortcut?: string;
  /** Value for aria-keyshortcuts on the child, e.g. "Meta+K". */
  ariaKeyShortcuts?: string;
  /** "label" (default): names an icon-only child. "description": extra info linked with aria-describedby. */
  mode?: "label" | "description";
  placement?: TooltipPlacement;
  disabled?: boolean;
  /** Exactly one focusable element (button, a, input…). */
  children: ReactElement;
}

const HOVER_DELAY_MS = 150;
/** Time to move the pointer from the trigger onto the bubble (WCAG 1.4.13 "hoverable"). */
const HIDE_DELAY_MS = 100;
const WARM_UP_MS = 300;
const GAP = 6;
const VIEWPORT_MARGIN = 8;

let lastHiddenAt = 0;
/** The tooltip that is open right now: only one is open at a time. */
let current: { owner: object; hide: () => void } | null = null;

/** Warm-up: moving from one tooltip to the next skips the hover delay. */
function recentlyHidden() {
  return current !== null || Date.now() - lastHiddenAt < WARM_UP_MS;
}

const subscribeNoop = () => () => {};
const useIsClient = () => useSyncExternalStore(subscribeNoop, () => true, () => false);

interface Rect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const OPPOSITE: Record<TooltipPlacement, TooltipPlacement> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** Fixed-position coordinates for the bubble: flips when there is no room and clamps to the viewport. */
export function computeTooltipPosition(
  trigger: Rect,
  bubble: { width: number; height: number },
  preferred: TooltipPlacement,
  viewport: { width: number; height: number },
): { top: number; left: number; placement: TooltipPlacement } {
  const room: Record<TooltipPlacement, number> = {
    top: trigger.top - VIEWPORT_MARGIN,
    bottom: viewport.height - trigger.bottom - VIEWPORT_MARGIN,
    left: trigger.left - VIEWPORT_MARGIN,
    right: viewport.width - trigger.right - VIEWPORT_MARGIN,
  };
  const needed = (side: TooltipPlacement) =>
    (side === "top" || side === "bottom" ? bubble.height : bubble.width) + GAP;
  let placement = preferred;
  if (room[preferred] < needed(preferred) && room[OPPOSITE[preferred]] > room[preferred]) {
    placement = OPPOSITE[preferred];
  }

  let top: number;
  let left: number;
  if (placement === "top" || placement === "bottom") {
    top = placement === "top" ? trigger.top - GAP - bubble.height : trigger.bottom + GAP;
    left = trigger.left + trigger.width / 2 - bubble.width / 2;
  } else {
    left = placement === "left" ? trigger.left - GAP - bubble.width : trigger.right + GAP;
    top = trigger.top + trigger.height / 2 - bubble.height / 2;
  }

  const clamp = (value: number, size: number, max: number) =>
    Math.max(VIEWPORT_MARGIN, Math.min(value, max - size - VIEWPORT_MARGIN));
  return {
    top: clamp(top, bubble.height, viewport.height),
    left: clamp(left, bubble.width, viewport.width),
    placement,
  };
}

function hasTextContent(node: ReactNode): boolean {
  if (typeof node === "string") return node.trim().length > 0;
  if (typeof node === "number") return true;
  if (Array.isArray(node)) return node.some(hasTextContent);
  if (isValidElement<{ children?: ReactNode; "aria-hidden"?: unknown }>(node)) {
    const hidden = node.props["aria-hidden"];
    if (hidden === true || hidden === "true") return false;
    return hasTextContent(node.props.children);
  }
  return false;
}

function isFocusVisible(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** Attaches `value` to a ref and returns how to detach it, honouring React 19 cleanup-returning callback refs. */
function attachRef<T>(ref: Ref<T> | undefined, value: T): () => void {
  if (typeof ref === "function") {
    const cleanup = ref(value);
    return typeof cleanup === "function" ? cleanup : () => ref(null);
  }
  if (ref) {
    (ref as { current: T | null }).current = value;
    return () => {
      (ref as { current: T | null }).current = null;
    };
  }
  return () => {};
}

type ChildProps = {
  ref?: Ref<HTMLElement>;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-keyshortcuts"?: string;
  children?: ReactNode;
  onPointerEnter?: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave?: (event: PointerEvent<HTMLElement>) => void;
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onFocus?: (event: FocusEvent<HTMLElement>) => void;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
};

export default function Tooltip({
  label,
  shortcut,
  ariaKeyShortcuts,
  mode = "label",
  placement = "top",
  disabled = false,
  children,
}: TooltipProps) {
  const child = Children.only(children) as ReactElement<ChildProps>;
  const childProps = child.props;
  const childRef = childProps.ref;
  const id = useId();
  const isClient = useIsClient();
  const triggerRef = useRef<HTMLElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef(false);
  const [open, setOpen] = useState(false);

  const blocked = disabled || Boolean(childProps.disabled) || !label;
  if (blocked && open) setOpen(false);
  const visible = open && !blocked && isClient;

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    if (openRef.current) lastHiddenAt = Date.now();
    openRef.current = false;
    if (current?.owner === openRef) current = null;
    setOpen(false);
  }, [clearTimer]);

  const show = useCallback(() => {
    clearTimer();
    if (current && current.owner !== openRef) current.hide();
    current = { owner: openRef, hide };
    openRef.current = true;
    setOpen(true);
  }, [clearTimer, hide]);

  const mergedRef = useCallback(
    (node: HTMLElement) => {
      triggerRef.current = node;
      const detachChild = attachRef(childRef, node);
      return () => {
        triggerRef.current = null;
        detachChild();
        // A ref swap detaches and re-attaches in the same commit; only a real unmount leaves it empty.
        queueMicrotask(() => {
          if (!triggerRef.current) hide();
        });
      };
    },
    [childRef, hide],
  );

  const scheduleShow = useCallback(() => {
    clearTimer();
    if (openRef.current) return;
    if (recentlyHidden()) show();
    else timerRef.current = setTimeout(show, HOVER_DELAY_MS);
  }, [clearTimer, show]);

  const scheduleHide = useCallback(() => {
    clearTimer();
    if (!openRef.current) return;
    timerRef.current = setTimeout(hide, HIDE_DELAY_MS);
  }, [clearTimer, hide]);

  const dismissOnEscape = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (!openRef.current) return;
      event.stopPropagation();
      hide();
    },
    [hide],
  );

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", hide, { capture: true, passive: true });
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", hide, { capture: true });
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [visible, hide]);

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const bubble = bubbleRef.current;
    if (!visible || !trigger || !bubble) return;
    const position = computeTooltipPosition(
      trigger.getBoundingClientRect(),
      { width: bubble.offsetWidth, height: bubble.offsetHeight },
      placement,
      { width: window.innerWidth, height: window.innerHeight },
    );
    bubble.style.top = `${position.top}px`;
    bubble.style.left = `${position.left}px`;
    bubble.dataset.placement = position.placement;
  }, [visible, placement, label, shortcut]);

  const hasOwnName = Boolean(
    childProps["aria-label"] || childProps["aria-labelledby"] || hasTextContent(childProps.children),
  );
  const descriptionId = `${id}-description`;
  const describedBy = mode === "description" && isClient
    ? [childProps["aria-describedby"], descriptionId].filter(Boolean).join(" ")
    : childProps["aria-describedby"];

  // The handlers below only touch refs when the events fire; the compiler cannot tell that through cloneElement.
  // eslint-disable-next-line react-hooks/refs
  const trigger = cloneElement(child, {
    ref: mergedRef,
    "aria-label": mode === "label" && !hasOwnName ? label : childProps["aria-label"],
    "aria-describedby": describedBy,
    "aria-keyshortcuts": childProps["aria-keyshortcuts"] ?? ariaKeyShortcuts,
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      childProps.onPointerEnter?.(event);
      if (event.pointerType === "touch" || blocked) return;
      scheduleShow();
    },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      childProps.onPointerLeave?.(event);
      scheduleHide();
    },
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      childProps.onPointerDown?.(event);
      hide();
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      childProps.onFocus?.(event);
      if (!blocked && isFocusVisible(event.currentTarget)) show();
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      childProps.onBlur?.(event);
      hide();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      childProps.onKeyDown?.(event);
      if (event.key === "Escape") dismissOnEscape(event);
    },
  });

  return (
    <>
      {trigger}
      {isClient && mode === "description"
        ? createPortal(
            <span id={descriptionId} className="sr-only">
              {shortcut ? `${label} (${t("ui.tooltip.shortcut")}: ${shortcut})` : label}
            </span>,
            document.body,
          )
        : null}
      {visible
        ? createPortal(
            <div
              ref={bubbleRef}
              role="tooltip"
              aria-hidden="true"
              className="vt-tooltip"
              style={{ top: 0, left: 0 }}
              onPointerEnter={clearTimer}
              onPointerLeave={scheduleHide}
              onPointerDown={hide}
            >
              {label}
              {shortcut ? <kbd>{shortcut}</kbd> : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
