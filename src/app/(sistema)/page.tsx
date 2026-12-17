import Link from "next/link";
import { obterUsuario } from "@/lib/auth";
import { Etiqueta, Titulo } from "@/components/ui";

function Cartao({ href, titulo, texto, etiqueta }: { href: string; titulo: string; texto: string; etiqueta?: React.ReactNode }) {
  return (
    <Link href={href} className="group block rounded-lg border border-slate-200 border-l-4 border-l-[#0B2545] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-l-amber-500 hover:shadow-md">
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
        {admin && <Cartao href="/calculadora" titulo="Calculadora de pedido" texto="Estoque das 00:00 de cada posto, venda média, chegada e quanto cabe." />}
        {admin && <Cartao href="/viagens/nova" titulo="Programar viagem" texto="Bases, postos, produtos, pedidos, compartimentos e mensagem para o motorista." />}
        <Cartao
          href="/viagens"
          titulo={usuario.papel === "motorista" ? "Minhas viagens" : "Viagens"}
          texto={usuario.papel === "motorista" ? "Viagens aprovadas para você e relatório de descarga." : "Viagens programadas e relatórios de descarga."}
        />
        {(admin || usuario.papel === "posto") && (
          <Cartao href="/estoque" titulo="Estoque diário" texto="Estoque das 00:00, venda estimada x venda informada e planilha." />
        )}
        {(admin || usuario.papel === "posto") && (
          <Cartao href="/conciliacao" titulo="Conciliação das descargas" texto="Confirmar descargas, divergências, destrocas e devoluções." />
        )}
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
            <Cartao href="/admin/usuarios" titulo="Usuários e permissões" texto="Criar acessos, definir perfis e autorizações." />
            <Cartao href="/informacoes/produtos" titulo="Produtos" texto="Produtos usados na programação das viagens." />
          </>
        )}
      </div>
    </div>
  );
}
