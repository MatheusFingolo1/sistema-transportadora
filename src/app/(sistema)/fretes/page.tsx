import { Fragment } from "react";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, hojeBrasilia, reais } from "@/lib/formato";
import {
  NOME_SITUACAO, carregarFretes, enderecoFiltro, seisMesesAtras, lerFiltro, porCaminhao, quadrosPostos, somar, tarifaEm,
  type DadosFretes, type Especial, type Filtro, type LinhaFrete, type Tarifa,
} from "@/lib/fretes";
import { removerEspecial, salvarEspecial, salvarTarifa } from "@/lib/acoes/fretes";
import { Formulario } from "@/components/formulario";
import { HistoricoAlteracoes } from "@/components/historico";
import { Campo, Etiqueta, Secao, Selecao, Titulo, Vazio, estiloInput } from "@/components/ui";

const litros = new Intl.NumberFormat("pt-BR");
const viagens = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const porLitro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });

const celula = "border border-slate-400 px-1.5 py-1 text-center";
const verde = `${celula} bg-[#DAF2D0] font-semibold uppercase`;
const azul = `${celula} bg-[#C0E6F5] font-semibold uppercase`;
const tabela = "w-full border-collapse bg-white text-xs text-slate-900";

function Dinheiro({ valor, children }: { valor: number; children?: React.ReactNode }) {
  return (
    <td className={`${celula} whitespace-nowrap text-right tabular-nums`}>
      {reais(valor)}
      {children}
    </td>
  );
}

/** Descargas em ordem de data. Por caminhão, mostra também o total de cada dia. */
function PlanilhaDescargas({ linhas, f, filtro }: { linhas: LinhaFrete[]; f: DadosFretes; filtro: Filtro }) {
  const caminhao = f.caminhoes.find((c) => c.id === filtro.caminhao);
  const colunas = ["Data", "Caminhão", "Motorista", "Base", "Volume", "Produto", "Posto nota", "Posto descarga", "Nº do pedido", "Conciliação", "Frete"];
  const dias = [...new Set(linhas.map((l) => l.data))];
  const total = somar(linhas);
  return (
    <div className="overflow-x-auto">
      <table className={tabela} aria-label="Planilha de descargas">
        <thead>
          <tr>
            <th colSpan={colunas.length} className={verde}>
              Planilha de descargas
            </th>
          </tr>
          <tr>
            {colunas.map((c) => (
              <th key={c} className={azul}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dias.map((dia) => {
            const doDia = linhas.filter((l) => l.data === dia);
            const s = somar(doDia);
            const parcial = doDia.some((l) => l.parcial);
            const qtd = caminhao ? s.litros / caminhao.capacidade_total_l : 0;
            return (
              <Fragment key={dia}>
                {doDia.map((l) => (
                  <tr key={l.id} data-linha>
                    <td className={celula}>
                      <Link href={`/viagens/${l.viagem_id}`} className="text-blue-700 hover:underline">
                        {fData(l.data)}
                      </Link>
                    </td>
                    <td className={celula}>{f.nomes.caminhoes[l.caminhao_id] ?? "—"}</td>
                    <td className={celula}>{(l.motorista_id && f.nomes.motoristas[l.motorista_id]) || "—"}</td>
                    <td className={celula}>{(l.base_id && f.nomes.bases[l.base_id]) || "—"}</td>
                    <td className={`${celula} tabular-nums`}>
                      {litros.format(l.volume_frete_l)}
                      {l.volume_l !== l.volume_frete_l && <span className="block text-[10px] text-slate-500">real {litros.format(l.volume_l)}</span>}
                    </td>
                    <td className={celula}>{f.nomes.produtos[l.produto_id] ?? "—"}</td>
                    <td className={celula}>{f.nomes.postos[l.posto_nota_id] ?? "—"}</td>
                    <td className={celula}>{f.nomes.postos[l.posto_id] ?? "—"}</td>
                    <td className={celula}>{l.numero_pedido ?? "—"}</td>
                    <td className={`${celula} ${l.situacao === "sem_intercorrencia" ? "" : "bg-purple-50"}`}>
                      <Link href={`/descargas/${l.descarga_id}`} className="hover:underline">
                        {NOME_SITUACAO[l.situacao]}
                      </Link>
                    </td>
                    <Dinheiro valor={l.frete}>{l.valor_especial !== null && <span className="block text-[10px] font-medium text-purple-800">especial {porLitro.format(l.tarifa)}/L</span>}</Dinheiro>
                  </tr>
                ))}
                {caminhao && (
                  <tr data-dia={dia} className={`font-semibold ${parcial ? "bg-amber-100" : "bg-slate-100"}`}>
                    <td className={celula} colSpan={4}>
                      Total de {fData(dia)}
                    </td>
                    <td className={`${celula} tabular-nums`}>{litros.format(s.litros)}</td>
                    <td className={`${celula} text-left`} colSpan={5}>
                      {viagens.format(qtd)} {qtd === 1 ? "viagem" : "viagens"} {parcial && <Etiqueta tipo="pendente">⚠ viagem parcial</Etiqueta>}
                    </td>
                    <Dinheiro valor={s.frete} />
                  </tr>
                )}
              </Fragment>
            );
          })}
          <tr data-total className="bg-[#C0E6F5] font-semibold">
            <td className={celula} colSpan={4}>
              TOTAL
            </td>
            <td className={`${celula} tabular-nums`}>{litros.format(total.litros)}</td>
            <td className={celula} colSpan={5} />
            <Dinheiro valor={total.frete} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function QuadrosPostos({ linhas, f, filtro }: { linhas: LinhaFrete[]; f: DadosFretes; filtro: Filtro }) {
  return quadrosPostos(linhas, f.postos)
    .filter((q) => q.length > 0)
    .map((postos, i) => (
      <table key={i} className={tabela} aria-label={`Postos ${i + 1}`}>
        <thead>
          <tr>
            {["Postos", "Fretes a receber", "Litros"].map((t) => (
              <th key={t} className={verde}>
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {postos.map((p) => (
            <tr key={p.posto.id} className={p.litros ? "" : "text-slate-500"}>
              <td className={celula}>
                <Link href={enderecoFiltro("/fretes", { ...filtro, posto: p.posto.id, caminhao: null })} className="text-blue-700 hover:underline">
                  {p.posto.nome}
                </Link>
              </td>
              <Dinheiro valor={p.frete} />
              <td className={`${celula} tabular-nums`}>{litros.format(p.litros)}</td>
            </tr>
          ))}
          <tr className="bg-[#C0E6F5] font-semibold">
            <td className={celula}>TOTAL</td>
            <Dinheiro valor={postos.reduce((s, p) => s + p.frete, 0)} />
            <td className={`${celula} tabular-nums`}>{litros.format(postos.reduce((s, p) => s + p.litros, 0))}</td>
          </tr>
        </tbody>
      </table>
    ));
}

function QuadroCaminhoes({ linhas, f, filtro }: { linhas: LinhaFrete[]; f: DadosFretes; filtro: Filtro }) {
  const cams = porCaminhao(linhas, f.caminhoes);
  const total = somar(linhas);
  return (
    <table className={tabela} aria-label="Caminhões">
      <thead>
        <tr>
          {["Caminhão", "Litros puxados", "Viagens dadas", "Frete acumulado"].map((t) => (
            <th key={t} className={verde}>
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {cams.map((c) => (
          <tr key={c.caminhao.id}>
            <td className={celula}>
              <Link href={enderecoFiltro("/fretes", { ...filtro, posto: null, caminhao: c.caminhao.id })} className="text-blue-700 hover:underline">
                {c.caminhao.placa}
              </Link>
            </td>
            <td className={`${celula} tabular-nums`}>{litros.format(c.litros)}</td>
            <td className={`${celula} tabular-nums`}>{viagens.format(c.viagens)}</td>
            <Dinheiro valor={c.frete} />
          </tr>
        ))}
        {cams.length !== 1 && (
          <tr className="bg-[#C0E6F5] font-semibold">
            <td className={celula}>TOTAL</td>
            <td className={`${celula} tabular-nums`}>{litros.format(total.litros)}</td>
            <td className={`${celula} tabular-nums`}>{viagens.format(cams.reduce((s, c) => s + c.viagens, 0))}</td>
            <Dinheiro valor={total.frete} />
          </tr>
        )}
      </tbody>
    </table>
  );
}

async function ValoresDoFrete({ tarifas, f, filtro, hoje }: { tarifas: Tarifa[]; f: DadosFretes; filtro: Filtro; hoje: string }) {
  const supabase = await criarClienteServidor();
  const [{ data: lista }, { data: esp }] = await Promise.all([
    supabase
      .from("viagens")
      .select("id, data_retirada, ordem, caminhao_id, motorista_id")
      .eq("status", "aprovada")
      .gte("data_retirada", filtro.inicio)
      .lte("data_retirada", filtro.fim)
      .order("data_retirada", { ascending: false })
      .order("ordem"),
    supabase
      .from("frete_especiais")
      .select("id, viagem_id, valor_litro, viagens!inner(id, data_retirada, ordem, caminhao_id, motorista_id)")
      .gte("viagens.data_retirada", filtro.inicio)
      .lte("viagens.data_retirada", filtro.fim)
      .order("criado_em", { ascending: false }),
  ]);
  type Viagem = { id: string; data_retirada: string; ordem: number; caminhao_id: string; motorista_id: string };
  const especiais = (esp ?? []) as unknown as (Especial & { viagens: Viagem })[];
  const nomeViagem = (v: Viagem) => `${fData(v.data_retirada)} · ${v.ordem}ª viagem · ${f.nomes.caminhoes[v.caminhao_id] ?? "—"} · ${f.nomes.motoristas[v.motorista_id] ?? "—"}`;
  const geral = tarifaEm(tarifas, hoje);
  return (
    <div className="grid gap-x-5 lg:grid-cols-2">
      <Secao titulo="Valor geral do litro">
        <p className="mb-3 text-sm text-slate-700">
          Hoje: <strong className="text-xl text-slate-900">{porLitro.format(geral)}</strong> por litro puxado
        </p>
        <Formulario key={geral} acao={salvarTarifa} textoBotao="Salvar valor geral">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Novo valor por litro (R$)" nome="valor_litro" padrao={String(geral).replace(".", ",")} obrigatorio inputMode="decimal" />
            <Campo rotulo="Vale a partir de" nome="vigente_desde" tipo="date" padrao={hoje} obrigatorio ajuda="Os dias anteriores continuam com o valor antigo." />
          </div>
        </Formulario>
        {tarifas.length > 1 && (
          <ul className="mt-3 text-xs text-slate-600">
            {tarifas.map((t) => (
              <li key={t.id}>
                {porLitro.format(Number(t.valor_litro))} a partir de {fData(t.vigente_desde)}
              </li>
            ))}
          </ul>
        )}
      </Secao>
      <Secao titulo="Valor especial de uma viagem">
        <p className="mb-3 text-sm text-slate-700">Substitui o valor geral em todas as descargas da viagem escolhida.</p>
        <Formulario acao={salvarEspecial} textoBotao="Salvar valor especial">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <Selecao rotulo="Viagem (do período escolhido abaixo)" nome="viagem_id" vazio="Escolha a viagem" obrigatorio opcoes={((lista ?? []) as Viagem[]).map((v) => ({ valor: v.id, texto: nomeViagem(v) }))} />
            <Campo rotulo="Valor por litro (R$)" nome="valor_litro" obrigatorio inputMode="decimal" placeholder="0,08" />
          </div>
          <Campo rotulo="Motivo (opcional)" nome="motivo_alteracao" />
        </Formulario>
        {especiais.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm" aria-label="Viagens com valor especial">
            {especiais.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2">
                {nomeViagem(e.viagens)}: <strong>{porLitro.format(Number(e.valor_litro))}</strong>
                <form action={removerEspecial.bind(null, e.id)}>
                  <button className="text-red-700 hover:underline">voltar ao valor geral</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </div>
  );
}

export default async function Fretes({ searchParams }: PageProps<"/fretes">) {
  await exigirAdmin();
  const hoje = hojeBrasilia();
  const filtro = lerFiltro(await searchParams, hoje);
  const f = await carregarFretes(filtro);
  if (!f.ok) {
    // Tabela, função ou coluna inexistente: o arquivo de atualização do banco ainda não foi rodado
    const semBanco = ["42P01", "42883", "42703", "PGRST202", "PGRST205"].includes(f.erro.code);
    return (
      <div>
        <Titulo>Fretes a receber</Titulo>
        <Secao titulo={semBanco ? "Falta atualizar o banco de dados" : "Não foi possível carregar os fretes"}>
          <p className="text-sm text-slate-700">{semBanco ? "Rode o arquivo de atualização dos fretes (0014) no SQL Editor do Supabase e recarregue esta página." : f.erro.message}</p>
        </Secao>
      </div>
    );
  }

  const posto = f.postos.find((p) => p.id === filtro.posto);
  const caminhao = f.caminhoes.find((c) => c.id === filtro.caminhao);
  const alvo = posto?.nome ?? caminhao?.placa ?? "Todos os postos e caminhões";
  const aguardando = somar(f.aguardando);
  const { data: idsEspeciais } = await (await criarClienteServidor()).from("frete_especiais").select("id").limit(100);

  return (
    <div>
      <Titulo>Fretes a receber</Titulo>
      <ValoresDoFrete tarifas={f.tarifas} f={f} filtro={filtro} hoje={hoje} />

      <div className="mb-5 flex flex-wrap gap-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        {(["posto", "caminhao"] as const).map((tipo) => (
          <form key={tipo} className="flex flex-wrap items-end gap-2" aria-label={tipo === "posto" ? "Ver por posto" : "Ver por caminhão"}>
            <label className="text-sm font-medium text-slate-700">
              {tipo === "posto" ? "Ver por posto" : "Ver por caminhão"}
              <select name={tipo} key={filtro[tipo] ?? ""} defaultValue={filtro[tipo] ?? ""} className={estiloInput}>
                <option value="">{tipo === "posto" ? "Todos os postos" : "Todas as placas"}</option>
                {tipo === "posto"
                  ? f.postos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))
                  : f.caminhoes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.placa}
                      </option>
                    ))}
              </select>
            </label>
            <label className="text-sm">
              De
              <input type="date" name="de" key={filtro.inicio} defaultValue={filtro.inicio} className={estiloInput} />
            </label>
            <label className="text-sm">
              Até
              <input type="date" name="ate" key={filtro.fim} defaultValue={filtro.fim} className={estiloInput} />
            </label>
            <button className="rounded-md bg-[#0B2545] px-4 py-2 text-sm font-medium text-white hover:bg-[#154a87]">Ver</button>
          </form>
        ))}
        <p className="flex w-full flex-wrap gap-4 text-sm">
          <Link href={enderecoFiltro("/fretes", { ...filtro, inicio: `${hoje.slice(0, 7)}-01`, fim: hoje })} className="text-blue-700 hover:underline">
            Este mês
          </Link>
          <Link href={enderecoFiltro("/fretes", { ...filtro, inicio: seisMesesAtras(hoje), fim: hoje })} className="text-blue-700 hover:underline">
            Últimos 6 meses
          </Link>
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-800">
          {alvo} · {fData(filtro.inicio)} a {fData(filtro.fim)}
          {caminhao && <span className="ml-2 text-sm font-normal text-slate-600">carga de {litros.format(caminhao.capacidade_total_l)} L</span>}
        </h2>
        <a href={enderecoFiltro("/fretes/exportar", filtro)} download className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
          Baixar planilha
        </a>
      </div>

      {f.aguardando.length > 0 && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Aguardando conciliação dos postos:</strong> {litros.format(aguardando.litros)} L ({reais(aguardando.frete)}) ainda não entram nos fretes abaixo.{" "}
          <Link href="/conciliacao" className="text-blue-700 underline">
            Ver conciliações
          </Link>
        </p>
      )}
      {f.lancamentosManuais > 0 && (
        <p className="mb-4 rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
          {f.lancamentosManuais} descarga(s) lançada(s) direto pelo administrador no período, somando todos os postos, não têm caminhão nem conciliação e não entram nos fretes.
        </p>
      )}

      {!f.linhas.length ? (
        <Secao titulo="Nenhum frete a receber">
          <Vazio>Nenhuma descarga conciliada neste período.</Vazio>
        </Secao>
      ) : (
        <div className="mb-6 space-y-5">
          <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
            {!posto && <QuadrosPostos linhas={f.linhas} f={f} filtro={filtro} />}
            <QuadroCaminhoes linhas={f.linhas} f={f} filtro={filtro} />
          </div>
          <PlanilhaDescargas linhas={f.linhas} f={f} filtro={filtro} />
        </div>
      )}

      <p className="mb-6 text-xs text-slate-500">
        Só entram descargas conciliadas por todos os postos envolvidos. O frete é cobrado do posto onde o produto foi descarregado. Volume arredondado aos 1.000 L mais próximos para o cálculo (o real aparece embaixo quando for diferente). Viagens =
        litros puxados ÷ carga do caminhão.
      </p>
      <HistoricoAlteracoes
        titulo="Histórico dos valores de frete"
        filtros={[
          { tabela: "frete_tarifas", ids: f.tarifas.map((t) => t.id) },
          { tabela: "frete_especiais", ids: (idsEspeciais ?? []).map((e) => e.id) },
        ]}
      />
    </div>
  );
}
