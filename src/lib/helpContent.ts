/**
 * Assembles the help content for the dialog. All copy lives in the "help" and "nodeTypes" areas of the
 * catalog (src/i18n/es); this module only decides order and structure.
 */
import type { IconType } from "react-icons";
import { t, type MessageKey } from "@/i18n";
import type { HelpTab } from "@/lib/helpState";
import { getNodeTypeIcon } from "@/lib/iconography";
import { CODE_CHART_PALETTE_ITEM, getNodePaletteItem } from "@/lib/nodeConfig";
import type { NodeType } from "@/types/nodes";

export const HELP_TABS: readonly HelpTab[] = ["primeros-pasos", "tipos-de-paso", "atajos", "preguntas"];

export function getHelpTabLabel(tab: HelpTab): string {
  return t(`help.dialog.tabs.${tab}`);
}

export interface HelpItem {
  id: string;
  title: string;
  body: string;
}

const STEP_IDS = ["data", "source", "prepare", "view", "save", "assistant"] as const;

export function getGettingStartedSteps(): HelpItem[] {
  return STEP_IDS.map((id) => ({
    id,
    title: t(`help.gettingStarted.steps.${id}.title`),
    body: t(`help.gettingStarted.steps.${id}.body`),
  }));
}

const FAQ_IDS = ["autosave", "versions", "several", "openCopy", "share", "assistant", "permission", "assistantData", "ibero", "support"] as const;

export function getFaqItems(): HelpItem[] {
  return FAQ_IDS.map((id) => ({
    id,
    title: t(`help.faq.items.${id}.q`),
    body: t(`help.faq.items.${id}.a`),
  }));
}

export interface StepTypeEntry {
  /** Unique among the entries (a step type can have more than one kind). */
  key: string;
  type: NodeType;
  label: string;
  description: string;
  icon: IconType;
  /** Single letter that adds the step from the keyboard, when there is one. */
  shortcut?: string;
}

const GLOSSARY_ORDER: readonly NodeType[] = ["from", "table", "group", "join", "distinct", "controls", "chart", "sql", "javascript"];

export function getStepTypeGlossary(): StepTypeEntry[] {
  return GLOSSARY_ORDER.flatMap((type): StepTypeEntry[] => {
    const entry: StepTypeEntry = {
      key: type,
      type,
      label: t(`nodeTypes.types.${type}.label`),
      description:
        type === "controls" || type === "javascript"
          ? t(`help.stepTypes.descriptions.${type}`)
          : t(`nodeTypes.types.${type}.description`),
      icon: getNodeTypeIcon(type),
      shortcut: getNodePaletteItem(type).shortcut,
    };
    if (type !== "javascript") return [entry];
    // «Crear gráfica desde código» is a chart step with its own name: listed last, in «Avanzado», right after «JavaScript (avanzado)».
    const { key, label, description, icon } = CODE_CHART_PALETTE_ITEM;
    return [entry, { key, type: CODE_CHART_PALETTE_ITEM.type, label, description, icon }];
  });
}

export function getExtraConcepts(): HelpItem[] {
  return (["pages", "frames", "style"] as const).map((id) => ({
    id,
    title: t(`help.stepTypes.extra.${id}.title` satisfies MessageKey),
    body: t(`help.stepTypes.extra.${id}.body` satisfies MessageKey),
  }));
}

export function getAssistantConcepts(): HelpItem[] {
  return (["proposal", "javascript"] as const).map((id) => ({
    id,
    title: t(`help.stepTypes.assistantExtra.${id}.title` satisfies MessageKey),
    body: t(`help.stepTypes.assistantExtra.${id}.body` satisfies MessageKey),
  }));
}

/** True on Apple platforms, where shortcuts use ⌘ instead of Ctrl. */
export function detectIsMac(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "";
  return /mac|iphone|ipad|ipod/i.test(platform || navigator.userAgent);
}
