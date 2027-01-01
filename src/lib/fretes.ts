import "server-only";
import { criarClienteServidor } from "./supabase/server";

export type LinhaFrete = {
  origem: "motorista" | "manual" | "pendente";
  id: string;
  viagem_id: string | null;
  data: string;
  caminhao_id: string | null;
  base_id: string | null;
  produto_id: string;
  posto_nota_id: string | null;
  posto_id: string;
  numero_pedido: string | null;
  /** volume real */
  volume_l: number;
  /** volume arredondado ao múltiplo de 1.000 L, usado no frete e nas viagens */
  volume_frete_l: number;
  viagem_total_l: number | null;
};
export type Tarifa = { id: string; caminhao_id: string | null; valor_litro: number; vigente_desde: string };
export type CaminhaoFrete = { id: string; placa: string; capacidade_total_l: number };
export type PostoFrete = { id: string; nome: string; quadro_fretes: number; ativo: boolean };

export type LinhaCalculada = LinhaFrete & { tarifa: number | null; frete: number };
export type DiaFrete = { data: string; linhas: LinhaCalculada[]; litros: number; frete: number; viagens: number; parcial: boolean };
export type RelatorioCaminhao = { caminhao: CaminhaoFrete; dias: DiaFrete[]; litros: number; frete: number; viagens: number; diasParciais: number };

const PAGINA = 1000;

/** Lê todas as linhas do período (a API devolve no máximo 1.000 por vez). */
async function lerLinhas(inicio: string, fim: string) {
  const supabase = await criarClienteServidor();
  const linhas: LinhaFrete[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .rpc("fretes_linhas", { p_inicio: inicio, p_fim: fim })
      .order("data")
      .order("viagem_id")
      .order("id")
      .range(de, de + PAGINA - 1);
    if (error) return { linhas, erro: error };
    linhas.push(...((data ?? []) as LinhaFrete[]));
    if ((data ?? []).length < PAGINA) return { linhas, erro: null };
  }
}

/** Valor por litro na data: o do próprio caminhão, se houver; senão, o geral. */
export function tarifaEm(tarifas: Tarifa[], caminhaoId: string | null, data: string): number | null {
  const ultima = (id: string | null) =>
    tarifas.filter((t) => t.caminhao_id === id && t.vigente_desde <= data).sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
  const t = (caminhaoId && ultima(caminhaoId)) || ultima(null);
  return t ? Number(t.valor_litro) : null;
}

const centavos = (v: number) => Math.round(v * 100 + 1e-6) / 100;
const soma = <T,>(lista: T[], f: (x: T) => number) => lista.reduce((s, x) => s + f(x), 0);

/**
 * Dia com viagem parcial: alguma viagem do dia saiu com menos que a carga do
 * caminhão. Lançamentos manuais não dizem a viagem, então nesses dias vale o
 * total puxado: se não fecha um número inteiro de cargas, houve viagem parcial.
 */
function temParcial(linhas: LinhaFrete[], capacidade: number) {
  if (linhas.some((l) => l.origem === "manual")) return soma(linhas, (l) => l.volume_frete_l) % capacidade !== 0;
  return linhas.some((l) => (l.viagem_total_l ?? 0) < capacidade);
}

export function montarCaminhao(caminhao: CaminhaoFrete, linhas: LinhaCalculada[]): RelatorioCaminhao {
  const cap = caminhao.capacidade_total_l;
  const dias = [...new Set(linhas.map((l) => l.data))].sort().map((data): DiaFrete => {
    const doDia = linhas.filter((l) => l.data === data);
    const litros = soma(doDia, (l) => l.volume_frete_l);
    return { data, linhas: doDia, litros, frete: centavos(soma(doDia, (l) => l.frete)), viagens: litros / cap, parcial: temParcial(doDia, cap) };
  });
  const litros = soma(dias, (d) => d.litros);
  return { caminhao, dias, litros, frete: centavos(soma(dias, (d) => d.frete)), viagens: litros / cap, diasParciais: dias.filter((d) => d.parcial).length };
}

export async function carregarFretes(inicio: string, fim: string) {
  const supabase = await criarClienteServidor();
  const [{ linhas, erro }, t, c, p, pr, b] = await Promise.all([
    lerLinhas(inicio, fim),
    supabase.from("frete_tarifas").select("id, caminhao_id, valor_litro, vigente_desde").order("vigente_desde", { ascending: false }),
    supabase.from("caminhoes").select("id, placa, capacidade_total_l, ativo").order("placa"),
    supabase.from("postos").select("id, nome, quadro_fretes, ativo").order("ordem"),
    supabase.from("produtos").select("id, nome"),
    supabase.from("bases").select("id, nome"),
  ]);
  const falha = erro ?? t.error ?? c.error ?? p.error ?? pr.error ?? b.error;
  if (falha) return { ok: false as const, erro: falha };

  const tarifas = (t.data ?? []) as Tarifa[];
  const calculadas: LinhaCalculada[] = linhas.map((l) => {
    const tarifa = tarifaEm(tarifas, l.caminhao_id, l.data);
    return { ...l, tarifa, frete: centavos(l.volume_frete_l * (tarifa ?? 0)) };
  });
  const registradas = calculadas.filter((l) => l.origem !== "pendente");
  const nomes = (lista: { id: string; nome: string }[] | null) => Object.fromEntries((lista ?? []).map((x) => [x.id, x.nome])) as Record<string, string>;
  const caminhoes = (c.data ?? []) as (CaminhaoFrete & { ativo: boolean })[];
  return {
    ok: true as const,
    tarifas,
    caminhoes,
    postos: (p.data ?? []) as PostoFrete[],
    produtos: nomes(pr.data),
    bases: nomes(b.data),
    relatorios: caminhoes.map((cam) => montarCaminhao(cam, registradas.filter((l) => l.caminhao_id === cam.id))).filter((r) => r.dias.length > 0),
    semCaminhao: registradas.filter((l) => !l.caminhao_id),
    pendentes: calculadas.filter((l) => l.origem === "pendente"),
  };
}
