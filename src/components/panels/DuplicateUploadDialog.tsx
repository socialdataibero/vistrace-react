"use client";

import { useEffect, useRef } from "react";

interface DuplicateUploadDialogProps {
  fileName: string;
  existingTable: string;
  onReplace: () => void;
  onKeepBoth: () => void;
  onCancel: () => void;
}

/** Asks what to do when a file with the same name was already uploaded. */
export default function DuplicateUploadDialog({ fileName, existingTable, onReplace, onKeepBoth, onCancel }: DuplicateUploadDialogProps) {
  const firstRef = useRef<HTMLButtonElement>(null);

  // Runs once per dialog so parent re-renders do not move the focus.
  useEffect(() => {
    const opener = document.activeElement;
    firstRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const button = "min-h-11 px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-3 focus-visible:outline-[var(--ink)]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" lang="es">
      <div className="absolute inset-0 bg-[rgb(25_28_29/55%)]" onClick={onCancel} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-upload-title"
        aria-describedby="duplicate-upload-message"
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        className="relative w-full max-w-md border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)]"
      >
        <h2 id="duplicate-upload-title" className="bg-[var(--ink)] px-4 py-3 text-sm font-semibold uppercase tracking-wide text-white [font-family:'Chakra_Petch',system-ui,sans-serif]">
          Ese archivo ya está cargado
        </h2>
        <p id="duplicate-upload-message" className="px-4 py-4 text-sm [overflow-wrap:anywhere]">
          Ya subiste <strong>{fileName}</strong> como la tabla <strong>{existingTable}</strong>. Al reemplazarla, los nodos que la usan
          se recalculan con los datos nuevos. Si conservas ambas, el archivo nuevo se guarda como otra tabla.
        </p>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] px-4 py-3">
          <button type="button" onClick={onCancel} className={`${button} border border-[var(--ink)] bg-white`}>
            Cancelar
          </button>
          <button type="button" onClick={onKeepBoth} className={`${button} border border-[var(--ink)] bg-white`}>
            Conservar ambas
          </button>
          <button ref={firstRef} type="button" onClick={onReplace} className={`${button} ibero-publish-primary`}>
            Reemplazar tabla
          </button>
        </div>
      </div>
    </div>
  );
}
