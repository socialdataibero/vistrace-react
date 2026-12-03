import type { Metadata } from "next";
import "./globals.css";
import DecorativeIcons from "@/components/ui/DecorativeIcons";

export const metadata: Metadata = {
  title: "vistrace",
  description: "Visual data analysis canvas with reactive dataflow, DuckDB and AI-assisted workflows.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>
        <DecorativeIcons>{children}</DecorativeIcons>
      </body>
    </html>
  );
}
