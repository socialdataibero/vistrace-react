import type { Metadata } from "next";
import IconDefaults from "@/components/ui/IconDefaults";
import UiThemeSync from "@/components/ui/UiThemeSync";
import { DEFAULT_UI_THEME, UI_THEME_BOOT_SCRIPT } from "@/lib/uiTheme";
import "@/styles/index.css";

export const metadata: Metadata = {
  title: "vistrace",
  description: "Lienzo de análisis visual de datos con flujo reactivo, DuckDB y asistencia de IA.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The server renders the default look; the script in <head> sets the look stored on the device before the first
    // paint (it may remove or add data-vt-theme), so React must not warn about that one attribute of <html>.
    <html lang="es-MX" data-vt-theme={DEFAULT_UI_THEME === "mono" ? "mono" : undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: UI_THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <UiThemeSync />
        <IconDefaults>{children}</IconDefaults>
      </body>
    </html>
  );
}
