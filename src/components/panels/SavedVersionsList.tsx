"use client";

import type { VersionSnapshot } from "@/types/canvas";

interface Props {
  versions: VersionSnapshot[];
  canvasTitle: string;
  restoredId: string | null;
  onRestore: (id: string) => void;
}

export function formatVersionTime(timestamp: string): string {
  return new Date(timestamp).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
}

/** "Versiones guardadas" section of the canvas menu; marks the version currently on screen (SDI-139 usability #1). */
export default function SavedVersionsList({ versions, canvasTitle, restoredId, onRestore }: Props) {
  if (versions.length === 0) return null;
  return (
    <>
      <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500" id="saved-versions-heading">
        Versiones guardadas
      </div>
      <p className="px-3 pb-1 text-[11px] text-slate-500">Solo en este navegador. Elige una para volver a ella.</p>
      <div className="flex flex-col gap-1 px-2 pb-2" role="group" aria-labelledby="saved-versions-heading">
        {versions.map((version) => {
          const restored = version.id === restoredId;
          const label = version.label?.trim();
          return (
            <button
              key={version.id}
              className={`rounded-lg px-2 py-2 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 ${restored ? "bg-teal-50" : ""}`}
              aria-current={restored ? "true" : undefined}
              onClick={() => onRestore(version.id)}
            >
              <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                {formatVersionTime(version.timestamp)}
                {restored && <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">En pantalla</span>}
              </div>
              {label && label !== canvasTitle && <div className="text-xs text-slate-500">{label}</div>}
            </button>
          );
        })}
      </div>
      <hr className="my-1 border-gray-200" />
    </>
  );
}
