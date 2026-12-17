import { criarClienteServidor } from "@/lib/supabase/server";
import { pesoProduto } from "@/lib/exportar-estoque";
import { somarDias } from "@/lib/estoque";

/** Abaixo disso o relatório mostra "-----" (não compensa programar). */
export const MINIMO_PEDIDO = 3000;

export type LinhaCabe = {
  produto: string;
  sigla: string;
  capacidade: number;
  estoque: number | null;
  venda: number;
  vendaOrigem: "calculadora" | "fixa" | "sem venda";
  chegada: number;
  chegadaOrigem: "calculadora" | "descargas" | "sem chegada";
  cabe: number | null;
};
export type PostoCabe = { id: string; nome: string; lancado: boolean; linhas: LinhaCabe[] };

/** GC, GA, GP, ET, S-10, S-500 (ou o próprio nome, se não reconhecer). */
export function siglaProduto(nome: string) {
  const n = nome.toLowerCase();
  if (n.includes("gasolina") && n.includes("comum")) return "GC";
  if (n.includes("aditivada")) return "GA";
  if (n.includes("podium") || n.includes("premium") || n.includes("v-power")) return "GP";
  if (n.includes("etanol")) return "ET";
  if (/s-?\s?10\b/.test(n)) return "S-10";
  if (/s-?\s?500\b/.test(n)) return "S-500";
  return nome;
}

/**
 * Quanto cabe em cada posto na manhã seguinte à data informada:
 * capacidade − (estoque das 00:00 − venda do dia + chegada do dia).
 * Venda: a da calculadora; se vazia, a venda fixa do posto.
 * Chegada: a da calculadora; se vazia, as descargas registradas no dia.
 */
export async function calcularCabeAmanha(data: string): Promise<PostoCabe[]> {
  const supabase = await criarClienteServidor();
  const [{ data: postos }, { data: tanques }, { data: produtos }, { data: medicoes }, { data: fixas }] = await Promise.all([
    supabase.from("postos").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("posto_tanques").select("posto_id, produto_id, capacidade_l, id").eq("ativo", true),
    supabase.from("produtos").select("id, nome"),
    supabase.from("estoque_medicoes").select("id, posto_id, estoque_medicao_tanques(tanque_id, produto_id, volume_l), estoque_medicao_produtos(produto_id, venda_prevista_l, chegada_prevista_l)").eq("data", data),
    supabase.from("posto_venda_fixa").select("posto_id, produto_id, volume_l"),
  ]);
  const nomeProduto = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";

  const resultado: PostoCabe[] = [];
  for (const posto of postos ?? []) {
    const tq = (tanques ?? []).filter((t) => t.posto_id === posto.id);
    if (!tq.length) continue;
    const med = (medicoes ?? []).find((m) => m.posto_id === posto.id);
    const { data: descargas } = med ? await supabase.rpc("descargas_do_dia", { p_posto: posto.id, p_data: data }) : { data: [] };
    const idsProdutos = [...new Set(tq.map((t) => t.produto_id))].sort(
      (a, b) => pesoProduto(nomeProduto(a)) - pesoProduto(nomeProduto(b)) || nomeProduto(a).localeCompare(nomeProduto(b)),
    );
    const linhas = idsProdutos.map((pid): LinhaCabe => {
      const doProduto = tq.filter((t) => t.produto_id === pid);
      const capacidade = doProduto.reduce((s, t) => s + t.capacidade_l, 0);
      const medidos = doProduto.map((t) => med?.estoque_medicao_tanques?.find((x) => x.tanque_id === t.id)?.volume_l);
      const estoque = med && medidos.every((v) => v !== undefined && v !== null) ? medidos.reduce((s: number, v) => s + (v ?? 0), 0) : null;
      const prev = med?.estoque_medicao_produtos?.find((x) => x.produto_id === pid);
      const fixa = (fixas ?? []).find((f) => f.posto_id === posto.id && f.produto_id === pid)?.volume_l ?? null;
      const desc = (descargas ?? []).find((d: { produto_id: string }) => d.produto_id === pid) as { volume_l: number } | undefined;
      const venda = prev?.venda_prevista_l ?? fixa;
      const chegada = prev?.chegada_prevista_l ?? (desc ? Number(desc.volume_l) : null);
      const cabe = estoque === null ? null : capacidade - (estoque - (venda ?? 0) + (chegada ?? 0));
      return {
        produto: nomeProduto(pid),
        sigla: siglaProduto(nomeProduto(pid)),
        capacidade,
        estoque,
        venda: venda ?? 0,
        vendaOrigem: prev?.venda_prevista_l != null ? "calculadora" : fixa != null ? "fixa" : "sem venda",
        chegada: chegada ?? 0,
        chegadaOrigem: prev?.chegada_prevista_l != null ? "calculadora" : desc ? "descargas" : "sem chegada",
        cabe,
      };
    });
    resultado.push({ id: posto.id, nome: posto.nome, lancado: !!med, linhas });
  }
  return resultado;
}

const fmt = new Intl.NumberFormat("pt-BR");

/** Texto para copiar no WhatsApp, no modelo pedido. */
export function textoCabeAmanha(data: string, hoje: string, postos: PostoCabe[]) {
  const [a, m, d] = somarDias(data, 1).split("-");
  const titulo = data === hoje ? `Para amanhã - ${d}/${m}/${a}` : `Para ${d}/${m}/${a}`;
  const blocos = postos.map((p) => {
    const linhas = p.linhas.map((l) => {
      if (l.cabe === null) return `${l.sigla}: estoque de hoje não lançado`;
      if (l.cabe <= 0) return `${l.sigla}: -----`;
      if (l.cabe < MINIMO_PEDIDO) return `${l.sigla}: ----- (${fmt.format(l.cabe)})`;
      return `${l.sigla}: ${fmt.format(l.cabe)}`;
    });
    return [p.nome, ...linhas].join("\n");
  });
  return [titulo, "", blocos.join("\n\n")].join("\n");
}
