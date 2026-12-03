"use client";

import type { IconType } from "react-icons";

interface Props {
  icon: IconType;
  label: string;
  shortcut?: string;
  active?: boolean;
  pressed?: boolean;
  onClick: () => void;
}

/** Toolbar icon button whose tooltip shows at once on hover and on keyboard focus (SDI-139 a11y #2, usability "Reconocimiento"). */
export default function ToolbarButton({ icon: Icon, label, shortcut, active, pressed, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`toolbar-btn group relative ${active ? "active" : ""}`}
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
    >
      <Icon className="h-4 w-4" aria-hidden="true" focusable="false" />
      <span
        role="tooltip"
        className="toolbar-tooltip pointer-events-none absolute -top-8 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded bg-gray-800 px-2 py-1 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
        {shortcut && <kbd className="ml-1 rounded bg-gray-600 px-1 text-[10px]">{shortcut}</kbd>}
      </span>
    </button>
  );
}
