"use client";

import { LuPalette } from "react-icons/lu";
import { useUIStore } from "@/stores/uiStore";

export default function StylePanel() {
  const toggleStylePanel = useUIStore((s) => s.toggleStylePanel);

  return (
    <div className="panel w-56">
      <div className="flex items-center justify-between border-b border-gray-200 px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Estilo</span>
        <button onClick={toggleStylePanel} aria-label="Cerrar panel de estilo" className="text-gray-500 hover:text-gray-600 text-sm">✕</button>
      </div>
      <div className="p-3 flex flex-col items-center justify-center gap-2 text-center py-8">
        <LuPalette className="h-8 w-8 text-gray-300" />
        <p className="text-xs text-gray-500">Los controles de estilo aún no están disponibles.</p>
        <p className="text-[10px] text-gray-500">Más adelante podrás cambiar la apariencia de cada nodo aquí.</p>
      </div>
    </div>
  );
}
