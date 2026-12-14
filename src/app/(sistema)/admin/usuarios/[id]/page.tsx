import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { opcoesVinculo } from "@/lib/consultas";
import { dataHora } from "@/lib/formato";
import { HistoricoAlteracoes } from "@/components/historico";
import { AcoesUsuario } from "./acoes-usuario";
import { Etiqueta, Secao, Titulo, Vazio } from "@/components/ui";
import { revogarAutorizacao } from "@/lib/acoes/usuarios";

export default async function Usuario({ params }: PageProps<"/admin/usuarios/[id]">) {
  const { id } = await params;
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  const { data: perfil } = await supabase.from("perfis").select("*").eq("id", id).maybeSingle();
  if (!perfil) notFound();
  const [{ postos, motoristas }, { data: caminhoes }, { data: autorizacoes }] = await Promise.all([
    opcoesVinculo(),
    supabase.from("caminhoes").select("id, placa").order("placa"),
    supabase.from("autorizacoes_historico").select("*, caminhoes(placa)").eq("usuario_id", id).order("concedido_em", { ascending: false }),
  ]);
  const ids = (autorizacoes ?? []).map((a) => a.id as string);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/admin/usuarios" className="text-blue-700 hover:underline">← Usuários</Link>
      </p>
      <Titulo>{perfil.nome ?? perfil.email}</Titulo>
      <AcoesUsuario id={id} perfil={perfil} postos={postos} motoristas={motoristas} caminhoes={caminhoes ?? []} />

      <Secao titulo="Autorizações para ver o histórico administrativo dos caminhões">
        {(autorizacoes ?? []).length === 0 ? (
          <Vazio>Nenhuma autorização concedida.</Vazio>
        ) : (
          <ul className="space-y-2 text-sm">
            {(autorizacoes ?? []).map((a) => {
              const cam = a.caminhoes as unknown as { placa: string } | null;
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-2">
                  <span>
                    {cam ? `Caminhão ${cam.placa}` : "Todos os caminhões"} · concedida em {dataHora(a.concedido_em)} · motivo: {a.motivo}{" "}
                    {a.revogado_em ? <Etiqueta tipo="neutro">revogada em {dataHora(a.revogado_em)}</Etiqueta> : <Etiqueta tipo="real">vigente</Etiqueta>}
                  </span>
                  {!a.revogado_em && (
                    <form action={revogarAutorizacao.bind(null, a.id, id)}>
                      <button className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50">Revogar</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Secao>

      <HistoricoAlteracoes filtros={[{ tabela: "perfis", ids: [id] }, { tabela: "senhas_cofre", ids: [id] }, { tabela: "autorizacoes_historico", ids }]} />
    </div>
  );
}
