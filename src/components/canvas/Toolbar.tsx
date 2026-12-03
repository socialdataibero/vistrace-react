"use client";

import { useUIStore } from "@/stores/uiStore";
import { NodeType } from "@/types/nodes";
import { TOOLBAR_NODE_GROUPS } from "@/lib/nodeConfig";
import { APP_ICONS } from "@/lib/iconography";
import ToolbarButton from "./ToolbarButton";

interface Props {
  onAddNode: (type: NodeType, position?: { x: number; y: number }) => string;
}

function GroupLabel({ children }: { children: string }) {
  return (
    <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-500" aria-hidden="true">
      {children}
    </span>
  );
}

export default function Toolbar({ onAddNode }: Props) {
  const toggleDataPanel = useUIStore((s) => s.toggleDataPanel);
  const toggleStylePanel = useUIStore((s) => s.toggleStylePanel);
  const toggleAIPanel = useUIStore((s) => s.toggleAIPanel);
  const toggleHelpGuide = useUIStore((s) => s.toggleHelpGuide);
  const dataPanelOpen = useUIStore((s) => s.dataPanelOpen);

  return (
    <div className="panel canvas-toolbar flex items-stretch gap-2 px-2 py-2" role="toolbar" aria-label="Herramientas del lienzo">
      <div role="group" aria-label="Espacio" className="flex flex-col justify-between rounded-xl border border-gray-100 bg-gray-50/80 px-2 py-1.5">
        <GroupLabel>Espacio</GroupLabel>
        <div className="mt-1 flex items-center gap-1">
          <ToolbarButton
            icon={APP_ICONS.dataPanel}
            label={dataPanelOpen ? "Ocultar panel de datos" : "Mostrar panel de datos"}
            active={dataPanelOpen}
            pressed={dataPanelOpen}
            onClick={toggleDataPanel}
          />
        </div>
      </div>

      {TOOLBAR_NODE_GROUPS.map((group) => (
        <div
          key={group.id}
          role="group"
          aria-label={group.label}
          className="flex flex-col justify-between rounded-xl border border-gray-100 bg-white/90 px-2 py-1.5"
        >
          <GroupLabel>{group.label}</GroupLabel>
          <div className="mt-1 flex items-center gap-1">
            {group.items.map(({ type, icon, label, shortcut }) => (
              <ToolbarButton key={type} icon={icon} label={label} shortcut={shortcut} onClick={() => onAddNode(type)} />
            ))}
          </div>
        </div>
      ))}

      <div role="group" aria-label="Paneles" className="flex flex-col justify-between rounded-xl border border-gray-100 bg-gray-50/80 px-2 py-1.5">
        <GroupLabel>Paneles</GroupLabel>
        <div className="mt-1 flex items-center gap-1">
          <ToolbarButton icon={APP_ICONS.stylePanel} label="Panel de estilo" onClick={toggleStylePanel} />
          <ToolbarButton icon={APP_ICONS.aiAssistant} label="Asistente de IA" onClick={toggleAIPanel} />
        </div>
      </div>

      <div role="group" aria-label="Ayuda" className="flex flex-col justify-between rounded-xl border border-gray-100 bg-gray-50/80 px-2 py-1.5">
        <GroupLabel>Ayuda</GroupLabel>
        <div className="mt-1 flex items-center gap-1">
          <ToolbarButton icon={APP_ICONS.help} label="Guía rápida" onClick={toggleHelpGuide} />
        </div>
      </div>
    </div>
  );
}
