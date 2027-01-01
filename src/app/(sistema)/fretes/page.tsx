import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { data as fData, hojeBrasilia, reais } from "@/lib/formato";
import { carregarFretes, tarifaEm, type CaminhaoFrete, type LinhaCalculada, type PostoFrete, type RelatorioCaminhao, type Tarifa } from "@/lib/fretes";
import { definirCaminhaoManual, salvarTarifa } from "@/lib/acoes/fretes";
import { Formulario } from "@/components/formulario";
import { HistoricoAlteracoes } from "@/components/historico";
import { Campo, Etiqueta, Secao, Selecao, Titulo, Vazio, estiloInput } from "@/components/ui";

const fmtLitros = new Intl.NumberFormat("pt-BR");
const fmtViagens = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const fmtTarifa = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const DATA = /^\d{4}-\d{2}-\d{2}$/;

const borda = "border border-slate-400";
const celula = `${borda} px-2 py-1 text-center`;
const tituloVerde = `${borda} bg-[#DAF2D0] px-2 py-1 text-center font-semibold`;
const tituloAzul = `${borda} bg-[#C0E6F5] px-2 py-1 text-center font-semibold`;

type Nomes = { produtos: Record<string, string>; bases: Record<string, string>; postos: Record<string, string> };

function Dinheiro({ valor, className = "" }: { valor: number; className?: string }) {
  return <td className={`${celula} whitespace-nowrap text-right tabular-nums ${className}`}>{reais(valor)}</td>;
}

/** Planilha de descargas do caminhão: uma linha por produto e posto, com o total de cada dia. */
function PlanilhaDescargas({ r, nomes }: { r: RelatorioCaminhao; nomes: Nomes }) {
  const tarifas = [...new Set(r.dias.flatMap((d) => d.linhas.map((l) => l.tarifa)))];
  const unica = tarifas.length === 1 ? tarifas[0] : undefined;
  const colunas = ["Data", "Base", "Volume", "Produto", "Posto nota", "Posto descarga", "Nº do pedido", `Frete (volume × ${unica ? fmtTarifa.format(unica).replace(/^R\$\s*/, "") : "valor do litro"})`];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse bg-white text-xs text-slate-900" aria-label={`Planilha de descargas ${r.caminhao.placa}`}>
        <thead>
          <tr>
            <th colSpan={8} className={`${tituloVerde} uppercase`}>
              Planilha de descargas
            </th>
          </tr>
          <tr>
            {colunas.map((c) => (
              <th key={c} className={`${tituloAzul} uppercase`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        {r.dias.map((d) => (
          <tbody key={d.data} data-dia={d.data}>
            {d.linhas.map((l) => (
              <tr key={l.id}>
                <td className={celula}>{l.viagem_id ? <Link href={`/viagens/${l.viagem_id}`} className="text-blue-700 hover:underline">{fData(l.data)}</Link> : fData(l.data)}</td>
                <td className={celula}>{(l.base_id && nomes.bases[l.base_id]) || "—"}</td>
                <td className={`${celula} tabular-nums`}>
                  {fmtLitros.format(l.volume_frete_l)}
                  {l.volume_l !== l.volume_frete_l && <span className="block text-[10px] text-slate-500">real {fmtLitros.format(l.volume_l)}</span>}
                </td>
                <td className={celula}>{nomes.produtos[l.produto_id] ?? "—"}</td>
                <td className={celula}>{(l.posto_nota_id && nomes.postos[l.posto_nota_id]) || "—"}</td>
                <td className={celula}>{nomes.postos[l.posto_id] ?? "—"}</td>
                <td className={celula}>{l.numero_pedido ?? "—"}</td>
                <Dinheiro valor={l.frete} />
              </tr>
            ))}
            <tr className={`font-semibold ${d.parcial ? "bg-amber-100" : "bg-slate-100"}`}>
              <td className={`${celula} text-left`} colSpan={2}>
                Total de {fData(d.data)}
              </td>
              <td className={`${celula} tabular-nums`}>{fmtLitros.format(d.litros)}</td>
              <td className={`${celula} text-left`} colSpan={4}>
                {fmtViagens.format(d.viagens)} {d.viagens === 1 ? "viagem" : "viagens"} {d.parcial && <Etiqueta tipo="pendente">⚠ viagem parcial</Etiqueta>}
              </td>
              <Dinheiro valor={d.frete} />
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** Quadro de postos com frete e litros, como na planilha. */
function QuadroPostos({ postos, linhas }: { postos: PostoFrete[]; linhas: LinhaCalculada[] }) {
  const valores = postos.map((p) => {
    const doPosto = linhas.filter((l) => l.posto_id === p.id);
    return { p, frete: doPosto.reduce((s, l) => s + l.frete, 0), litros: doPosto.reduce((s, l) => s + l.volume_frete_l, 0) };
  });
  const visiveis = valores.filter((v) => v.p.ativo || v.litros > 0);
  if (!visiveis.length) return null;
  return (
    <table className="w-full border-collapse bg-white text-xs text-slate-900">
      <thead>
        <tr className="uppercase">
          <th className={tituloVerde}>Postos</th>
          <th className={tituloVerde}>Fretes a receber</th>
          <th className={tituloVerde}>Litros</th>
        </tr>
      </thead>
      <tbody>
        {visiveis.map(({ p, frete, litros }) => (
          <tr key={p.id} className={litros ? "" : "text-slate-400"}>
            <td className={celula}>{p.nome}</td>
            <Dinheiro valor={frete} />
            <td className={`${celula} tabular-nums`}>{fmtLitros.format(litros)}</td>
          </tr>
        ))}
        <tr className="bg-[#C0E6F5] font-semibold">
          <td className={celula}>TOTAL</td>
          <Dinheiro valor={visiveis.reduce((s, v) => s + v.frete, 0)} />
          <td className={`${celula} tabular-nums`}>{fmtLitros.format(visiveis.reduce((s, v) => s + v.litros, 0))}</td>
        </tr>
      </tbody>
    </table>
  );
}

function QuadroTotais({ titulo, litros, viagens, frete, rotuloFrete }: { titulo?: string; litros: number; viagens: number; frete: number; rotuloFrete: string }) {
  const cab = titulo ? tituloAzul : tituloVerde;
  return (
    <table className="w-full border-collapse bg-white text-xs text-slate-900" aria-label={titulo ? "Total geral" : "Total do caminhão"}>
      <thead className="uppercase">
        {titulo && (
          <tr>
            <th colSpan={3} className={tituloVerde}>
              {titulo}
            </th>
          </tr>
        )}
        <tr>
          <th className={cab}>Litros puxados</th>
          <th className={cab}>Viagens dadas</th>
          <th className={cab}>{rotuloFrete}</th>
        </tr>
      </thead>
      <tbody>
        <tr className="text-sm font-semibold">
          <td className={`${celula} tabular-nums`}>{fmtLitros.format(litros)}</td>
          <td className={`${celula} tabular-nums`}>{fmtViagens.format(viagens)}</td>
          <Dinheiro valor={frete} />
        </tr>
      </tbody>
    </table>
  );
}

function ValorPorLitro({ tarifas, caminhoes, hoje }: { tarifas: Tarifa[]; caminhoes: CaminhaoFrete[]; hoje: string }) {
  const geral = tarifaEm(tarifas, null, hoje);
  const proprias = caminhoes.filter((c) => tarifas.some((t) => t.caminhao_id === c.id && t.vigente_desde <= hoje));
  const placa = (id: string | null) => (id ? (caminhoes.find((c) => c.id === id)?.placa ?? "—") : "Todos os caminhões");
  return (
    <Secao titulo="Valor do litro puxado">
      <p className="mb-4 text-slate-700">
        Hoje: <strong className="text-xl text-slate-900">{geral === null ? "não definido" : fmtTarifa.format(geral)}</strong> por litro
        {proprias.map((c) => (
          <span key={c.id} className="ml-3 text-sm">
            {c.placa}: <strong>{fmtTarifa.format(tarifaEm(tarifas, c.id, hoje)!)}</strong>
          </span>
        ))}
      </p>
      <Formulario acao={salvarTarifa} textoBotao="Salvar valor">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="Valor por litro (R$)" nome="valor_litro" padrao={geral === null ? "" : String(geral).replace(".", ",")} obrigatorio inputMode="decimal" />
          <Campo rotulo="Vale a partir de" nome="vigente_desde" tipo="date" padrao={hoje} obrigatorio ajuda="Os dias anteriores continuam com o valor antigo." />
          <Selecao rotulo="Vale para" nome="caminhao_id" vazio="Todos os caminhões" opcoes={caminhoes.map((c) => ({ valor: c.id, texto: `Só o ${c.placa}` }))} />
          <Campo rotulo="Motivo (opcional)" nome="motivo_alteracao" />
        </div>
      </Formulario>
      {tarifas.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-blue-700">Ver todos os valores cadastrados</summary>
          <ul className="mt-2 space-y-1">
            {tarifas.map((t) => (
              <li key={t.id}>
                {fmtTarifa.format(Number(t.valor_litro))} a partir de {fData(t.vigente_desde)} · {placa(t.caminhao_id)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Secao>
  );
}

export default async function Fretes({ searchParams }: PageProps<"/fretes">) {
  await exigirAdmin();
  const { de, ate, caminhao } = await searchParams;
  const hoje = hojeBrasilia();
  const valida = (v: unknown): v is string => typeof v === "string" && DATA.test(v) && !Number.isNaN(Date.parse(v));
  const inicio = valida(de) ? de : `${hoje.slice(0, 7)}-01`;
  const ultimoDia = new Date(Date.UTC(Number(inicio.slice(0, 4)), Number(inicio.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const fim = valida(ate) && ate >= inicio ? ate : ultimoDia;
  const mes = (passo: number) => {
    const d = new Date(Date.UTC(Number(inicio.slice(0, 4)), Number(inicio.slice(5, 7)) - 1 + passo, 1));
    const primeiro = d.toISOString().slice(0, 10);
    const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    return `/fretes?de=${primeiro}&ate=${ultimo}${typeof caminhao === "string" ? `&caminhao=${caminhao}` : ""}`;
  };

  const f = await carregarFretes(inicio, fim);
  if (!f.ok) {
    // Tabela, função ou coluna inexistente: o arquivo de atualização do banco ainda não foi rodado
    const semBanco = ["42P01", "42883", "42703", "PGRST202", "PGRST205"].includes(f.erro.code);
    return (
      <div>
        <Titulo>Fretes a receber</Titulo>
        <Secao titulo={semBanco ? "Falta atualizar o banco de dados" : "Não foi possível carregar os fretes"}>
          <p className="text-sm text-slate-700">
            {semBanco ? "Rode o arquivo 0014_fretes_a_receber.sql no SQL Editor do Supabase e recarregue esta página." : f.erro.message}
          </p>
        </Secao>
      </div>
    );
  }

  const escolhido = f.caminhoes.find((c) => c.id === caminhao);
  const relatorios = escolhido ? f.relatorios.filter((r) => r.caminhao.id === escolhido.id) : f.relatorios;
  const pendentes = escolhido ? f.pendentes.filter((l) => l.caminhao_id === escolhido.id) : f.pendentes;
  const nomes: Nomes = { produtos: f.produtos, bases: f.bases, postos: Object.fromEntries(f.postos.map((p) => [p.id, p.nome])) };
  const quadros = [1, 2].map((q) => f.postos.filter((p) => p.quadro_fretes === q));
  const total = (campo: "litros" | "frete" | "viagens") => relatorios.reduce((s, r) => s + r[campo], 0);
  const aba = (id: string | null, texto: string) => (
    <Link
      key={texto}
      href={`/fretes?de=${inicio}&ate=${fim}${id ? `&caminhao=${id}` : ""}`}
      aria-current={(escolhido?.id ?? null) === id ? "page" : undefined}
      className={`rounded-md px-3 py-1.5 text-sm ${(escolhido?.id ?? null) === id ? "bg-[#0B2545] font-semibold text-white" : "border border-slate-300 bg-white hover:bg-slate-50"}`}
    >
      {texto}
    </Link>
  );

  return (
    <div>
      <Titulo>Fretes a receber</Titulo>
      <ValorPorLitro tarifas={f.tarifas} caminhoes={f.caminhoes} hoje={hoje} />

      <form className="mb-3 flex flex-wrap items-end gap-2">
        {escolhido && <input type="hidden" name="caminhao" value={escolhido.id} />}
        <label className="text-sm">
          De
          <input type="date" name="de" defaultValue={inicio} key={inicio} className={estiloInput} />
        </label>
        <label className="text-sm">
          Até
          <input type="date" name="ate" defaultValue={fim} key={fim} className={estiloInput} />
        </label>
        <button className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50">Ver período</button>
        <Link href={mes(-1)} className="px-2 py-2 text-sm text-blue-700 hover:underline">
          ← mês anterior
        </Link>
        <Link href={mes(1)} className="px-2 py-2 text-sm text-blue-700 hover:underline">
          mês seguinte →
        </Link>
      </form>
      <nav aria-label="Caminhões" className="mb-5 flex flex-wrap gap-2">
        {aba(null, "Todos os caminhões")}
        {f.caminhoes.filter((c) => c.ativo || f.relatorios.some((r) => r.caminhao.id === c.id)).map((c) => aba(c.id, c.placa))}
      </nav>

      {f.semCaminhao.length > 0 && (
        <Secao titulo="Descargas sem caminhão informado">
          <p className="mb-3 text-sm text-amber-900">
            {fmtLitros.format(f.semCaminhao.reduce((s, l) => s + l.volume_frete_l, 0))} L lançados pelo administrador ainda <strong>não entram nos totais</strong>. Escolha o caminhão de cada descarga.
          </p>
          <ul className="space-y-3 text-sm">
            {f.semCaminhao.map((l) => (
              <li key={l.id} data-sem-caminhao={l.id} className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-3">
                <span>
                  {fData(l.data)} · {nomes.postos[l.posto_id]} · {nomes.produtos[l.produto_id]} · {fmtLitros.format(l.volume_l)} L
                </span>
                <Formulario acao={definirCaminhaoManual.bind(null, l.id)} className="flex flex-wrap items-center gap-2">
                  <select name="caminhao_id" aria-label="Caminhão" defaultValue="" className={`${estiloInput} mt-0 w-40`}>
                    <option value="">Caminhão</option>
                    {f.caminhoes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.placa}
                      </option>
                    ))}
                  </select>
                </Formulario>
              </li>
            ))}
          </ul>
        </Secao>
      )}

      {!relatorios.length && (
        <Secao titulo={`${fData(inicio)} a ${fData(fim)}`}>
          <Vazio>Nenhuma descarga registrada {escolhido ? `para o ${escolhido.placa} ` : ""}neste período.</Vazio>
        </Secao>
      )}

      {relatorios.map((r) => {
        const linhas = r.dias.flatMap((d) => d.linhas);
        return (
          <section key={r.caminhao.id} data-caminhao={r.caminhao.placa} className="mb-8">
            <h2 className="mb-2 flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-800">
              {r.caminhao.placa}
              <span className="text-sm font-normal text-slate-600">carga de {fmtLitros.format(r.caminhao.capacidade_total_l)} L</span>
              {r.diasParciais > 0 && <Etiqueta tipo="pendente">{r.diasParciais === 1 ? "1 dia com viagem parcial" : `${r.diasParciais} dias com viagem parcial`}</Etiqueta>}
            </h2>
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
              <PlanilhaDescargas r={r} nomes={nomes} />
              <div className="space-y-4">
                {quadros.map((postos, i) => (
                  <QuadroPostos key={i} postos={postos} linhas={linhas} />
                ))}
                <QuadroTotais litros={r.litros} viagens={r.viagens} frete={r.frete} rotuloFrete="Frete acumulado" />
              </div>
            </div>
          </section>
        );
      })}

      {relatorios.length > 1 && (
        <div className="mb-8 ml-auto max-w-xl">
          <QuadroTotais titulo={relatorios.map((r) => r.caminhao.placa).join(" + ")} litros={total("litros")} viagens={total("viagens")} frete={total("frete")} rotuloFrete="Total frete" />
        </div>
      )}

      {pendentes.length > 0 && (
        <Secao titulo="Viagens aprovadas ainda sem descarga registrada">
          <p className="mb-3 text-sm text-slate-600">
            Não entram nos totais acima até a descarga ser registrada: {fmtLitros.format(pendentes.reduce((s, l) => s + l.volume_frete_l, 0))} L, {reais(pendentes.reduce((s, l) => s + l.frete, 0))} de frete.
          </p>
          <ul className="space-y-1 text-sm">
            {pendentes.map((l) => (
              <li key={l.id}>
                <Link href={`/viagens/${l.viagem_id}`} className="text-blue-700 hover:underline">
                  {fData(l.data)}
                </Link>{" "}
                · {f.caminhoes.find((c) => c.id === l.caminhao_id)?.placa} · {nomes.postos[l.posto_id] ?? "—"} · {nomes.produtos[l.produto_id] ?? "—"} · {fmtLitros.format(l.volume_l)} L
              </li>
            ))}
          </ul>
        </Secao>
      )}

      <p className="mb-6 text-xs text-slate-500">
        Volume arredondado aos 1.000 L mais próximos para o cálculo do frete (o volume real aparece embaixo quando for diferente). Viagens = litros puxados ÷ carga do caminhão.
      </p>
      <HistoricoAlteracoes titulo="Histórico do valor por litro" filtros={[{ tabela: "frete_tarifas", ids: f.tarifas.map((t) => t.id) }]} />
    </div>
  );
}
