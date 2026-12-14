import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, km, litros, reais, texto } from "@/lib/formato";
import { NOME_TIPO_REGISTRO, TIPOS_REGISTRO } from "@/lib/rotulos";
import { Anexos } from "@/components/anexos";
import { HistoricoAlteracoes } from "@/components/historico";
import { FormCaminhao } from "@/components/form-caminhao";
import { FormRegistro } from "@/components/form-registro";
import { EtiquetaCapacidade } from "@/components/etiqueta-capacidade";
import { Celula, Dado, Etiqueta, Secao, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

export default async function FichaCaminhao({ params, searchParams }: PageProps<"/informacoes/caminhoes/[id]">) {
  const { id } = await params;
  const { tipo, q } = await searchParams;
  const usuario = await obterUsuario();
  if (usuario.papel === "posto") redirect("/sem-permissao");
  const admin = usuario.papel === "admin";

  const supabase = await criarClienteServidor();
  const [{ data: caminhao }, { data: resumo }, { data: compartimentos }, { data: podeVer }] = await Promise.all([
    supabase.from("caminhoes").select("*").eq("id", id).maybeSingle(),
    supabase.from("caminhoes_resumo").select("*").eq("id", id).maybeSingle(),
    supabase.from("compartimentos").select("id, numero, capacidade_l").eq("caminhao_id", id).order("numero"),
    supabase.rpc("pode_ver_historico_caminhao", { p_caminhao: id }),
  ]);
  if (!caminhao || !resumo) notFound();
  const caminho = `/informacoes/caminhoes/${id}`;

  // Histórico administrativo (somente admin ou autorização explícita; o banco também bloqueia)
  type Registro = { id: string; tipo: string; data: string; quilometragem: number | null; volume_l: number | null; valor: number | null; descricao: string | null; origem: string | null; destino: string | null; observacoes: string | null };
  let registros: Registro[] = [];
  let consumo: { km_por_litro: number | null; km_inicial: number; km_final: number; abastecimentos_considerados: number; litros_considerados: number } | null = null;
  let todosIdsRegistros: string[] = [];
  if (podeVer) {
    let consulta = supabase.from("caminhao_registros").select("*").eq("caminhao_id", id).order("data", { ascending: false }).order("criado_em", { ascending: false });
    if (typeof tipo === "string" && tipo) consulta = consulta.eq("tipo", tipo);
    if (typeof q === "string" && q) {
      const t = q.replace(/[,()]/g, " ");
      consulta = consulta.or(`descricao.ilike.%${t}%,observacoes.ilike.%${t}%,origem.ilike.%${t}%,destino.ilike.%${t}%`);
    }
    const [{ data: r }, { data: c }, { data: ids }] = await Promise.all([
      consulta,
      supabase.from("caminhoes_consumo").select("*").eq("caminhao_id", id).maybeSingle(),
      supabase.from("caminhao_registros").select("id").eq("caminhao_id", id),
    ]);
    registros = r ?? [];
    consumo = c;
    todosIdsRegistros = (ids ?? []).map((x) => x.id);
  }

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/informacoes/caminhoes" className="text-blue-700 hover:underline">← Caminhões</Link>
      </p>
      <Titulo>
        Caminhão {caminhao.placa} {!caminhao.ativo && <Etiqueta tipo="neutro">inativo</Etiqueta>}
      </Titulo>

      <Secao titulo="Dados básicos">
        <dl className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <Dado rotulo="Placa">{caminhao.placa}</Dado>
          <Dado rotulo="Capacidade total">{litros(caminhao.capacidade_total_l)}</Dado>
          <Dado rotulo="Marca"><span className={caminhao.marca ? "" : "italic text-slate-400"}>{texto(caminhao.marca)}</span></Dado>
          <Dado rotulo="Modelo"><span className={caminhao.modelo ? "" : "italic text-slate-400"}>{texto(caminhao.modelo)}</span></Dado>
          <Dado rotulo="Ano"><span className={caminhao.ano ? "" : "italic text-slate-400"}>{caminhao.ano ?? texto(null)}</span></Dado>
        </dl>
        {caminhao.observacoes && <p className="mt-4 text-sm text-slate-700">Observações: {caminhao.observacoes}</p>}
      </Secao>

      <Secao titulo="Compartimentos" acoes={<EtiquetaCapacidade situacao={resumo.situacao_capacidade} diferenca={resumo.diferenca_l} />}>
        {!compartimentos?.length ? (
          <Vazio>Nenhum compartimento cadastrado.</Vazio>
        ) : (
          <div className="flex flex-wrap gap-2">
            {compartimentos.map((c) => (
              <div key={c.id} className="rounded-md border border-slate-300 bg-slate-50 px-4 py-2 text-center">
                <div className="text-xs text-slate-500">Nº {c.numero}</div>
                <div className="font-semibold">{litros(c.capacidade_l)}</div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-sm text-slate-700">
          Soma: {litros(resumo.soma_compartimentos_l)} · Capacidade total: {litros(resumo.capacidade_total_l)}{" "}
          <Etiqueta tipo="calculado">conferência calculada</Etiqueta>
        </p>
        {admin && (
          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-medium text-blue-700">Editar caminhão e compartimentos</summary>
            <div className="mt-4">
              <FormCaminhao id={id} caminhao={caminhao} compartimentos={(compartimentos ?? []).map((c) => c.capacidade_l)} />
            </div>
          </details>
        )}
      </Secao>

      <Anexos entidade="caminhao" entidadeId={id} caminhoPagina={caminho} />

      {podeVer ? (
        <Secao titulo="Histórico administrativo" acoes={<Etiqueta tipo="restrito">Acesso restrito</Etiqueta>}>
          <div className="mb-5 rounded-md bg-slate-50 p-4 text-sm">
            <span className="font-medium">Consumo médio: </span>
            {consumo?.km_por_litro ? (
              <>
                <strong>{String(consumo.km_por_litro).replace(".", ",")} km/L</strong> <Etiqueta tipo="calculado">calculado</Etiqueta>
                <span className="ml-2 text-slate-600">
                  ({km(Number(consumo.km_final) - Number(consumo.km_inicial))} rodados entre {consumo.abastecimentos_considerados} abastecimentos com km e volume informados; {litros(consumo.litros_considerados)} considerados)
                </span>
              </>
            ) : (
              <span className="italic text-slate-500">não informado — são necessários ao menos 2 abastecimentos com quilometragem e volume.</span>
            )}
          </div>

          <form className="mb-4 flex flex-wrap gap-2">
            <select name="tipo" defaultValue={typeof tipo === "string" ? tipo : ""} className={`${estiloInput} mt-0 sm:w-56`}>
              <option value="">Todos os tipos</option>
              {TIPOS_REGISTRO.map((t) => (
                <option key={t.valor} value={t.valor}>{t.texto}</option>
              ))}
            </select>
            <input name="q" defaultValue={typeof q === "string" ? q : ""} placeholder="Pesquisar descrição, rota, observação" className={`${estiloInput} mt-0 max-w-xs`} />
            <button className="rounded-md border border-slate-300 bg-white px-4 text-sm">Filtrar</button>
          </form>

          {registros.length === 0 ? (
            <Vazio>Nenhum registro encontrado.</Vazio>
          ) : (
            <Tabela cabecalho={["Data", "Tipo", "Km", "Volume", "Valor", "Descrição / rota", ""]}>
              {registros.map((r) => (
                <tr key={r.id}>
                  <Celula>{fData(r.data)}</Celula>
                  <Celula>{NOME_TIPO_REGISTRO[r.tipo]}</Celula>
                  <Celula className={r.quilometragem == null ? "italic text-slate-400" : ""}>{km(r.quilometragem)}</Celula>
                  <Celula className={r.volume_l == null ? "italic text-slate-400" : ""}>{litros(r.volume_l)}</Celula>
                  <Celula className={r.valor == null ? "italic text-slate-400" : ""}>{reais(r.valor)}</Celula>
                  <Celula>
                    {r.descricao}
                    {(r.origem || r.destino) && <div className="text-slate-600">{r.origem ?? "?"} → {r.destino ?? "?"}</div>}
                    {r.observacoes && <div className="text-xs text-slate-500">{r.observacoes}</div>}
                  </Celula>
                  <Celula>
                    <Link href={`${caminho}/registros/${r.id}`} className="text-blue-700 hover:underline">abrir</Link>
                  </Celula>
                </tr>
              ))}
            </Tabela>
          )}

          {admin && (
            <details className="mt-5">
              <summary className="cursor-pointer text-sm font-medium text-blue-700">+ Novo registro (manutenção, pneus, rota, abastecimento...)</summary>
              <div className="mt-4">
                <FormRegistro caminhaoId={id} />
              </div>
            </details>
          )}
        </Secao>
      ) : (
        <Secao titulo="Histórico administrativo">
          <Vazio>Acesso restrito a administradores. Solicite autorização, se necessário.</Vazio>
        </Secao>
      )}

      {admin && (
        <HistoricoAlteracoes
          filtros={[
            { tabela: "caminhoes", ids: [id] },
            { tabela: "compartimentos", ids: (compartimentos ?? []).map((c) => c.id), caminhaoId: id },
            { tabela: "caminhao_registros", ids: todosIdsRegistros, caminhaoId: id },
          ]}
        />
      )}
    </div>
  );
}
