"use client";

import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import type { IconType } from "react-icons";
import { cn } from "@/lib/utils";
import Tooltip, { type TooltipPlacement } from "./Tooltip";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "aria-pressed" | "children" | "type"> {
  /** Accessible name and tooltip text (Spanish). Required: icon-only buttons must have a name. */
  label: string;
  /** Icon component (react-icons). Alternatively pass the icon as children. */
  icon?: IconType;
  children?: ReactNode;
  /** Toggle state → aria-pressed. Leave undefined for plain buttons. */
  pressed?: boolean;
  /** Shortcut shown in the tooltip, e.g. "F" or "⌘K". */
  shortcut?: string;
  /** aria-keyshortcuts value, e.g. "Shift+0". */
  ariaKeyShortcuts?: string;
  tooltipPlacement?: TooltipPlacement;
  /** "sm" 24px, "md" 32px (default), "lg" 36px. */
  size?: "sm" | "md" | "lg";
  type?: "button" | "submit" | "reset";
  ref?: Ref<HTMLButtonElement>;
}

const SIZES = {
  sm: "h-6 w-6 min-h-6 min-w-6",
  md: "h-8 w-8 min-h-6 min-w-6",
  lg: "h-9 w-9 min-h-6 min-w-6",
} as const;

export default function IconButton({
  label,
  icon: Icon,
  children,
  pressed,
  shortcut,
  ariaKeyShortcuts,
  tooltipPlacement,
  size = "md",
  type = "button",
  className,
  ref,
  ...buttonProps
}: IconButtonProps) {
  return (
    <Tooltip label={label} shortcut={shortcut} ariaKeyShortcuts={ariaKeyShortcuts} placement={tooltipPlacement}>
      <button
        {...buttonProps}
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={pressed}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors",
          "hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50",
          // Pressed must differ from idle and hover by more than a tint: solid teal (5.5:1 against white) + white icon.
          // A chosen state keeps its colour in the greyscale theme (chosen-* tokens, never accent-*).
          "aria-pressed:bg-chosen-strong aria-pressed:text-white",
          "aria-pressed:hover:bg-chosen-strong-hover aria-pressed:hover:text-white",
          SIZES[size],
          className,
        )}
      >
        <span aria-hidden="true" className="inline-flex items-center justify-center">
          {Icon ? <Icon className="h-4 w-4" aria-hidden="true" focusable="false" /> : null}
          {children}
        </span>
      </button>
    </Tooltip>
  );
}
