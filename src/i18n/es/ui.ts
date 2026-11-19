// Área "ui" del catálogo — textos de las primitivas Dialog, ModalShell, ContextMenu y Tooltip (paquete foundation).
export const ui = {
  dialog: {
    defaultTitle: {
      info: "Información",
      error: "Algo salió mal",
      warning: "Atención",
      confirm: "¿Quieres continuar?",
    },
    close: "Cerrar diálogo",
  },
  menu: {
    defaultLabel: "Acciones",
  },
  tooltip: {
    shortcut: "Atajo",
  },
} as const;
