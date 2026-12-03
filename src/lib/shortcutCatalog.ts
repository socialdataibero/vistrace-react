import { NODE_PALETTE_ITEMS } from "@/lib/nodeConfig";

export interface ShortcutItem {
  keys: string;
  desc: string;
}

export interface ShortcutSection {
  title: string;
  items: ShortcutItem[];
}

/** Platform modifier label: ⌘ on Apple devices, Ctrl elsewhere. */
export function modifierKey(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  return /Mac|iPhone|iPad/i.test(userAgent) ? "⌘" : "Ctrl";
}

/**
 * Only real keyboard shortcuts handled by useCanvasShortcuts are listed as such; mouse gestures go in their own
 * section so the list never claims a click is a keyboard shortcut (SDI-139 usability #12).
 */
export function buildShortcutSections(mod: string): ShortcutSection[] {
  const nodeItems = Object.values(NODE_PALETTE_ITEMS)
    .filter((item) => item.shortcut)
    .map((item) => ({ keys: item.shortcut!, desc: `Agregar «${item.label}»` }));
  return [
    { title: "Agregar nodos", items: nodeItems },
    {
      title: "Editar",
      items: [
        { keys: `${mod} + C`, desc: "Copiar nodos seleccionados" },
        { keys: `${mod} + V`, desc: "Pegar nodos" },
        { keys: `${mod} + D`, desc: "Duplicar nodos seleccionados" },
        { keys: "Supr / ⌫", desc: "Eliminar la selección" },
        { keys: `${mod} + Z`, desc: "Deshacer" },
        { keys: `${mod} + Shift + Z`, desc: "Rehacer" },
      ],
    },
    {
      title: "Lienzo",
      items: [
        { keys: "H", desc: "Herramienta mano (mover el lienzo)" },
        { keys: "V", desc: "Herramienta selección" },
        { keys: "Espacio (mantener)", desc: "Mover el lienzo mientras arrastras" },
        { keys: "Shift + 0", desc: "Restablecer zoom y posición" },
        { keys: `${mod} + .`, desc: "Modo enfoque (ocultar paneles)" },
        { keys: `${mod} + Enter`, desc: "Ejecutar la consulta SQL" },
        { keys: "Esc", desc: "Cerrar menús" },
      ],
    },
  ];
}

export const MOUSE_GESTURES: ShortcutItem[] = [
  { keys: "Rueda / dos dedos", desc: "Mover el lienzo" },
  { keys: "Ctrl o ⌘ + rueda, pellizco", desc: "Acercar o alejar" },
  { keys: "Arrastrar desde un puerto", desc: "Conectar nodos" },
  { keys: "Clic derecho", desc: "Menú para agregar nodos" },
];
