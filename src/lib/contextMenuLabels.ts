export type MenuScope = "node" | "selection";

export function getMenuScope(itemCount: number): MenuScope {
  return itemCount > 1 ? "selection" : "node";
}

export function getMenuTitle(scope: MenuScope): string {
  return scope === "selection" ? "Acciones de la selección" : "Acciones del nodo";
}

export function getFrameMenuTitle(): string {
  return "Acciones del marco";
}

export function getCopyLabel(scope: MenuScope): string {
  return scope === "selection" ? "Copiar selección" : "Copiar nodo";
}

export function getDuplicateLabel(scope: MenuScope): string {
  return scope === "selection" ? "Duplicar selección" : "Duplicar nodo";
}

export function getDeleteLabel(scope: MenuScope): string {
  return scope === "selection" ? "Eliminar selección" : "Eliminar nodo";
}

export function getLinkLabel(scope: MenuScope): string {
  return scope === "selection" ? "Copiar enlace de la selección" : "Copiar enlace del nodo";
}

export function getPresentationLinkLabel(scope: MenuScope): string {
  return scope === "selection"
    ? "Copiar enlace de presentación de la selección"
    : "Copiar enlace de presentación del nodo";
}

export function getCreateFrameLabel(scope: MenuScope): string {
  return scope === "selection"
    ? "Crear marco con la selección"
    : "Crear marco con el nodo";
}
