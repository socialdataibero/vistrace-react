"use client";

import { useId, useRef, type ReactNode, type RefObject } from "react";
import type { IconType } from "react-icons";
import { LuCircleHelp, LuCircleX, LuInfo, LuTriangleAlert } from "react-icons/lu";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import ModalShell from "./ModalShell";

type DialogType = "info" | "error" | "warning" | "confirm";

interface DialogProps {
  open: boolean;
  title: string;
  message: string;
  type?: DialogType;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Color of the main button of a "confirm" dialog: "danger" (default, destructive) or "primary". */
  confirmTone?: "danger" | "primary";
  onConfirm?: () => void;
  onClose: () => void;
  /** Extra content rendered under the message. */
  children?: ReactNode;
  /** Where focus goes on close when the element that opened the dialog is gone (see ModalShell). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

const ICONS: Record<DialogType, IconType> = {
  info: LuInfo,
  error: LuCircleX,
  warning: LuTriangleAlert,
  confirm: LuCircleHelp,
};

const ICON_COLORS: Record<DialogType, string> = {
  info: "text-info-ink bg-blue-50",
  error: "text-danger-ink bg-red-50",
  warning: "text-warning-ink bg-amber-50",
  confirm: "text-ink-muted bg-slate-100",
};

const BUTTON_TONES = {
  danger: "bg-danger-strong hover:bg-danger-strong-hover",
  primary: "bg-accent-strong hover:bg-accent-strong-hover",
} as const;

export default function Dialog({
  open,
  title,
  message,
  type = "info",
  confirmLabel = t("common.actions.accept"),
  cancelLabel = t("common.actions.cancel"),
  confirmTone,
  onConfirm,
  onClose,
  children,
  returnFocusRef,
}: DialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const messageId = `${id}-message`;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const isConfirm = type === "confirm";
  const tone = isConfirm ? (confirmTone ?? "danger") : "primary";
  const Icon = ICONS[type];

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={message ? messageId : undefined}
      initialFocusRef={isConfirm ? cancelRef : confirmRef}
      returnFocusRef={returnFocusRef}
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full", ICON_COLORS[type])}
          >
            <Icon className="h-4 w-4" aria-hidden="true" focusable="false" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-sm font-semibold text-ink">
              {title || t(`ui.dialog.defaultTitle.${type}`)}
            </h2>
            {message ? (
              <p id={messageId} className="mt-1 text-sm leading-relaxed text-ink-muted">
                {message}
              </p>
            ) : null}
            {children}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 bg-surface-subtle px-5 py-3">
        {isConfirm ? (
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-ink-secondary transition-colors hover:bg-slate-200"
          >
            {cancelLabel}
          </button>
        ) : null}
        <button
          ref={confirmRef}
          type="button"
          onClick={() => {
            onConfirm?.();
            onClose();
          }}
          className={cn("rounded-lg px-3 py-1.5 text-sm font-medium text-white transition-colors", BUTTON_TONES[tone])}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
