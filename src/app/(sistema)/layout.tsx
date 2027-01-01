import Link from "next/link";
import { obterUsuario, NOME_PAPEL } from "@/lib/auth";
import { sair } from "@/lib/acoes/login";
import { Marca } from "@/components/marca";
import { MenuPrincipal } from "@/components/menu-principal";

export default async function LayoutSistema({ children }: LayoutProps<"/">) {
  const usuario = await obterUsuario();

  const admin = usuario.papel === "admin";
  const links = [
    { href: "/", texto: "Início", mostrar: true },
    { href: "/informacoes", texto: "Informações", mostrar: usuario.papel !== null },
    { href: "/viagens", texto: usuario.papel === "motorista" ? "Minhas viagens" : "Viagens", mostrar: usuario.papel !== null },
    { href: "/calculadora", texto: "Calculadora de pedido", mostrar: admin },
    { href: "/central", texto: "Central WhatsApp", mostrar: admin },
    { href: "/estoque", texto: "Estoque", mostrar: admin || usuario.papel === "posto" },
    { href: "/conciliacao", texto: "Conciliação", mostrar: admin || usuario.papel === "posto" },
    { href: "/fretes", texto: "Fretes a receber", mostrar: admin },
    { href: "/admin/usuarios", texto: "Usuários", mostrar: admin },
    { href: "/admin/historico", texto: "Histórico geral", mostrar: admin },
    { href: "/admin/configuracoes", texto: "Configurações", mostrar: admin },
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b-4 border-amber-500 bg-gradient-to-r from-[#0B2545] via-[#12345e] to-[#154a87] text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label="Rota do Sudeste: início">
            <Marca />
          </Link>
          <MenuPrincipal links={links.filter((l) => l.mostrar).map(({ href, texto }) => ({ href, texto }))} />
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-200">
              {usuario.nome ?? usuario.email} · {usuario.papel ? NOME_PAPEL[usuario.papel] : "sem acesso liberado"}
            </span>
            <form action={sair}>
              <button className="rounded-md border border-white/30 px-3 py-1 hover:bg-white/10">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        {usuario.papel === null ? (
          <div className="rounded-lg bg-white p-8 text-center shadow-sm">
            <h1 className="mb-2 text-xl font-semibold">Acesso aguardando liberação</h1>
            <p className="text-slate-600">Seu usuário foi criado, mas o administrador ainda não definiu o seu perfil de acesso.</p>
          </div>
        ) : (
          children
        )}
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-400">Rota do Sudeste · transporte de combustíveis</footer>
    </div>
  );
}
