import "server-only";
import { criarClienteServidor } from "./supabase/server";
import { hojeBrasilia } from "./formato";

export type Tanque = { id: string; numero: number; produto_id: string; capacidade_l: number; ativo: boolean };
export type Medicao = { id: string; data: string; observacoes: string | null; registrado_em: string; tanques: { tanque_id: string; produto_id: string; capacidade_l: number; volume_l: number }[] };

/** Soma dias a uma data "AAAA-MM-DD". */
export function somarDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export function diaSemana(data: string) {
  return DIAS_SEMANA[new Date(`${data}T12:00:00Z`).getUTCDay()];
}

export async function carregarTanques(postoId: string, somenteAtivos = false) {
  const supabase = await criarClienteServidor();
  let q = supabase.from("posto_tanques").select("id, numero, produto_id, capacidade_l, ativo").eq("posto_id", postoId).order("numero");
  if (somenteAtivos) q = q.eq("ativo", true);
  const { data } = await q;
  return (data ?? []) as Tanque[];
}

export async function lerMedicao(postoId: string, data: string): Promise<Medicao | null> {
  const supabase = await criarClienteServidor();
  const { data: m } = await supabase
    .from("estoque_medicoes")
    .select("id, data, observacoes, registrado_em, estoque_medicao_tanques(tanque_id, produto_id, capacidade_l, volume_l)")
    .eq("posto_id", postoId)
    .eq("data", data)
    .maybeSingle();
  if (!m) return null;
  return { id: m.id, data: m.data, observacoes: m.observacoes, registrado_em: m.registrado_em, tanques: m.estoque_medicao_tanques ?? [] };
}

function somaPorProduto(m: Medicao | null) {
  const mapa = new Map<string, number>();
  for (const t of m?.tanques ?? []) mapa.set(t.produto_id, (mapa.get(t.produto_id) ?? 0) + t.volume_l);
  return mapa;
}

export type LinhaFechamento = {
  produto_id: string;
  inicial: number | null;
  descargas: number;
  qtdDescargas: number;
  final: number | null;
  estimada: number | null;
  informada: number | null;
  diferenca: number | null; // informada - estimada: positivo = sobra de produto, negativo = falta
};

/**
 * Fechamento do dia (dia da venda):
 * venda estimada = estoque 00:00 do dia + descargas do dia - estoque 00:00 do dia seguinte.
 * Compara com a venda informada pelo escritório.
 */
export async function calcularFechamento(postoId: string, data: string, tanques: Tanque[]) {
  const supabase = await criarClienteServidor();
  const [inicial, final, { data: desc }, { data: vendas }] = await Promise.all([
    lerMedicao(postoId, data),
    lerMedicao(postoId, somarDias(data, 1)),
    supabase.rpc("descargas_do_dia", { p_posto: postoId, p_data: data }),
    supabase.from("estoque_vendas").select("produto_id, volume_l, registrado_em").eq("posto_id", postoId).eq("data", data),
  ]);
  const ini = somaPorProduto(inicial);
  const fim = somaPorProduto(final);
  const descargas = (desc ?? []) as { produto_id: string; volume_l: number; quantidade: number }[];
  const produtos = [
    ...new Set([
      ...tanques.map((t) => t.produto_id),
      ...ini.keys(),
      ...fim.keys(),
      ...descargas.map((d) => d.produto_id),
      ...(vendas ?? []).map((v) => v.produto_id),
    ]),
  ];
  const linhas: LinhaFechamento[] = produtos.map((p) => {
    const d = descargas.find((x) => x.produto_id === p);
    const i = inicial ? (ini.get(p) ?? 0) : null;
    const f = final ? (fim.get(p) ?? 0) : null;
    const estimada = i !== null && f !== null ? i + Number(d?.volume_l ?? 0) - f : null;
    const venda = (vendas ?? []).find((v) => v.produto_id === p);
    const informada = venda ? venda.volume_l : null;
    return {
      produto_id: p,
      inicial: i,
      descargas: Number(d?.volume_l ?? 0),
      qtdDescargas: d?.quantidade ?? 0,
      final: f,
      estimada,
      informada,
      diferenca: estimada !== null && informada !== null ? informada - estimada : null,
    };
  });
  return { inicial, final, linhas, vendasRegistradas: (vendas ?? []).length > 0 };
}

/**
 * Estoque geral estimado agora, por produto: última medição + descargas
 * confirmadas pelos motoristas depois das 00:00 daquela medição.
 */
export async function estoqueEstimadoAtual(postoId: string, tanques: Tanque[]) {
  const supabase = await criarClienteServidor();
  const { data: ultima } = await supabase.from("estoque_medicoes").select("data").eq("posto_id", postoId).lte("data", hojeBrasilia()).order("data", { ascending: false }).limit(1).maybeSingle();
  if (!ultima) return null;
  const medicao = await lerMedicao(postoId, ultima.data);
  const { data: desc } = await supabase.rpc("descargas_desde", { p_posto: postoId, p_inicio: `${ultima.data}T00:00:00-03:00` });
  const base = somaPorProduto(medicao);
  const produtos = [...new Set([...tanques.filter((t) => t.ativo).map((t) => t.produto_id), ...base.keys()])];
  return {
    data: ultima.data,
    linhas: produtos.map((p) => {
      const capacidade = tanques.filter((t) => t.ativo && t.produto_id === p).reduce((s, t) => s + t.capacidade_l, 0);
      const descargas = Number(((desc ?? []) as { produto_id: string; volume_l: number }[]).find((d) => d.produto_id === p)?.volume_l ?? 0);
      const medido = base.get(p) ?? 0;
      return { produto_id: p, medido, descargas, estimado: medido + descargas, capacidade };
    }),
  };
}

export async function postosDoUsuario(admin: boolean) {
  const supabase = await criarClienteServidor();
  // As permissões do banco já limitam o escritório aos próprios postos
  const { data } = await supabase.from("postos").select("id, nome, ativo").order("ordem");
  return (data ?? []).filter((p) => admin || p.ativo);
}
