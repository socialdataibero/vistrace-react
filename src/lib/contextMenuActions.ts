import { createContextMenuSeparator, ContextMenuItem } from "@/lib/contextMenu";
import {
  getCopyLabel,
  getCreateFrameLabel,
  getDeleteLabel,
  getDuplicateLabel,
  getLinkLabel,
  getPresentationLinkLabel,
  MenuScope,
} from "@/lib/contextMenuLabels";
import { APP_ICONS, getNodeTypeIcon } from "@/lib/iconography";
import { formatCombo, isMacPlatform } from "@/lib/shortcutsCatalog";
import { t } from "@/i18n";

// Only hints for keys that useCanvasShortcuts really handles.
function shortcutHints() {
  const isMac = isMacPlatform();
  return {
    copy: formatCombo(["Mod", "C"], isMac),
    duplicate: formatCombo(["Mod", "D"], isMac),
    delete: formatCombo([isMac ? "Backspace" : "Delete"], isMac),
  };
}

interface BuildNodeOptionsMenuItemsParams {
  scope: MenuScope;
  onCopy: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function buildNodeOptionsMenuItems({
  scope,
  onCopy,
  onDuplicate,
  onDelete,
}: BuildNodeOptionsMenuItemsParams): ContextMenuItem[] {
  const hints = shortcutHints();
  return [
    {
      type: "item",
      icon: APP_ICONS.copy,
      label: getCopyLabel(scope),
      shortcut: hints.copy,
      onSelect: onCopy,
    },
    {
      type: "item",
      icon: APP_ICONS.duplicate,
      label: getDuplicateLabel(scope),
      shortcut: hints.duplicate,
      onSelect: onDuplicate,
    },
    createContextMenuSeparator(),
    {
      type: "item",
      icon: APP_ICONS.delete,
      label: getDeleteLabel(scope),
      shortcut: hints.delete,
      danger: true,
      onSelect: onDelete,
    },
  ];
}

interface BuildNodeContextMenuItemsParams {
  scope: MenuScope;
  onDuplicate: () => void;
  onCopy: () => void;
  onMakeChart: () => void;
  onViewTable: () => void;
  onCopyLink: () => void;
  onCopyPresentationLink: () => void;
  onCreateFrame: () => void;
  onDelete: () => void;
}

export function buildNodeContextMenuItems({
  scope,
  onDuplicate,
  onCopy,
  onMakeChart,
  onViewTable,
  onCopyLink,
  onCopyPresentationLink,
  onCreateFrame,
  onDelete,
}: BuildNodeContextMenuItemsParams): ContextMenuItem[] {
  const hints = shortcutHints();
  return [
    {
      type: "item",
      icon: APP_ICONS.duplicate,
      label: getDuplicateLabel(scope),
      shortcut: hints.duplicate,
      onSelect: onDuplicate,
    },
    {
      type: "item",
      icon: APP_ICONS.copy,
      label: getCopyLabel(scope),
      shortcut: hints.copy,
      onSelect: onCopy,
    },
    createContextMenuSeparator(),
    {
      type: "item",
      icon: getNodeTypeIcon("chart"),
      label: t("nodeTypes.types.chart.label"),
      onSelect: onMakeChart,
    },
    {
      type: "item",
      icon: getNodeTypeIcon("table"),
      label: t("nodeTypes.types.table.label"),
      onSelect: onViewTable,
    },
    createContextMenuSeparator(),
    {
      type: "item",
      icon: APP_ICONS.link,
      label: getLinkLabel(scope),
      onSelect: onCopyLink,
    },
    {
      type: "item",
      icon: APP_ICONS.presentationLink,
      label: getPresentationLinkLabel(scope),
      onSelect: onCopyPresentationLink,
    },
    {
      type: "item",
      icon: APP_ICONS.frame,
      label: getCreateFrameLabel(scope),
      onSelect: onCreateFrame,
    },
    createContextMenuSeparator(),
    {
      type: "item",
      icon: APP_ICONS.delete,
      label: getDeleteLabel(scope),
      shortcut: hints.delete,
      danger: true,
      onSelect: onDelete,
    },
  ];
}

interface BuildFrameContextMenuItemsParams {
  onRename: () => void;
  onCopyLink: () => void;
  onCopyPresentationLink: () => void;
  onDelete: () => void;
}

export function buildFrameContextMenuItems({
  onRename,
  onCopyLink,
  onCopyPresentationLink,
  onDelete,
}: BuildFrameContextMenuItemsParams): ContextMenuItem[] {
  return [
    {
      type: "item",
      icon: APP_ICONS.rename,
      label: t("canvas.contextMenu.renameFrame"),
      onSelect: onRename,
    },
    {
      type: "item",
      icon: APP_ICONS.link,
      label: t("canvas.contextMenu.copyFrameLink"),
      onSelect: onCopyLink,
    },
    {
      type: "item",
      icon: APP_ICONS.presentationLink,
      label: t("canvas.contextMenu.copyFramePresentationLink"),
      onSelect: onCopyPresentationLink,
    },
    createContextMenuSeparator(),
    {
      type: "item",
      icon: APP_ICONS.delete,
      label: t("canvas.contextMenu.deleteFrame"),
      danger: true,
      onSelect: onDelete,
    },
  ];
}
