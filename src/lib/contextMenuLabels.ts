import { t } from "@/i18n";

export type MenuScope = "node" | "selection";

export function getMenuScope(itemCount: number): MenuScope {
  return itemCount > 1 ? "selection" : "node";
}

export function getMenuTitle(scope: MenuScope): string {
  return scope === "selection" ? t("canvas.contextMenu.selectionTitle") : t("canvas.contextMenu.nodeTitle");
}

export function getFrameMenuTitle(): string {
  return t("canvas.contextMenu.frameTitle");
}

export function getCopyLabel(scope: MenuScope): string {
  return scope === "selection" ? t("canvas.contextMenu.copySelection") : t("canvas.contextMenu.copyNode");
}

export function getDuplicateLabel(scope: MenuScope): string {
  return scope === "selection" ? t("canvas.contextMenu.duplicateSelection") : t("canvas.contextMenu.duplicateNode");
}

export function getDeleteLabel(scope: MenuScope): string {
  return scope === "selection" ? t("canvas.contextMenu.deleteSelection") : t("canvas.contextMenu.deleteNode");
}

export function getLinkLabel(scope: MenuScope): string {
  return scope === "selection" ? t("canvas.contextMenu.linkSelection") : t("canvas.contextMenu.linkNode");
}

export function getPresentationLinkLabel(scope: MenuScope): string {
  return scope === "selection"
    ? t("canvas.contextMenu.presentationLinkSelection")
    : t("canvas.contextMenu.presentationLinkNode");
}

export function getCreateFrameLabel(scope: MenuScope): string {
  return scope === "selection"
    ? t("canvas.contextMenu.createFrameSelection")
    : t("canvas.contextMenu.createFrameNode");
}
