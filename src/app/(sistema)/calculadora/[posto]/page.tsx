import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, dataHora, hojeBrasilia } from "@/lib/formato";
import { carregarTanques, diaSemana, lerMedicao, somarDias } from "@/lib/estoque";
import { pesoProduto } from "@/lib/exportar-estoque";
import { salvarCalculadora, salvarVendaFixa } from "@/lib/acoes/estoque";
import { BarraPostos } from "@/components/barra-postos";
import { Formulario } from "@/components/formulario";
import { CamposCalculadora } from "@/components/campos-calculadora";
import { HistoricoAlteracoes } from "@/components/historico";
import { Secao, Titulo, Vazio, estiloInput } from "@/components/ui";

export default async function CalculadoraPosto({ params, searchParams }: PageProps<"/calculadora/[posto]">) {
  await exigirAdmin();
  const { posto: postoId } = await params;
  const { data: dataParam } = await searchParams;
  const supabase = await criarClienteServidor();
  const { data: posto } = await supabase.from("postos").select("id, nome").eq("id", postoId).maybeSingle();
  if (!posto) notFound();
  const { data: produtos } = await supabase.from("produtos").select("id, nome");
  const nomeProduto = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";

  const hoje = hojeBrasilia();
  const limite = somarDias(hoje, 7);
  const data = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) && dataParam <= limite ? dataParam : hoje;

  const tanques = (await carregarTanques(postoId)).filter((t) => t.ativo);
  const medicao = await lerMedicao(postoId, data);
  const { data: previsoes } = medicao
    ? await supabase.from("estoque_medicao_produtos").select("id, produto_id, venda_prevista_l, chegada_prevista_l").eq("medicao_id", medicao.id)
    : { data: [] };
  // Venda diária fixa do posto (preenche a calculadora)
  const { data: fixas } = await supabase.from("posto_venda_fixa").select("produto_id, volume_l").eq("posto_id", postoId);
  // Barra de postos: ordem fixa e situação do estoque desta data
  const [{ data: todosPostos }, { data: tanquesTodos }, { data: lancadosData }] = await Promise.all([
    supabase.from("postos").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("posto_tanques").select("posto_id").eq("ativo", true),
    supabase.from("estoque_medicoes").select("posto_id").eq("data", data),
  ]);
  const { data: linhasTanques } = medicao ? await supabase.from("estoque_medicao_tanques").select("id").eq("medicao_id", medicao.id) : { data: [] };
  const { data: lancados } = await supabase.from("estoque_medicoes").select("id, data, registrado_em").eq("posto_id", postoId).order("data", { ascending: false }).limit(10);

  const idsProdutos = [...new Set(tanques.map((t) => t.produto_id))].sort(
    (a, b) => pesoProduto(nomeProduto(a)) - pesoProduto(nomeProduto(b)) || nomeProduto(a).localeCompare(nomeProduto(b)),
  );
  const produtosCalc = idsProdutos.map((id) => {
    const pv = previsoes?.find((x) => x.produto_id === id);
    const fixa = fixas?.find((x) => x.produto_id === id);
    return { id, nome: nomeProduto(id), venda: pv?.venda_prevista_l ?? fixa?.volume_l ?? null, chegada: pv ? pv.chegada_prevista_l : null };
  });
  const tanquesCalc = tanques.map((t) => ({ ...t, volume: medicao?.tanques.find((x) => x.tanque_id === t.id)?.volume_l ?? null }));

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/calculadora" className="text-blue-700 hover:underline">
          ← Calculadora de pedido
        </Link>
      </p>
      <Titulo>Calculadora de pedido: {posto.nome}</Titulo>
      <BarraPostos
        postos={(todosPostos ?? []).map((p) => ({
          id: p.id,
          nome: p.nome,
          situacao: !(tanquesTodos ?? []).some((t) => t.posto_id === p.id) ? "sem-tanques" : (lancadosData ?? []).some((m) => m.posto_id === p.id) ? "lancado" : "pendente",
        }))}
        atual={postoId}
        data={data}
      />

      {!tanques.length ? (
        <Secao titulo="Tanques">
          <Vazio>Este posto ainda não tem tanques cadastrados.</Vazio>
          <p className="mt-2 text-sm">
            <Link href={`/informacoes/postos/${postoId}#tanques`} className="text-blue-700 hover:underline">
              Cadastrar os tanques na ficha do posto
            </Link>
          </p>
        </Secao>
      ) : (
        <Secao titulo={`Estoque das 00:00 de ${fData(data)} (${diaSemana(data)})`}>
          <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
            <label>
              Data do estoque
              <input type="date" name="data" max={limite} defaultValue={data} className={`${estiloInput} mt-0`} />
            </label>
            <button className="rounded-md border border-slate-300 bg-white px-3 py-2">Abrir</button>
          </form>
          {medicao && (
            <p className="mb-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
              Estoque deste dia já confirmado em {dataHora(medicao.registrado_em)} e visível para o posto. Para alterar, mude os valores e informe o motivo.
            </p>
          )}
          <Formulario acao={salvarCalculadora.bind(null, postoId)} textoBotao="Confirmado">
            <input type="hidden" name="data" value={data} />
            <CamposCalculadora key={`${data}|${(fixas ?? []).map((f) => `${f.produto_id}:${f.volume_l}`).join(",")}`} tanques={tanquesCalc} produtos={produtosCalc} />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Observações</span>
                <input name="observacoes" defaultValue={medicao?.observacoes ?? ""} className={estiloInput} />
              </label>
              {medicao && (
                <label className="block">
                  <span className="text-sm font-medium text-slate-700">Motivo da alteração *</span>
                  <input name="motivo_alteracao" className={estiloInput} />
                </label>
              )}
            </div>
          </Formulario>
        </Secao>
      )}

      {tanques.length > 0 && (
        <Secao titulo="Venda diária fixa do posto">
          <p className="mb-3 text-sm text-slate-600">
            Estes valores já vêm preenchidos na calculadora todos os dias. Se num dia específico a venda for diferente, mude só na calculadora: a venda fixa continua igual.
          </p>
          <Formulario acao={salvarVendaFixa.bind(null, postoId)} textoBotao="Salvar venda fixa">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {idsProdutos.map((id) => (
                <label key={id} className="block">
                  <input type="hidden" name="produto" value={id} />
                  <span className="text-sm font-medium text-slate-700">{nomeProduto(id)} (L por dia)</span>
                  <input
                    name={`fixa_${id}`}
                    aria-label={`Venda fixa ${nomeProduto(id)}`}
                    inputMode="numeric"
                    defaultValue={fixas?.find((x) => x.produto_id === id)?.volume_l ?? ""}
                    className={estiloInput}
                  />
                </label>
              ))}
            </div>
          </Formulario>
        </Secao>
      )}

      <Secao titulo="Últimos estoques lançados">
        {!lancados?.length ? (
          <Vazio>Nenhum estoque lançado ainda para este posto.</Vazio>
        ) : (
          <ul className="space-y-1 text-sm">
            {lancados.map((l) => (
              <li key={l.id}>
                <Link href={`/calculadora/${postoId}?data=${l.data}`} className="text-blue-700 hover:underline">
                  {fData(l.data)} ({diaSemana(l.data)})
                </Link>{" "}
                <span className="text-slate-500">confirmado em {dataHora(l.registrado_em)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm">
          <Link href={`/estoque/${postoId}`} className="text-blue-700 hover:underline">
            Ver a tela de estoque do posto (vendas, fechamento e planilha)
          </Link>
        </p>
      </Secao>

      {medicao && (
        <HistoricoAlteracoes
          titulo="Histórico deste lançamento"
          filtros={[
            { tabela: "estoque_medicoes", ids: [medicao.id] },
            { tabela: "estoque_medicao_tanques", ids: (linhasTanques ?? []).map((x) => x.id) },
            { tabela: "estoque_medicao_produtos", ids: (previsoes ?? []).map((x) => x.id) },
          ]}
        />
      )}
    </div>
  );
}
