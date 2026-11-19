"use client";

import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { t } from "@/i18n";
import ModalShell from "./ModalShell";

interface SaveVersionDialogProps {
  open: boolean;
  /** Suggested name, e.g. "<título> · <fecha>". */
  defaultLabel: string;
  onSave: (label: string) => void;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/** Asks for the name of a saved version. Mount it only while open so the field starts from defaultLabel. */
export default function SaveVersionDialog({ open, defaultLabel, onSave, onClose, returnFocusRef }: SaveVersionDialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const helpId = `${id}-help`;
  const inputId = `${id}-input`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState(defaultLabel);
  const trimmed = label.trim();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    onSave(trimmed);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={helpId}
      initialFocusRef={inputRef}
      returnFocusRef={returnFocusRef}
    >
      <form onSubmit={handleSubmit}>
        <div className="p-5">
          <h2 id={titleId} className="text-sm font-semibold text-ink">
            {t("shell.versions.dialogTitle")}
          </h2>
          <label htmlFor={inputId} className="mt-3 block text-xs font-medium text-ink-secondary">
            {t("shell.versions.nameLabel")}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            required
            aria-describedby={helpId}
            className="mt-1 w-full rounded-md border border-border-strong px-2 py-1.5 text-sm text-ink placeholder:text-ink-subtle"
          />
          <p id={helpId} className="mt-2 text-xs text-ink-muted">
            {t("shell.versions.nameHelp")} {t("shell.versions.helper")}
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 bg-surface-subtle px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-ink-secondary transition-colors hover:bg-slate-200"
          >
            {t("common.actions.cancel")}
          </button>
          <button
            type="submit"
            disabled={!trimmed}
            className="rounded-lg bg-accent-strong px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t("shell.versions.saveButton")}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
