import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, dataHora, litros } from "@/lib/formato";
import { L, NOME_TRATAMENTO, inicioRelatorio } from "@/lib/programacao";
import { lerViagem, nomesPorIds } from "@/lib/viagens";
import { cancelarViagem } from "@/lib/acoes/viagens";
import { CopiarTexto } from "@/components/copiar-texto";
import { StatusViagem } from "@/components/estados";
import { Formulario } from "@/components/formulario";
import { HistoricoAlteracoes } from "@/components/historico";
import { BotaoLink, Celula, Dado, Etiqueta, Secao, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

const NOME_ACAO_VERSAO: Record<string, string> = {
  criada: "Criada (rascunho)",
  salva: "Rascunho salvo",
  aprovada: "Aprovada",
  alterada_apos_aprovacao: "Alterada após aprovação",
  cancelada: "Cancelada",
};

export default async function DetalheViagem({ params }: PageProps<"/viagens/[id]">) {
  const { id } = await params;
  const usuario = await obterUsuario();
  const admin = usuario.papel === "admin";
  const motorista = usuario.papel === "motorista";
  const lida = await lerViagem(id);
  if (!lida) notFound();
  const { viagem, bases, entregas, itens, alocacoes } = lida;
  if (admin && viagem.status === "rascunho") redirect(`/viagens/${id}/editar`);

  const supabase = await criarClienteServidor();
  const [{ data: descargas }, { data: versoes }, { data: aprovador }, { data: comps }] = await Promise.all([
    supabase.from("descargas").select("id, item_id, data_hora_descarga, parcial, exige_manifestacao").eq("viagem_id", id),
    admin ? supabase.from("viagem_versoes").select("*").eq("viagem_id", id).order("versao", { ascending: false }) : Promise.resolve({ data: [] }),
    admin && viagem.aprovada_por ? supabase.from("perfis").select("nome, email").eq("id", viagem.aprovada_por).maybeSingle() : Promise.resolve({ data: null }),
    viagem.caminhao_id && (admin || motorista)
      ? supabase.from("compartimentos").select("numero, capacidade_l").eq("caminhao_id", viagem.caminhao_id).order("numero")
      : Promise.resolve({ data: [] }),
  ]);
  const nomes = await nomesPorIds({
    motoristas: [viagem.motorista_id],
    caminhoes: [viagem.caminhao_id],
    bases: bases.map((b) => b.base_id),
    postos: entregas.flatMap((e) => [e.posto_nota_id, e.posto_destino_id, e.devolucao_posto_id]),
    produtos: itens.map((i) => i.produto_id),
  });
  const nome = (m: Record<string, string>, v: string | null) => (v && m[v]) || "não informado";
  const agora = new Date();
  const temDescarga = (descargas ?? []).length > 0;
  const totalItens = itens.reduce((s, i) => s + (i.volume_l ?? 0), 0);

  // Compartimentos: capacidade gravada na programação (ou a atual do cadastro)
  const numeros = [...new Set([...(comps ?? []).map((c) => c.numero), ...alocacoes.map((a) => a.compartimento_numero)])].sort((a, b) => a - b);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/viagens" className="text-blue-700 hover:underline">
          ← Viagens
        </Link>
      </p>
      <Titulo
        acoes={
          admin &&
          viagem.status === "aprovada" &&
          !temDescarga && (
            <BotaoLink href={`/viagens/${id}/editar`} variante="secundario">
              Alterar programação
            </BotaoLink>
          )
        }
      >
        Viagem de {fData(viagem.data_retirada)} {viagem.ordem ? `(${viagem.ordem}ª)` : ""} <StatusViagem status={viagem.status} />
      </Titulo>

      <Secao titulo="Dados gerais">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dado rotulo="Data da retirada">{fData(viagem.data_retirada)}</Dado>
          <Dado rotulo="Motorista">{nome(nomes.motoristas, viagem.motorista_id)}</Dado>
          <Dado rotulo="Caminhão / placa">{nome(nomes.caminhoes, viagem.caminhao_id)}</Dado>
          <Dado rotulo="Ordem da viagem">{viagem.ordem ? `${viagem.ordem}ª` : "não informada"}</Dado>
          {admin && (
            <Dado rotulo="Aprovada por">
              {viagem.aprovada_em ? `${aprovador?.nome ?? aprovador?.email ?? "—"} em ${dataHora(viagem.aprovada_em)}` : "não aprovada"}
            </Dado>
          )}
          {(admin || motorista) && <Dado rotulo="Carga programada">{L(totalItens)}</Dado>}
        </dl>
        {viagem.observacoes && <p className="mt-4 text-sm text-slate-700">Observações: {viagem.observacoes}</p>}
        <p className="mt-4 text-xs text-slate-500">A aprovação não significa que o produto foi retirado, descarregado ou conciliado.</p>
      </Secao>

      {bases.map((b) => {
        const doBase = entregas.filter((e) => e.viagem_base_id === b.id);
        const inicio = inicioRelatorio(viagem.data_retirada, b.horario_previsto);
        return (
          <Secao key={b.id} titulo={`Base ${b.ordem}: ${nome(nomes.bases, b.base_id)}`} acoes={<span className="text-sm text-slate-600">Horário previsto: {b.horario_previsto?.slice(0, 5) ?? "não informado"}</span>}>
            {doBase.length === 0 && <Vazio>Nenhuma entrega visível para você nesta base.</Vazio>}
            <div className="space-y-4">
              {doBase.map((e) => {
                const destino = e.descarrega_no_posto_nota ? e.posto_nota_id : e.posto_destino_id;
                return (
                  <div key={e.id} className="rounded-md border border-slate-200 p-4">
                    <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                      <span>
                        Posto indicado na nota: <strong>{nome(nomes.postos, e.posto_nota_id)}</strong>
                      </span>
                      {!e.descarrega_no_posto_nota && (
                        <>
                          <span>
                            Descarregar em: <strong>{nome(nomes.postos, destino)}</strong> <Etiqueta tipo="alerta">destino diferente da nota</Etiqueta>
                          </span>
                          <span>
                            Tratamento: <strong>{e.tratamento ? NOME_TRATAMENTO[e.tratamento] : "não informado"}</strong>
                            {e.tratamento === "devolucao" &&
                              ` (posto ${nome(nomes.postos, e.devolucao_posto_id)}, pedido original ${e.devolucao_pedido_original ?? "não informado"})`}
                          </span>
                        </>
                      )}
                    </div>
                    <Tabela cabecalho={["Produto", "Volume", "Nº do pedido na base", "Relatório de descarga"]}>
                      {itens
                        .filter((i) => i.entrega_id === e.id)
                        .map((i) => {
                          const d = (descargas ?? []).find((x) => x.item_id === i.id);
                          const disponivel = inicio ? agora >= inicio : true;
                          return (
                            <tr key={i.id}>
                              <Celula>{nome(nomes.produtos, i.produto_id)}</Celula>
                              <Celula>{litros(i.volume_l)}</Celula>
                              <Celula>{i.numero_pedido ?? "não informado"}</Celula>
                              <Celula>
                                {d ? (
                                  <Link href={`/descargas/${d.id}`} className="text-blue-700 hover:underline">
                                    Enviado em {dataHora(d.data_hora_descarga)}
                                    {d.parcial ? " (parcial)" : ""}
                                  </Link>
                                ) : viagem.status !== "aprovada" ? (
                                  "—"
                                ) : motorista ? (
                                  <span className="flex flex-col gap-1">
                                    <Link
                                      href={`/viagens/${id}/descarga/${i.id}`}
                                      className={`inline-block rounded-md px-3 py-1.5 text-center text-sm font-medium ${disponivel ? "bg-blue-700 text-white" : "border border-slate-300 text-slate-700"}`}
                                    >
                                      {disponivel ? "Registrar descarga" : "Registrar descarga antecipada"}
                                    </Link>
                                    {inicio && !disponivel && (
                                      <span className="text-xs text-slate-500">Relatório esperado a partir de {dataHora(inicio.toISOString())}</span>
                                    )}
                                  </span>
                                ) : (
                                  <Etiqueta tipo="pendente">aguardando o motorista</Etiqueta>
                                )}
                              </Celula>
                            </tr>
                          );
                        })}
                    </Tabela>
                    {e.observacao && <p className="mt-2 text-sm text-slate-700">Obs.: {e.observacao}</p>}
                  </div>
                );
              })}
            </div>
          </Secao>
        );
      })}

      {(admin || motorista) && numeros.length > 0 && (
        <Secao titulo="Distribuição aprovada pelos compartimentos">
          <Tabela cabecalho={["Compartimento", "Capacidade", "Produto", "Volume", "Posto de destino"]}>
            {numeros.flatMap((n) => {
              const lista = alocacoes.filter((a) => a.compartimento_numero === n);
              const cap = lista[0]?.capacidade_l ?? comps?.find((c) => c.numero === n)?.capacidade_l ?? null;
              if (!lista.length)
                return [
                  <tr key={n}>
                    <Celula>{n}</Celula>
                    <Celula>{litros(cap)}</Celula>
                    <Celula className="italic text-slate-400">vazio</Celula>
                    <Celula>—</Celula>
                    <Celula>—</Celula>
                  </tr>,
                ];
              return lista.map((a, k) => {
                const item = itens.find((i) => i.id === a.item_id);
                const ent = entregas.find((e) => e.id === item?.entrega_id);
                const destino = ent ? (ent.descarrega_no_posto_nota ? ent.posto_nota_id : ent.posto_destino_id) : null;
                return (
                  <tr key={a.id}>
                    <Celula>{k === 0 ? n : ""}</Celula>
                    <Celula>{k === 0 ? litros(cap) : ""}</Celula>
                    <Celula>{nome(nomes.produtos, item?.produto_id ?? null)}</Celula>
                    <Celula>{litros(a.volume_l)}</Celula>
                    <Celula>{nome(nomes.postos, destino)}</Celula>
                  </tr>
                );
              });
            })}
          </Tabela>
        </Secao>
      )}

      {admin && viagem.mensagem && (
        <Secao titulo="Mensagem aprovada para o motorista" acoes={<CopiarTexto texto={viagem.mensagem} rotulo="Copiar mensagem" />}>
          <pre className="whitespace-pre-wrap rounded-md bg-slate-50 p-4 font-sans text-sm ring-1 ring-slate-200">{viagem.mensagem}</pre>
        </Secao>
      )}

      {admin && (
        <Secao titulo="Versões da programação" acoes={<Etiqueta tipo="restrito">Somente administradores</Etiqueta>}>
          {!versoes?.length ? (
            <Vazio>Nenhuma versão registrada.</Vazio>
          ) : (
            <ul className="space-y-2 text-sm">
              {versoes.map((v) => (
                <li key={v.id} className="rounded-md border border-slate-200 p-3">
                  <div className="flex flex-wrap gap-x-4">
                    <strong>Versão {v.versao}</strong>
                    <span>{NOME_ACAO_VERSAO[v.acao] ?? v.acao}</span>
                    <span>{dataHora(v.criado_em)}</span>
                    <span>por {v.autor_email ?? "—"}</span>
                    {v.motivo && <span>Motivo: {v.motivo}</span>}
                  </div>
                  {v.mensagem && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-blue-700">Ver mensagem desta versão</summary>
                      <pre className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-xs">{v.mensagem}</pre>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Secao>
      )}

      {admin && viagem.status !== "cancelada" && !temDescarga && (
        <Secao titulo="Cancelar viagem">
          <Formulario acao={cancelarViagem.bind(null, id)} textoBotao="Cancelar esta viagem" confirmar="Cancelar esta viagem? Ela deixará de aparecer para o motorista e os escritórios.">
            <label className="block max-w-xl">
              <span className="text-sm font-medium text-slate-700">Motivo do cancelamento *</span>
              <input name="motivo" required className={estiloInput} />
            </label>
          </Formulario>
        </Secao>
      )}

      {admin && <HistoricoAlteracoes filtros={[{ tabela: "viagens", ids: [id] }]} />}
    </div>
  );
}
