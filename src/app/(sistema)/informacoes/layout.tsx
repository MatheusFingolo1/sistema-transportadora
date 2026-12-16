import Link from "next/link";
import { obterUsuario } from "@/lib/auth";

export default async function LayoutInformacoes({ children }: LayoutProps<"/informacoes">) {
  const usuario = await obterUsuario();
  const abas = [
    { href: "/informacoes/caminhoes", texto: "Caminhões", mostrar: usuario.papel === "admin" || usuario.papel === "motorista" },
    { href: "/informacoes/motoristas", texto: "Motoristas", mostrar: usuario.papel === "admin" },
    { href: "/informacoes/postos", texto: "Postos", mostrar: true },
    { href: "/informacoes/bases", texto: "Bases", mostrar: true },
    { href: "/informacoes/produtos", texto: "Produtos", mostrar: true },
  ];
  return (
    <div>
      <nav className="mb-6 flex flex-wrap gap-2 border-b border-slate-300 pb-2 text-sm">
        <span className="mr-2 py-1.5 font-semibold text-slate-500">Informações:</span>
        {abas
          .filter((a) => a.mostrar)
          .map((a) => (
            <Link key={a.href} href={a.href} className="rounded-md bg-white px-3 py-1.5 font-medium text-slate-700 shadow-sm hover:bg-blue-50">
              {a.texto}
            </Link>
          ))}
      </nav>
      {children}
    </div>
  );
}
