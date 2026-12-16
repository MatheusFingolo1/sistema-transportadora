import "server-only";
import { criarClienteServidor } from "./supabase/server";
import { criarClienteAdmin } from "./supabase/admin";
import type { CaminhaoInfo, ConfigEmpresa, Nomes, Programacao, Tratamento } from "./programacao";

export type Opcao = { id: string; nome: string };
export type OpcoesProgramacao = {
  motoristas: Opcao[];
  bases: Opcao[];
  postos: Opcao[];
  produtos: Opcao[];
  caminhoes: CaminhaoInfo[];
  config: ConfigEmpresa;
};

export async function carregarConfig(): Promise<ConfigEmpresa> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("configuracoes").select("chave, valor");
  const v = Object.fromEntries((data ?? []).map((c) => [c.chave, c.valor]));
  return {
    multiplo: Number(v.multiplo_compartimento_l ?? 1000) || 1000,
    permitirDividido: v.permitir_compartimento_dividido !== false,
  };
}

/** Opções para o formulário (somente administrador). Inclui inativos já usados na viagem. */
export async function carregarOpcoes(usados: Partial<Record<"motoristas" | "bases" | "postos" | "produtos" | "caminhoes", string[]>> = {}): Promise<OpcoesProgramacao> {
  const supabase = await criarClienteServidor();
  const ativosOu = (ids?: string[]) => (ids?.length ? `ativo.eq.true,id.in.(${ids.join(",")})` : "ativo.eq.true");
  const [m, b, p, pr, c, config] = await Promise.all([
    supabase.from("motoristas").select("id, nome").or(ativosOu(usados.motoristas)).order("nome"),
    supabase.from("bases").select("id, nome").or(ativosOu(usados.bases)).order("nome"),
    supabase.from("postos").select("id, nome").or(ativosOu(usados.postos)).order("ordem"),
    supabase.from("produtos").select("id, nome").or(ativosOu(usados.produtos)).order("nome"),
    supabase.from("caminhoes").select("id, placa, capacidade_total_l, compartimentos(numero, capacidade_l)").or(ativosOu(usados.caminhoes)).order("placa"),
    carregarConfig(),
  ]);
  return {
    motoristas: m.data ?? [],
    bases: b.data ?? [],
    postos: p.data ?? [],
    produtos: pr.data ?? [],
    caminhoes: (c.data ?? []).map((x) => ({
      id: x.id,
      placa: x.placa,
      capacidade_total_l: x.capacidade_total_l,
      compartimentos: [...(x.compartimentos ?? [])].sort((a, b) => a.numero - b.numero),
    })),
    config,
  };
}

export function nomesDe(o: OpcoesProgramacao): Nomes {
  const mapa = (l: Opcao[]) => Object.fromEntries(l.map((x) => [x.id, x.nome]));
  return { postos: mapa(o.postos), bases: mapa(o.bases), produtos: mapa(o.produtos), motoristas: mapa(o.motoristas) };
}

/**
 * Nomes de postos, bases, produtos, motoristas e placas para exibir registros
 * que o usuário JÁ pode ver (as linhas vêm filtradas pelas permissões do banco).
 * Usa a chave do servidor só para traduzir ids em nomes.
 */
export async function nomesPorIds(ids: { postos?: (string | null)[]; bases?: (string | null)[]; produtos?: (string | null)[]; motoristas?: (string | null)[]; caminhoes?: (string | null)[] }) {
  const admin = criarClienteAdmin();
  const limpar = (l?: (string | null)[]) => [...new Set((l ?? []).filter((x): x is string => !!x))];
  const buscar = async (tabela: string, campo: string, lista: string[]) => {
    if (!lista.length) return {} as Record<string, string>;
    const { data } = await admin.from(tabela).select(`id, ${campo}`).in("id", lista);
    return Object.fromEntries(((data ?? []) as unknown as Record<string, string>[]).map((r) => [r.id, r[campo]]));
  };
  const [postos, bases, produtos, motoristas, caminhoes] = await Promise.all([
    buscar("postos", "nome", limpar(ids.postos)),
    buscar("bases", "nome", limpar(ids.bases)),
    buscar("produtos", "nome", limpar(ids.produtos)),
    buscar("motoristas", "nome", limpar(ids.motoristas)),
    buscar("caminhoes", "placa", limpar(ids.caminhoes)),
  ]);
  return { postos, bases, produtos, motoristas, caminhoes };
}

export type ViagemRow = {
  id: string;
  data_retirada: string | null;
  motorista_id: string | null;
  caminhao_id: string | null;
  ordem: number | null;
  observacoes: string | null;
  status: "rascunho" | "aprovada" | "cancelada";
  aprovada_por: string | null;
  aprovada_em: string | null;
  mensagem: string | null;
  criado_em: string;
};
export type BaseRow = { id: string; ordem: number; base_id: string | null; horario_previsto: string | null };
export type EntregaRow = {
  id: string;
  viagem_base_id: string;
  ordem: number;
  posto_nota_id: string | null;
  descarrega_no_posto_nota: boolean;
  posto_destino_id: string | null;
  tratamento: Exclude<Tratamento, ""> | null;
  devolucao_posto_id: string | null;
  devolucao_pedido_original: string | null;
  observacao: string | null;
};
export type ItemRow = { id: string; entrega_id: string; ordem: number; produto_id: string | null; volume_l: number | null; numero_pedido: string | null };
export type AlocacaoRow = { id: string; item_id: string; compartimento_numero: number; capacidade_l: number; volume_l: number };

/** Lê a viagem com tudo o que o usuário logado pode ver (as permissões são do banco). */
export async function lerViagem(id: string) {
  const supabase = await criarClienteServidor();
  const { data: viagem } = await supabase.from("viagens").select("*").eq("id", id).maybeSingle();
  if (!viagem) return null;
  const [{ data: bases }, { data: entregas }, { data: itens }, { data: alocacoes }] = await Promise.all([
    supabase.from("viagem_bases").select("id, ordem, base_id, horario_previsto").eq("viagem_id", id).order("ordem"),
    supabase.from("viagem_entregas").select("*").eq("viagem_id", id).order("ordem"),
    supabase.from("viagem_itens").select("id, entrega_id, ordem, produto_id, volume_l, numero_pedido").eq("viagem_id", id).order("ordem"),
    supabase.from("viagem_alocacoes").select("id, item_id, compartimento_numero, capacidade_l, volume_l").eq("viagem_id", id).order("compartimento_numero"),
  ]);
  return {
    viagem: viagem as ViagemRow,
    bases: (bases ?? []) as BaseRow[],
    entregas: (entregas ?? []) as EntregaRow[],
    itens: (itens ?? []) as ItemRow[],
    alocacoes: (alocacoes ?? []) as AlocacaoRow[],
  };
}

export type ViagemLida = NonNullable<Awaited<ReturnType<typeof lerViagem>>>;

/** Converte os registros do banco no formato do formulário (a chave do item é o id). */
export function paraProgramacao(v: ViagemLida): Programacao {
  return {
    data_retirada: v.viagem.data_retirada ?? "",
    motorista_id: v.viagem.motorista_id ?? "",
    caminhao_id: v.viagem.caminhao_id ?? "",
    ordem: v.viagem.ordem ? String(v.viagem.ordem) : "",
    observacoes: v.viagem.observacoes ?? "",
    bases: v.bases.map((b) => ({
      chave: b.id,
      base_id: b.base_id ?? "",
      horario_previsto: b.horario_previsto?.slice(0, 5) ?? "",
      entregas: v.entregas
        .filter((e) => e.viagem_base_id === b.id)
        .map((e) => ({
          chave: e.id,
          posto_nota_id: e.posto_nota_id ?? "",
          descarrega_no_posto_nota: e.descarrega_no_posto_nota,
          posto_destino_id: e.descarrega_no_posto_nota ? "" : (e.posto_destino_id ?? ""),
          tratamento: e.tratamento ?? "",
          devolucao_posto_id: e.devolucao_posto_id ?? "",
          devolucao_pedido_original: e.devolucao_pedido_original ?? "",
          observacao: e.observacao ?? "",
          itens: v.itens
            .filter((i) => i.entrega_id === e.id)
            .map((i) => ({ chave: i.id, produto_id: i.produto_id ?? "", volume_l: i.volume_l ? String(i.volume_l) : "", numero_pedido: i.numero_pedido ?? "" })),
        })),
    })),
    alocacoes: v.alocacoes.map((a) => ({ compartimento_numero: a.compartimento_numero, capacidade_l: a.capacidade_l, item_chave: a.item_id, volume_l: a.volume_l })),
  };
}

export const NOME_STATUS_VIAGEM = { rascunho: "Rascunho", aprovada: "Aprovada", cancelada: "Cancelada" } as const;

export const NOME_ESTADO_CONC = {
  pendente: "Pendente de recebimento de nota ou produto",
  avancado_baixa: "Produto avançado ou dado baixa",
  concluida: "Conciliação executada",
} as const;
export type EstadoConc = keyof typeof NOME_ESTADO_CONC;

export const NOME_PAPEL_CONC = { nota: "Posto da nota", recebedor: "Posto que recebeu", nota_e_recebedor: "Posto da nota e recebedor" } as const;
export const NOME_DESTINO_SALDO = { devolucao_produto: "Devolvido fisicamente como produto", baixa: "Dada baixa" } as const;
