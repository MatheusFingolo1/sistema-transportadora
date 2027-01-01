import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, dataHora, litros } from "@/lib/formato";
import { lerDescarga } from "@/lib/descargas";
import { NOME_DESTINO_SALDO, NOME_ESTADO_CONC, NOME_PAPEL_CONC, nomesPorIds, type EstadoConc } from "@/lib/viagens";
import { calcularFechamento, carregarTanques, somarDias } from "@/lib/estoque";
import { comentarConciliacao, mudarEstadoConciliacao, registrarEstoqueConciliacao, registrarManifestacao } from "@/lib/acoes/descargas";
import { Anexos } from "@/components/anexos";
import { EstadoConciliacao } from "@/components/estados";
import { Formulario } from "@/components/formulario";
import { HistoricoAlteracoes } from "@/components/historico";
import { ResumoDescarga } from "@/components/resumo-descarga";
import { Dado, Secao, Titulo, Vazio, estiloInput } from "@/components/ui";

const NOME_TIPO_EVENTO: Record<string, string> = {
  criacao: "Solicitação criada",
  comentario: "Comentário",
  estado: "Mudança de estado",
  manifestacao: "Manifestação do escritório",
  estoque: "Estoque informado pelo escritório",
};

export default async function DetalheConciliacao({ params }: PageProps<"/conciliacao/[id]">) {
  const { id } = await params;
  const usuario = await obterUsuario();
  if (usuario.papel === "motorista") redirect("/viagens");
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("conciliacoes").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const r = await lerDescarga(c.descarga_id);
  if (!r) notFound();

  const [{ data: eventos }, { data: irmas }, { data: responsavel }, { data: postosOpcoes }] = await Promise.all([
    supabase.from("conciliacao_eventos").select("*").eq("conciliacao_id", id).order("criado_em", { ascending: false }),
    supabase.from("conciliacoes").select("id, posto_id, estado, papel").eq("descarga_id", c.descarga_id).neq("id", id),
    supabase.rpc("responsavel_posto", { p_posto: c.posto_id }),
    supabase.from("postos").select("id, nome").order("ordem"),
  ]);
  const podeAgir = usuario.papel === "admin" || !!responsavel;
  const nomes = await nomesPorIds({
    postos: [c.posto_id, c.manif_posto_descarga_id, c.manif_posto_envolvido_id, ...(irmas ?? []).map((x) => x.posto_id), ...r.destinos.map((x) => x.posto_id), r.descarga.posto_nota_id],
  });
  const n = (v: string | null) => (v && nomes.postos[v]) || "não informado";
  const faltaManifestacao = c.exige_manifestacao && !c.manifestacao_em;
  // Opções de posto para a manifestação: os envolvidos nesta descarga + os que o usuário vê
  const opcoesPostos = [
    ...new Map(
      [
        ...r.destinos.map((x) => ({ id: x.posto_id, nome: n(x.posto_id) })),
        { id: r.descarga.posto_nota_id, nome: n(r.descarga.posto_nota_id) },
        ...(r.entrega?.devolucao_posto_id ? [{ id: r.entrega.devolucao_posto_id, nome: r.nomes.postos[r.entrega.devolucao_posto_id] ?? "posto" }] : []),
        ...(postosOpcoes ?? []),
      ].map((p) => [p.id, p]),
    ).values(),
  ];
  const diaDescarga = new Date(new Date(r.descarga.data_hora_descarga).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  const recebidoNota = r.destinos.find((x) => x.posto_id === r.descarga.posto_nota_id)?.volume_l ?? 0;
  const outro = r.totalDescarregado - recebidoNota;

  // Estoque do produto: obrigatório para o posto que recebeu a descarga
  const recebeu = c.papel !== "nota";
  const estoqueInformado = !!c.estoque_informado_em;
  const faltaEstoque = recebeu && !estoqueInformado;
  const volumeMotorista = r.destinos.find((x) => x.posto_id === c.posto_id)?.volume_l ?? 0;
  const diaSeguinte = somarDias(diaDescarga, 1);
  const fechamento = recebeu ? await calcularFechamento(c.posto_id, diaDescarga, await carregarTanques(c.posto_id)) : null;
  const noSistema = fechamento?.linhas.find((l) => l.produto_id === r.descarga.produto_id);
  const outrasDescargas = Math.max(0, (noSistema?.descargas ?? 0) - volumeMotorista);
  const vendaCalculada = estoqueInformado ? c.estoque_inicial_l + c.estoque_descarga_l + outrasDescargas - c.estoque_final_l : null;
  const nomeProduto = r.nomes.produtos[r.descarga.produto_id] ?? "produto";

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/conciliacao" className="text-blue-700 hover:underline">
          ← Conciliação
        </Link>
      </p>
      <Titulo>
        Conciliação: {n(c.posto_id)} <EstadoConciliacao estado={c.estado as EstadoConc} />
      </Titulo>

      <Secao titulo="Situação">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dado rotulo="Posto">{n(c.posto_id)}</Dado>
          <Dado rotulo="Papel nesta descarga">{NOME_PAPEL_CONC[c.papel as keyof typeof NOME_PAPEL_CONC]}</Dado>
          <Dado rotulo="Solicitada para">{fData(c.data_solicitada)}</Dado>
          <Dado rotulo="Estado atual">{NOME_ESTADO_CONC[c.estado as EstadoConc]}</Dado>
        </dl>
        <p className={`mt-4 rounded-md p-3 text-sm ring-1 ${faltaManifestacao || (faltaEstoque && c.estado !== "concluida") ? "bg-red-50 text-red-900 ring-red-200" : "bg-slate-50 text-slate-800 ring-slate-200"}`}>
          <strong>Providência esperada do escritório: </strong>
          {faltaManifestacao
            ? "manifestação obrigatória (descarga parcial ou em posto diferente da nota). Sem ela, a conciliação não pode ser concluída."
            : c.estado === "concluida"
              ? "nenhuma, conciliação executada."
              : faltaEstoque
                ? "informar o estoque inicial, a descarga e o estoque final do produto. Sem isso, a conciliação não pode ser concluída."
              : "confirmar a descarga ou explicar a divergência, e registrar a destroca, devolução ou baixa quando houver."}
        </p>
        {(irmas ?? []).length > 0 && (
          <p className="mt-3 text-sm text-slate-700">
            Outros postos desta descarga:{" "}
            {(irmas ?? []).map((x) => (
              <span key={x.id} className="mr-3 inline-flex items-center gap-1">
                {n(x.posto_id)} <EstadoConciliacao estado={x.estado as EstadoConc} curto />
              </span>
            ))}
          </p>
        )}
      </Secao>

      <ResumoDescarga r={r} linkViagem={usuario.papel === "admin"} />

      <Secao titulo={recebeu ? `Estoque de ${nomeProduto} em ${fData(diaDescarga)} (obrigatório)` : "Estoque do posto no dia da descarga"}>
        {recebeu && (
          <div data-estoque-conciliacao>
            {estoqueInformado ? (
              <>
                <dl className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Dado rotulo="Estoque inicial">{litros(c.estoque_inicial_l)}</Dado>
                  <Dado rotulo="Descarga recebida">{litros(c.estoque_descarga_l)}</Dado>
                  <Dado rotulo="Estoque final">{litros(c.estoque_final_l)}</Dado>
                  <Dado rotulo="Venda calculada do dia">{vendaCalculada! < 0 ? "não fecha" : litros(vendaCalculada)}</Dado>
                </dl>
                <p className="mb-4 text-xs text-slate-500">
                  Venda calculada = estoque inicial + descarga{outrasDescargas > 0 && ` + ${litros(outrasDescargas)} de outras descargas do dia`} − estoque final. Informado em{" "}
                  {dataHora(c.estoque_informado_em)}.
                </p>
                {c.estoque_descarga_l !== volumeMotorista && (
                  <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
                    A descarga informada pelo escritório ({litros(c.estoque_descarga_l)}) é diferente da informada pelo motorista ({litros(volumeMotorista)}).
                  </p>
                )}
                {vendaCalculada! < 0 && (
                  <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
                    O estoque final passa em {litros(-vendaCalculada!)} da soma do estoque inicial com as descargas do dia. Confira os valores.
                  </p>
                )}
              </>
            ) : (
              <p className="mb-4 text-sm font-medium text-red-700">● Estoque ainda não informado pelo escritório.</p>
            )}
            {podeAgir && (
              <details open={!estoqueInformado} className="mb-4">
                <summary className="cursor-pointer text-sm font-medium text-blue-700">{estoqueInformado ? "Corrigir estoque" : "Informar estoque"}</summary>
                <div className="mt-3">
                  <Formulario acao={registrarEstoqueConciliacao.bind(null, id)} textoBotao="Salvar estoque">
                    <p className="text-sm text-slate-600">Some todos os tanques de {nomeProduto} do posto.</p>
                    <div className="grid gap-4 sm:grid-cols-3">
                      {[
                        {
                          nome: "estoque_inicial_l",
                          rotulo: "Estoque inicial (L) *",
                          valor: c.estoque_inicial_l,
                          ajuste: `Às 00:00 de ${fData(diaDescarga)}. No sistema: ${noSistema?.inicial == null ? "sem lançamento" : litros(noSistema.inicial)}.`,
                        },
                        { nome: "estoque_descarga_l", rotulo: "Descarga recebida (L) *", valor: c.estoque_descarga_l, ajuste: `Motorista informou ${litros(volumeMotorista)}.` },
                        {
                          nome: "estoque_final_l",
                          rotulo: "Estoque final (L) *",
                          valor: c.estoque_final_l,
                          ajuste: `No fim do dia (00:00 de ${fData(diaSeguinte)}). No sistema: ${noSistema?.final == null ? "sem lançamento" : litros(noSistema.final)}.`,
                        },
                      ].map((x) => (
                        <label key={x.nome} className="block">
                          <span className="text-sm font-medium text-slate-700">{x.rotulo}</span>
                          <input name={x.nome} inputMode="numeric" required defaultValue={x.valor ?? ""} className={estiloInput} />
                          <span className="mt-1 block text-xs text-slate-500">{x.ajuste}</span>
                        </label>
                      ))}
                    </div>
                    {estoqueInformado && (
                      <label className="block max-w-xl">
                        <span className="text-sm font-medium text-slate-700">Motivo da correção *</span>
                        <input name="motivo_alteracao" required className={estiloInput} />
                      </label>
                    )}
                  </Formulario>
                </div>
              </details>
            )}
          </div>
        )}
        <p className="text-sm text-slate-700">
          Confira também o estoque de 00:00 e a venda do dia:{" "}
          <Link href={`/estoque/${c.posto_id}/${diaDescarga}`} className="font-medium text-blue-700 hover:underline">
            fechamento de {fData(diaDescarga)} em {n(c.posto_id)}
          </Link>
          .
        </p>
      </Secao>

      <Anexos entidade="descarga" entidadeId={c.descarga_id} caminhoPagina={`/conciliacao/${id}`} titulo="Foto da nota fiscal" />

      {c.exige_manifestacao && (
        <Secao titulo="Manifestação do escritório do posto indicado na nota">
          {c.manifestacao_em ? (
            <dl className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Dado rotulo="Posto onde o produto foi descarregado">{n(c.manif_posto_descarga_id)}</Dado>
              <Dado rotulo="Volume recebido pelo posto da nota">{litros(c.manif_volume_recebido_l)}</Dado>
              <Dado rotulo="Volume destinado a outro posto">{litros(c.manif_volume_outro_posto_l)}</Dado>
              <Dado rotulo="Saldo">{c.manif_destino_saldo ? NOME_DESTINO_SALDO[c.manif_destino_saldo as keyof typeof NOME_DESTINO_SALDO] : "não informado"}</Dado>
              <Dado rotulo="Posto envolvido na devolução ou baixa">{n(c.manif_posto_envolvido_id)}</Dado>
              <Dado rotulo="Registrada em">{dataHora(c.manifestacao_em)}</Dado>
              <div className="sm:col-span-3">
                <Dado rotulo="Justificativa">{c.manif_justificativa}</Dado>
              </div>
            </dl>
          ) : (
            <p className="mb-4 text-sm font-medium text-red-700">● Manifestação pendente.</p>
          )}
          {podeAgir && (
            <details open={!c.manifestacao_em}>
              <summary className="cursor-pointer text-sm font-medium text-blue-700">{c.manifestacao_em ? "Corrigir manifestação" : "Registrar manifestação"}</summary>
              <div className="mt-3">
                <Formulario acao={registrarManifestacao.bind(null, id)} textoBotao="Registrar manifestação">
                  <p className="text-sm text-slate-600">
                    O motorista informou {litros(recebidoNota)} no posto da nota e {litros(outro)} em outro(s) posto(s). Confirme ou corrija abaixo; os dados do motorista ficam
                    preservados.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="block">
                      <span className="text-sm font-medium text-slate-700">Posto onde o produto foi descarregado *</span>
                      <select name="manif_posto_descarga_id" defaultValue={c.manif_posto_descarga_id ?? r.destinos.find((x) => x.posto_id !== r.descarga.posto_nota_id)?.posto_id ?? ""} required className={estiloInput}>
                        <option value="">Escolha...</option>
                        {opcoesPostos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-sm font-medium text-slate-700">Volume recebido pelo posto da nota (L) *</span>
                      <input name="manif_volume_recebido_l" inputMode="numeric" required defaultValue={c.manif_volume_recebido_l ?? ""} className={estiloInput} />
                    </label>
                    <label className="block">
                      <span className="text-sm font-medium text-slate-700">Volume destinado a outro posto (L) *</span>
                      <input name="manif_volume_outro_posto_l" inputMode="numeric" required defaultValue={c.manif_volume_outro_posto_l ?? ""} className={estiloInput} />
                    </label>
                    <label className="block">
                      <span className="text-sm font-medium text-slate-700">O saldo será *</span>
                      <select name="manif_destino_saldo" defaultValue={c.manif_destino_saldo ?? ""} required className={estiloInput}>
                        <option value="">Escolha...</option>
                        {Object.entries(NOME_DESTINO_SALDO).map(([v, t]) => (
                          <option key={v} value={v}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-sm font-medium text-slate-700">Posto envolvido na devolução ou baixa *</span>
                      <select name="manif_posto_envolvido_id" defaultValue={c.manif_posto_envolvido_id ?? ""} required className={estiloInput}>
                        <option value="">Escolha...</option>
                        {opcoesPostos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="block">
                    <span className="text-sm font-medium text-slate-700">Justificativa ou comentário *</span>
                    <textarea name="manif_justificativa" required rows={3} defaultValue={c.manif_justificativa ?? ""} className={estiloInput} />
                  </label>
                </Formulario>
              </div>
            </details>
          )}
        </Secao>
      )}

      {podeAgir && (
        <Secao titulo="Atualizar estado">
          <Formulario acao={mudarEstadoConciliacao.bind(null, id)} textoBotao="Atualizar estado">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Novo estado *</span>
                <select name="estado" defaultValue="" required className={estiloInput}>
                  <option value="">Escolha...</option>
                  {(Object.keys(NOME_ESTADO_CONC) as EstadoConc[])
                    .filter((e) => e !== c.estado)
                    .map((e) => (
                      <option key={e} value={e}>
                        {{ pendente: "Vermelho", avancado_baixa: "Roxo", concluida: "Verde" }[e]}: {NOME_ESTADO_CONC[e]}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-medium text-slate-700">Comentário (explique a decisão) *</span>
                <textarea name="comentario" required rows={2} className={estiloInput} />
              </label>
            </div>
            {faltaManifestacao && <p className="text-sm text-red-700">Para concluir (verde), registre antes a manifestação obrigatória.</p>}
            {faltaEstoque && <p className="text-sm text-red-700">Para concluir (verde), informe antes o estoque inicial, a descarga e o estoque final.</p>}
          </Formulario>
        </Secao>
      )}

      <Secao titulo="Comentários e linha do tempo">
        {podeAgir && (
          <div className="mb-5">
            <Formulario acao={comentarConciliacao.bind(null, id)} textoBotao="Adicionar comentário">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Comentário</span>
                <textarea
                  name="comentario"
                  rows={2}
                  placeholder="Ex.: 5.000 L de gasolina comum previstos para o posto N foram descarregados no posto M porque o tanque estava cheio; as notas serão destrocadas em [data]."
                  className={estiloInput}
                />
              </label>
            </Formulario>
          </div>
        )}
        {!eventos?.length ? (
          <Vazio>Nenhum registro.</Vazio>
        ) : (
          <ul className="space-y-2">
            {eventos.map((e) => (
              <li key={e.id}>
                <details className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                  <summary className="cursor-pointer">
                    <strong>{NOME_TIPO_EVENTO[e.tipo] ?? e.tipo}</strong> · {dataHora(e.criado_em)} · {e.autor_email ?? "sistema"}
                    {e.tipo === "estado" && e.estado_anterior && e.estado_novo && (
                      <span className="ml-2 inline-flex items-center gap-1">
                        <EstadoConciliacao estado={e.estado_anterior as EstadoConc} curto /> → <EstadoConciliacao estado={e.estado_novo as EstadoConc} curto />
                      </span>
                    )}
                  </summary>
                  <div className="mt-2 whitespace-pre-wrap text-slate-700">{e.comentario ?? "sem comentário"}</div>
                  {e.tipo === "estoque" && e.dados && (
                    <p className="mt-2 text-slate-700">
                      Estoque inicial {litros(e.dados.estoque_inicial_l)}, descarga {litros(e.dados.estoque_descarga_l)}, estoque final {litros(e.dados.estoque_final_l)}.
                      {e.dados.anterior && (
                        <span className="block text-xs text-slate-500">
                          Antes: inicial {litros(e.dados.anterior.estoque_inicial_l)}, descarga {litros(e.dados.anterior.estoque_descarga_l)}, final {litros(e.dados.anterior.estoque_final_l)}.
                        </span>
                      )}
                    </p>
                  )}
                  {e.tipo === "manifestacao" && e.dados?.anterior && (
                    <p className="mt-2 text-xs text-slate-500">
                      Manifestação anterior: recebido {litros(e.dados.anterior.manif_volume_recebido_l)}, outro posto {litros(e.dados.anterior.manif_volume_outro_posto_l)}, justificativa: {e.dados.anterior.manif_justificativa}
                    </p>
                  )}
                </details>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      {usuario.papel === "admin" && <HistoricoAlteracoes filtros={[{ tabela: "conciliacoes", ids: [id] }]} />}
    </div>
  );
}
