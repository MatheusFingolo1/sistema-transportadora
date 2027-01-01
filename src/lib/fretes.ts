import "server-only";
import { criarClienteServidor } from "./supabase/server";
import { hojeBrasilia } from "./formato";

const MESES_HISTORICO = 6;

export const NOME_SITUACAO = {
  sem_intercorrencia: "Conciliado sem intercorrências",
  baixa: "Dado baixa",
  devolucao: "Devolvido",
  avancado: "Avançado ou dado baixa",
} as const;

type LinhaBanco = {
  id: string;
  descarga_id: string;
  viagem_id: string;
  data: string;
  caminhao_id: string;
  motorista_id: string | null;
  base_id: string | null;
  produto_id: string;
  posto_nota_id: string;
  posto_id: string;
  numero_pedido: string | null;
  /** volume real */
  volume_l: number;
  /** volume arredondado ao múltiplo de 1.000 L, usado no frete e nas viagens */
  volume_frete_l: number;
  viagem_total_l: number;
  conciliada: boolean;
  situacao: keyof typeof NOME_SITUACAO;
  valor_especial: number | null;
};
export type LinhaFrete = LinhaBanco & { tarifa: number; frete: number; parcial: boolean };
export type Tarifa = { id: string; valor_litro: number; vigente_desde: string };
export type Especial = { id: string; viagem_id: string; valor_litro: number };
export type CaminhaoFrete = { id: string; placa: string; capacidade_total_l: number; ativo: boolean };
export type PostoFrete = { id: string; nome: string; quadro_fretes: number; ativo: boolean };

/** A mesma data, 6 meses atrás (atalho "últimos 6 meses"). */
export function seisMesesAtras(hoje: string) {
  const [a, m, d] = hoje.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(a, m - MESES_HISTORICO, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 - MESES_HISTORICO, Math.min(d, ultimoDia))).toISOString().slice(0, 10);
}

export type Filtro = { inicio: string; fim: string; posto: string | null; caminhao: string | null };

/** Lê o filtro do endereço: o período é livre. Sem datas: do início do mês até hoje. */
export function lerFiltro(p: Record<string, string | string[] | undefined>, hoje = hojeBrasilia()): Filtro {
  const data = (v: unknown, padrao: string) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : padrao);
  const inicio = data(p.de, `${hoje.slice(0, 7)}-01`);
  const fim = data(p.ate, hoje);
  const id = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
  const posto = id(p.posto);
  return { inicio, fim: fim < inicio ? inicio : fim, posto, caminhao: posto ? null : id(p.caminhao) };
}

export function enderecoFiltro(base: string, f: Filtro) {
  const q = new URLSearchParams({ de: f.inicio, ate: f.fim });
  if (f.posto) q.set("posto", f.posto);
  if (f.caminhao) q.set("caminhao", f.caminhao);
  return `${base}?${q}`;
}

const PAGINA = 1000;

/** Lê todas as linhas do período (a API devolve no máximo 1.000 por vez). */
async function lerLinhas(inicio: string, fim: string) {
  const supabase = await criarClienteServidor();
  const linhas: LinhaBanco[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .rpc("fretes_linhas", { p_inicio: inicio, p_fim: fim })
      .order("data")
      .order("viagem_id")
      .order("id")
      .range(de, de + PAGINA - 1);
    if (error) return { linhas, erro: error };
    linhas.push(...((data ?? []) as LinhaBanco[]));
    if ((data ?? []).length < PAGINA) return { linhas, erro: null };
  }
}

/** Valor geral do litro na data (tarifas em ordem da mais nova para a mais antiga). */
export function tarifaEm(tarifas: Tarifa[], data: string) {
  return Number(tarifas.find((t) => t.vigente_desde <= data)?.valor_litro ?? 0);
}

const centavos = (v: number) => Math.round(v * 100 + 1e-6) / 100;

export function somar(linhas: LinhaFrete[]) {
  return { litros: linhas.reduce((s, l) => s + l.volume_frete_l, 0), frete: centavos(linhas.reduce((s, l) => s + l.frete, 0)) };
}

/** Litros, frete e viagens (litros ÷ carga) de cada caminhão. */
export function porCaminhao(linhas: LinhaFrete[], caminhoes: CaminhaoFrete[]) {
  return caminhoes
    .map((caminhao) => {
      const s = somar(linhas.filter((l) => l.caminhao_id === caminhao.id));
      return { caminhao, ...s, viagens: s.litros / caminhao.capacidade_total_l };
    })
    .filter((c) => c.litros > 0);
}

/** Os dois quadros de postos da planilha. Postos inativos só aparecem se tiverem frete. */
export function quadrosPostos(linhas: LinhaFrete[], postos: PostoFrete[]) {
  return [1, 2].map((q) =>
    postos
      .filter((p) => p.quadro_fretes === q)
      .map((posto) => ({ posto, ...somar(linhas.filter((l) => l.posto_id === posto.id)) }))
      .filter((x) => x.posto.ativo || x.litros > 0),
  );
}

export async function carregarFretes(filtro: Filtro) {
  const supabase = await criarClienteServidor();
  const [{ linhas, erro }, t, c, p, pr, b, m, man] = await Promise.all([
    lerLinhas(filtro.inicio, filtro.fim),
    supabase.from("frete_tarifas").select("id, valor_litro, vigente_desde").order("vigente_desde", { ascending: false }),
    supabase.from("caminhoes").select("id, placa, capacidade_total_l, ativo").order("placa"),
    supabase.from("postos").select("id, nome, quadro_fretes, ativo").order("ordem"),
    supabase.from("produtos").select("id, nome"),
    supabase.from("bases").select("id, nome"),
    supabase.from("motoristas").select("id, nome"),
    supabase
      .from("descargas_manuais")
      .select("id", { count: "exact", head: true })
      .eq("ativo", true)
      .gte("data_hora_descarga", `${filtro.inicio}T00:00:00-03:00`)
      .lte("data_hora_descarga", `${filtro.fim}T23:59:59.999-03:00`),
  ]);
  const falha = erro ?? t.error ?? c.error ?? p.error ?? pr.error ?? b.error ?? m.error;
  if (falha) return { ok: false as const, erro: falha };

  const tarifas = (t.data ?? []) as Tarifa[];
  const caminhoes = (c.data ?? []) as CaminhaoFrete[];
  const postos = (p.data ?? []) as PostoFrete[];
  const capacidade = new Map(caminhoes.map((x) => [x.id, x.capacidade_total_l]));
  const calculadas = linhas
    .filter((l) => (!filtro.posto || l.posto_id === filtro.posto) && (!filtro.caminhao || l.caminhao_id === filtro.caminhao))
    .map((l): LinhaFrete => {
      const tarifa = l.valor_especial === null ? tarifaEm(tarifas, l.data) : Number(l.valor_especial);
      return { ...l, tarifa, frete: centavos(l.volume_frete_l * tarifa), parcial: l.viagem_total_l < (capacidade.get(l.caminhao_id) ?? 0) };
    });
  const nomes = (lista: { id: string; nome: string }[] | null) => Object.fromEntries((lista ?? []).map((x) => [x.id, x.nome])) as Record<string, string>;
  return {
    ok: true as const,
    tarifas,
    caminhoes,
    postos,
    nomes: {
      postos: nomes(postos),
      produtos: nomes(pr.data),
      bases: nomes(b.data),
      motoristas: nomes(m.data),
      caminhoes: Object.fromEntries(caminhoes.map((x) => [x.id, x.placa])) as Record<string, string>,
    },
    /** Só entra no frete a receber o que foi conciliado por todos os postos envolvidos. */
    linhas: calculadas.filter((l) => l.conciliada),
    aguardando: calculadas.filter((l) => !l.conciliada),
    lancamentosManuais: man.count ?? 0,
  };
}
export type DadosFretes = Extract<Awaited<ReturnType<typeof carregarFretes>>, { ok: true }>;
