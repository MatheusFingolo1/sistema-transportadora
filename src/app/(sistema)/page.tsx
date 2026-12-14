import Link from "next/link";
import { obterUsuario } from "@/lib/auth";
import { Etiqueta, Titulo } from "@/components/ui";

function Cartao({ href, titulo, texto, etiqueta }: { href: string; titulo: string; texto: string; etiqueta?: React.ReactNode }) {
  return (
    <Link href={href} className="block rounded-lg border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-400">
      <div className="mb-1 flex items-center gap-2">
        <h2 className="font-semibold text-slate-900">{titulo}</h2>
        {etiqueta}
      </div>
      <p className="text-sm text-slate-600">{texto}</p>
    </Link>
  );
}

export default async function Inicio() {
  const usuario = await obterUsuario();
  const admin = usuario.papel === "admin";
  return (
    <div>
      <Titulo>Olá, {usuario.nome ?? usuario.email}</Titulo>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(admin || usuario.papel === "motorista") && (
          <Cartao href="/informacoes/caminhoes" titulo="Caminhões" texto="Fichas, capacidade, compartimentos e documentos." />
        )}
        {admin && <Cartao href="/informacoes/motoristas" titulo="Motoristas" texto="Fichas dos motoristas e acesso ao sistema." />}
        {usuario.papel === "motorista" && usuario.motorista_id && (
          <Cartao href={`/informacoes/motoristas/${usuario.motorista_id}`} titulo="Minha ficha" texto="Seus dados de motorista." />
        )}
        {usuario.papel === "posto" && usuario.posto_id ? (
          <Cartao href={`/informacoes/postos/${usuario.posto_id}`} titulo="Meu posto" texto="Dados e documentos do seu posto." />
        ) : (
          <Cartao href="/informacoes/postos" titulo="Postos" texto="Clientes atendidos e seus documentos." />
        )}
        <Cartao href="/informacoes/bases" titulo="Bases" texto="Bases de carregamento." />
        {admin && (
          <>
            <Cartao href="/fretes" titulo="Fretes a pagar" texto="Relatório mensal por posto e caminhão." etiqueta={<Etiqueta tipo="pendente">aguardando regras</Etiqueta>} />
            <Cartao href="/conciliacao" titulo="Conciliação" texto="Descargas x estoque diário dos postos." etiqueta={<Etiqueta tipo="pendente">aguardando regras</Etiqueta>} />
            <Cartao href="/admin/usuarios" titulo="Usuários e permissões" texto="Criar acessos, definir perfis e autorizações." />
          </>
        )}
      </div>
    </div>
  );
}
