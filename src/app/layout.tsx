import type { Metadata } from "next";
import IconDefaults from "@/components/ui/IconDefaults";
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
    <html lang="es-MX">
      <body>
        <IconDefaults>{children}</IconDefaults>
      </body>
    </html>
  );
}
