"use client";

import { useEffect, useId, useRef } from "react";

interface DialogProps {
  open: boolean;
  title: string;
  message: string;
  type?: "info" | "error" | "warning" | "confirm";
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  onClose: () => void;
}

export default function Dialog({
  open,
  title,
  message,
  type = "info",
  confirmLabel = "Aceptar",
  cancelLabel = "Cancelar",
  onConfirm,
  onClose,
}: DialogProps) {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    dialog.showModal();
    (cancelRef.current ?? confirmRef.current)?.focus();
    return () => dialog.close();
  }, [open]);

  const close = () => {
    dialogRef.current?.close();
    onClose();
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className="canvas-notice"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const first = cancelRef.current ?? confirmRef.current;
        const last = confirmRef.current;
        if (event.target !== (event.shiftKey ? first : last)) return;
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }}
    >
      <div>
        <h2 id={titleId} className="canvas-notice-title">{title}</h2>
        <p id={messageId} className="canvas-notice-message">{message}</p>
        <div className="canvas-notice-actions">
          {type === "confirm" && (
            <button ref={cancelRef} onClick={close}>{cancelLabel}</button>
          )}
          <button
            ref={confirmRef}
            className={type === "confirm" ? "canvas-notice-danger" : "canvas-notice-primary"}
            onClick={() => {
              close();
              onConfirm?.();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
