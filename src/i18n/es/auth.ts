// Área "auth" del catálogo — pantallas de acceso y menú de cuenta (paquete help-dialogs).
// Solo textos de accesibilidad y la traducción de códigos de error al mostrarlos (src/lib/authMessages.ts).
export const auth = {
  login: {
    documentTitle: "Iniciar sesión",
    footer: "Sube tus datos, conecta pasos y crea gráficas en segundos.",
  },
  register: {
    documentTitle: "Crear cuenta",
  },
  userMenu: {
    button: "{initials}, cuenta de {name}",
  },
} as const;
