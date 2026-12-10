// Área "toolbar" del catálogo — la llena el paquete toolbar-canvas.
export const toolbar = {
  label: "Agregar pasos",
  stylePanel: "Panel de estilo",
  aiAssistant: "Asistente de IA",
  /** Descripción (no nombre) del botón del asistente cuando está oculto o minimizado. */
  aiAssistantWorking: "El asistente está preparando una respuesta.",
  aiAssistantUnread: "El asistente tiene una respuesta nueva.",
  aiAssistantWaiting: "El asistente espera tu permiso para cambiar tu análisis.",
  /** Aviso para lectores de pantalla al agregar un paso desde la barra inferior. */
  stepAdded: "Se agregó el paso «{label}» y quedó seleccionado.",
  /** Aviso para lectores de pantalla cuando el paso agregado desde la barra quedó conectado al paso elegido. */
  stepAddedConnected: "Se agregó el paso «{label}», conectado a «{source}», y quedó seleccionado.",
} as const;
