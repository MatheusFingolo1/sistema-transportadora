import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sistema da transportadora",
  description: "Controle de descargas, fretes e cadastros da transportadora",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full bg-slate-100 text-slate-900">{children}</body>
    </html>
  );
}
