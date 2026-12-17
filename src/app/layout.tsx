import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Rota do Sudeste", template: "%s · Rota do Sudeste" },
  description: "Rota do Sudeste: programação de viagens, descargas, estoque dos postos e conciliação",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full bg-slate-100 text-slate-900 [background-image:radial-gradient(circle_at_top_right,rgba(245,158,11,0.06),transparent_40%)]">{children}</body>
    </html>
  );
}
