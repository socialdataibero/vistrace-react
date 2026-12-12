/**
 * Single source of truth for the keyboard shortcuts and pointer gestures shown in the help.
 * Every entry of SHORTCUT_GROUPS is handled by `useCanvasShortcuts` (or by the SQL/JavaScript editors
 * for "Mod+Enter"); keep both in sync. Mouse/trackpad gestures live in GESTURES, never as shortcuts.
 */
import { t } from "@/i18n";
import { getNodePaletteItem, NODE_SHORTCUTS } from "@/lib/nodeConfig";
import type { NodeType } from "@/types/nodes";

export interface ShortcutEntry {
  id: string;
  label: string;
  /** Alternatives; each combo is a list of key tokens pressed together. */
  combos: string[][];
}

export interface ShortcutGroup {
  id: string;
  title: string;
  shortcuts: ShortcutEntry[];
}

export interface GestureEntry {
  id: string;
  label: string;
  gesture: string;
  keyboardAlternative?: string;
}

const addStepShortcuts: ShortcutEntry[] = Object.entries(NODE_SHORTCUTS)
  .filter((entry): entry is [string, NodeType] => Boolean(entry[1]))
  .map(([key, type]) => ({
    id: `add-${type}`,
    label: t("canvas.shortcuts.addStep", { step: getNodePaletteItem(type).label }),
    combos: [[key.toUpperCase()]],
  }));

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: "general",
    title: t("canvas.shortcuts.groups.general"),
    shortcuts: [
      { id: "undo", label: t("canvas.shortcuts.undo"), combos: [["Mod", "Z"]] },
      { id: "redo", label: t("canvas.shortcuts.redo"), combos: [["Mod", "Shift", "Z"], ["Mod", "Y"]] },
      { id: "help", label: t("canvas.shortcuts.help"), combos: [["?"]] },
      { id: "focus-mode", label: t("canvas.shortcuts.focusMode"), combos: [["Mod", "."]] },
      { id: "close-menus", label: t("canvas.shortcuts.closeMenus"), combos: [["Escape"]] },
    ],
  },
  {
    id: "view",
    title: t("canvas.shortcuts.groups.view"),
    shortcuts: [
      { id: "select-tool", label: t("canvas.shortcuts.selectTool"), combos: [["V"]] },
      { id: "hand-tool", label: t("canvas.shortcuts.handTool"), combos: [["H"]] },
      { id: "hold-space", label: t("canvas.shortcuts.holdSpace"), combos: [["Space"]] },
      // Only "+": on Spanish layouts "=" is Shift+0, which is zoom 100 %.
      { id: "zoom-in", label: t("canvas.shortcuts.zoomIn"), combos: [["+"]] },
      { id: "zoom-out", label: t("canvas.shortcuts.zoomOut"), combos: [["-"]] },
      { id: "zoom-fit", label: t("canvas.shortcuts.zoomFit"), combos: [["Shift", "1"]] },
      { id: "zoom-reset", label: t("canvas.shortcuts.zoomReset"), combos: [["Shift", "0"]] },
      {
        id: "pan-view",
        label: t("canvas.shortcuts.panView"),
        combos: [["ArrowUp"], ["ArrowDown"], ["ArrowLeft"], ["ArrowRight"]],
      },
    ],
  },
  {
    id: "steps",
    title: t("canvas.shortcuts.groups.steps"),
    shortcuts: [
      { id: "copy", label: t("canvas.shortcuts.copy"), combos: [["Mod", "C"]] },
      { id: "paste", label: t("canvas.shortcuts.paste"), combos: [["Mod", "V"]] },
      { id: "duplicate", label: t("canvas.shortcuts.duplicate"), combos: [["Mod", "D"]] },
      { id: "delete", label: t("canvas.shortcuts.delete"), combos: [["Delete"], ["Backspace"]] },
      {
        id: "move",
        label: t("canvas.shortcuts.move"),
        combos: [["ArrowUp"], ["ArrowDown"], ["ArrowLeft"], ["ArrowRight"]],
      },
      { id: "step-menu", label: t("canvas.shortcuts.stepMenu"), combos: [["Shift", "F10"], ["ContextMenu"]] },
      { id: "resize", label: t("canvas.shortcuts.resize"), combos: [["Alt", "Shift", "Arrows"]] },
      { id: "toggle-selection", label: t("canvas.shortcuts.toggleSelection"), combos: [["Shift", "Space"]] },
      { id: "select-all", label: t("canvas.shortcuts.selectAll"), combos: [["Mod", "A"]] },
      { id: "clear-selection", label: t("canvas.shortcuts.clearSelection"), combos: [["Escape"]] },
    ],
  },
  {
    id: "add-steps",
    title: t("canvas.shortcuts.groups.addSteps"),
    shortcuts: [
      { id: "add-step-menu", label: t("canvas.shortcuts.addStepMenu"), combos: [["A"]] },
      ...addStepShortcuts,
    ],
  },
  {
    id: "editor",
    title: t("canvas.shortcuts.groups.editor"),
    shortcuts: [{ id: "run-code", label: t("canvas.shortcuts.runCode"), combos: [["Mod", "Enter"]] }],
  },
];

/** Keys of the «Asistente de IA» message box; handled by `handleKeyDown` in AIPanel.tsx. The help lists them in their own section. */
export const ASSISTANT_SHORTCUTS: ShortcutEntry[] = [
  { id: "assistant-send", label: t("help.shortcuts.assistantSend"), combos: [["Enter"]] },
  { id: "assistant-new-line", label: t("help.shortcuts.assistantNewLine"), combos: [["Shift", "Enter"]] },
];

export const GESTURES: GestureEntry[] = [
  {
    id: "pan",
    label: t("canvas.gestures.pan"),
    gesture: t("canvas.gestures.panGesture"),
    keyboardAlternative: t("canvas.gestures.panKeyboard"),
  },
  {
    id: "zoom",
    label: t("canvas.gestures.zoom"),
    gesture: t("canvas.gestures.zoomGesture"),
    keyboardAlternative: t("canvas.gestures.zoomKeyboard"),
  },
  {
    id: "add-step",
    label: t("canvas.gestures.addStep"),
    gesture: t("canvas.gestures.addStepGesture"),
    keyboardAlternative: t("canvas.gestures.addStepKeyboard"),
  },
  {
    id: "step-menu",
    label: t("canvas.gestures.stepMenu"),
    gesture: t("canvas.gestures.stepMenuGesture"),
    keyboardAlternative: t("canvas.gestures.stepMenuKeyboard"),
  },
  {
    id: "connect",
    label: t("canvas.gestures.connect"),
    gesture: t("canvas.gestures.connectGesture"),
    keyboardAlternative: t("canvas.gestures.connectKeyboard"),
  },
  {
    id: "remove-connection",
    label: t("canvas.gestures.removeConnection"),
    gesture: t("canvas.gestures.removeConnectionGesture"),
    keyboardAlternative: t("canvas.gestures.removeConnectionKeyboard"),
  },
  {
    id: "move-step",
    label: t("canvas.gestures.moveStep"),
    gesture: t("canvas.gestures.moveStepGesture"),
    keyboardAlternative: t("canvas.gestures.moveStepKeyboard"),
  },
  {
    id: "multi-select",
    label: t("canvas.gestures.multiSelect"),
    gesture: t("canvas.gestures.multiSelectGesture"),
    keyboardAlternative: t("canvas.gestures.multiSelectKeyboard"),
  },
  {
    id: "resize",
    label: t("canvas.gestures.resize"),
    gesture: t("canvas.gestures.resizeGesture"),
    keyboardAlternative: t("canvas.gestures.resizeKeyboard"),
  },
];

const MAC_TOKENS: Record<string, string> = {
  Mod: "⌘",
  Shift: "⇧",
  Alt: "⌥",
  Enter: "↩",
  Backspace: "⌫",
};

/** Display text of one key token: "Mod" → "⌘" (Mac) or "Ctrl"; "Shift" → "⇧" or "Mayús"; … */
export function formatKeyToken(token: string, isMac: boolean): string {
  if (isMac && MAC_TOKENS[token]) return MAC_TOKENS[token];
  switch (token) {
    case "Mod":
      return t("canvas.keys.mod");
    case "Shift":
      return t("canvas.keys.shift");
    case "Alt":
      return t("canvas.keys.alt");
    case "Enter":
      return t("canvas.keys.enter");
    case "Space":
      return t("canvas.keys.space");
    case "Delete":
      return t("canvas.keys.delete");
    case "Backspace":
      return t("canvas.keys.backspace");
    case "Escape":
      return t("canvas.keys.escape");
    case "ContextMenu":
      return t("canvas.keys.contextMenu");
    case "Arrows":
      return t("canvas.keys.arrows");
    case "ArrowUp":
      return "↑";
    case "ArrowDown":
      return "↓";
    case "ArrowLeft":
      return "←";
    case "ArrowRight":
      return "→";
    case "-":
      return "−";
    default:
      return token;
  }
}

/** Display text of a whole combo: "⌘⇧Z" on Mac, "Ctrl+Mayús+Z" elsewhere. */
export function formatCombo(combo: string[], isMac: boolean): string {
  return combo.map((token) => formatKeyToken(token, isMac)).join(isMac ? "" : "+");
}

/** True on macOS / iOS browsers (used to pick ⌘ vs Ctrl). Safe on the server. */
export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}
