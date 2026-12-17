import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, dataHora, hojeBrasilia, litros } from "@/lib/formato";
import { calcularFechamento, carregarTanques, diaSemana, estoqueEstimadoAtual, lerMedicao, somarDias } from "@/lib/estoque";
import { ExportarPlanilha } from "@/components/exportar-planilha";
import { ResultadoVenda } from "@/components/resultado-venda";
import { VendaEstimada } from "@/components/venda-estimada";
import { BotaoLink, Celula, Etiqueta, Secao, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

export default async function EstoquePosto({ params, searchParams }: PageProps<"/estoque/[posto]">) {
  const { posto: postoId } = await params;
  const { data: dataParam } = await searchParams;
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") redirect("/");
  const supabase = await criarClienteServidor();
  const { data: posto } = await supabase.from("postos").select("id, nome").eq("id", postoId).maybeSingle();
  if (!posto) notFound();
  const { data: produtos } = await supabase.from("produtos").select("id, nome");
  const nomeProduto = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";

  const tanques = await carregarTanques(postoId);
  const ativos = tanques.filter((t) => t.ativo);
  const hoje = hojeBrasilia();
  const limite = somarDias(hoje, 7);
  const dataMedicao = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) && dataParam <= limite ? dataParam : hoje;
  const [medicao, atual, ultimos] = await Promise.all([
    lerMedicao(postoId, dataMedicao),
    estoqueEstimadoAtual(postoId, tanques),
    Promise.all(Array.from({ length: 7 }, (_, i) => somarDias(hoje, -(i + 1))).map(async (d) => ({ data: d, f: await calcularFechamento(postoId, d, tanques) }))),
  ]);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/estoque" className="text-blue-700 hover:underline">
          ← Estoque
        </Link>
      </p>
      <Titulo>Estoque: {posto.nome}</Titulo>

      {!ativos.length ? (
        <Secao titulo="Tanques">
          <Vazio>Este posto ainda não tem tanques cadastrados.</Vazio>
          {usuario.papel === "admin" && (
            <p className="mt-2 text-sm">
              <Link href={`/informacoes/postos/${postoId}#tanques`} className="text-blue-700 hover:underline">
                Cadastrar os tanques na ficha do posto
              </Link>
            </p>
          )}
        </Secao>
      ) : (
        <Secao
          titulo={`Estoque dos tanques às 00:00 de ${fData(dataMedicao)} (${diaSemana(dataMedicao)})`}
          acoes={usuario.papel === "admin" ? <BotaoLink href={`/calculadora/${postoId}?data=${dataMedicao}`}>{medicao ? "Alterar na calculadora" : "Lançar na calculadora"}</BotaoLink> : undefined}
        >
          <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
            <label>
              Outra data
              <input type="date" name="data" max={limite} defaultValue={dataMedicao} className={`${estiloInput} mt-0`} />
            </label>
            <button className="rounded-md border border-slate-300 bg-white px-3 py-2">Abrir</button>
          </form>
          {!medicao ? (
            <Vazio>O administrador ainda não lançou o estoque das 00:00 deste dia.</Vazio>
          ) : (
            <>
              <p className="mb-3 text-sm text-slate-600">Lançado pelo administrador em {dataHora(medicao.registrado_em)}.</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-estoque-lancado>
                {ativos.map((t) => {
                  const v = medicao.tanques.find((x) => x.tanque_id === t.id)?.volume_l;
                  return (
                    <div key={t.id} className="rounded-md border border-slate-200 p-3">
                      <span className="text-sm font-semibold text-slate-800">
                        Tanque {t.numero}: {nomeProduto(t.produto_id)}
                      </span>
                      <span className="block text-xs text-slate-500">Capacidade: {litros(t.capacidade_l)}</span>
                      <span className="mt-1 block text-lg font-semibold" aria-label={`Tanque ${t.numero}`}>
                        {v === undefined ? <span className="text-sm italic text-slate-400">não informado</span> : litros(v)}
                      </span>
                    </div>
                  );
                })}
              </div>
              {medicao.observacoes && <p className="mt-3 text-sm text-slate-600">Observações: {medicao.observacoes}</p>}
            </>
          )}
          {dataMedicao <= hoje && (
            <p className="mt-4">
              <BotaoLink href={`/estoque/${postoId}/${somarDias(dataMedicao, -1)}`}>
                Informar a venda de {fData(somarDias(dataMedicao, -1))} e ver o fechamento
              </BotaoLink>
            </p>
          )}
        </Secao>
      )}

      {atual && (
        <Secao titulo="Estoque geral estimado agora (por produto)">
          <p className="mb-3 text-sm text-slate-600">
            Medição de 00:00 de {fData(atual.data)} somada às descargas confirmadas pelos motoristas depois disso. O motorista não informa o tanque, por isso a soma é feita por produto.
          </p>
          <Tabela cabecalho={["Produto", "Medido às 00:00", "Descargas depois", "Estoque estimado", "Capacidade dos tanques"]}>
            {atual.linhas.map((l) => (
              <tr key={l.produto_id}>
                <Celula>{nomeProduto(l.produto_id)}</Celula>
                <Celula>{litros(l.medido)}</Celula>
                <Celula>{litros(l.descargas)}</Celula>
                <Celula className="font-semibold">
                  {litros(l.estimado)} {l.capacidade > 0 && l.estimado > l.capacidade && <Etiqueta tipo="alerta">passa da capacidade</Etiqueta>}
                </Celula>
                <Celula>{litros(l.capacidade)}</Celula>
              </tr>
            ))}
          </Tabela>
        </Secao>
      )}

      <Secao titulo="Fechamento dos últimos dias">
        <Tabela cabecalho={["Dia da venda", "Produto", "Venda estimada", "Venda informada", "Resultado"]}>
          {ultimos.flatMap(({ data: d, f }) => {
            const linhas = f.linhas.filter((l) => l.inicial !== null || l.final !== null || l.descargas > 0 || l.informada !== null);
            if (!linhas.length)
              return [
                <tr key={d}>
                  <Celula>
                    <Link href={`/estoque/${postoId}/${d}`} className="text-blue-700 hover:underline">
                      {fData(d)} ({diaSemana(d)})
                    </Link>
                  </Celula>
                  <Celula className="italic text-slate-400">sem medições</Celula>
                  <Celula>—</Celula>
                  <Celula>—</Celula>
                  <Celula>—</Celula>
                </tr>,
              ];
            return linhas.map((l, i) => (
              <tr key={`${d}-${l.produto_id}`}>
                <Celula>
                  {i === 0 && (
                    <Link href={`/estoque/${postoId}/${d}`} className="text-blue-700 hover:underline">
                      {fData(d)} ({diaSemana(d)})
                    </Link>
                  )}
                </Celula>
                <Celula>{nomeProduto(l.produto_id)}</Celula>
                <Celula>
                  <VendaEstimada valor={l.estimada} vazio={<span className="italic text-slate-400">falta estoque lançado</span>} />
                </Celula>
                <Celula>{l.informada === null ? <span className="italic text-slate-400">não informada</span> : litros(l.informada)}</Celula>
                <Celula>
                  <ResultadoVenda diferenca={l.estimada !== null && l.estimada < 0 ? null : l.diferenca} />
                </Celula>
              </tr>
            ));
          })}
        </Tabela>
      </Secao>

      <ExportarPlanilha postoId={postoId} anoAtual={Number(hoje.slice(0, 4))} />
    </div>
  );
}
