import "server-only";
import { criarClienteServidor } from "./supabase/server";
import { criarClienteAdmin } from "./supabase/admin";
import { nomesPorIds } from "./viagens";
import { L } from "./programacao";

export type DescargaCompleta = NonNullable<Awaited<ReturnType<typeof lerDescarga>>>;

/**
 * Lê uma descarga que o usuário pode ver (a permissão é conferida pelo banco
 * na primeira consulta). Os dados da programação daquele item são lidos em
 * seguida, somente para esta descarga.
 */
export async function lerDescarga(id: string) {
  const supabase = await criarClienteServidor();
  const { data: d } = await supabase.from("descargas").select("*").eq("id", id).maybeSingle();
  if (!d) return null;
  const admin = criarClienteAdmin();
  const [{ data: destinos }, { data: item }, { data: viagem }, { data: alocs }] = await Promise.all([
    admin.from("descarga_destinos").select("posto_id, volume_l").eq("descarga_id", id),
    admin.from("viagem_itens").select("id, entrega_id, produto_id, volume_l, numero_pedido").eq("id", d.item_id).maybeSingle(),
    admin.from("viagens").select("id, data_retirada, ordem, motorista_id, caminhao_id").eq("id", d.viagem_id).maybeSingle(),
    admin.from("viagem_alocacoes").select("compartimento_numero, volume_l").eq("item_id", d.item_id).order("compartimento_numero"),
  ]);
  const { data: entrega } = item
    ? await admin.from("viagem_entregas").select("*").eq("id", item.entrega_id).maybeSingle()
    : { data: null };
  const { data: base } = entrega
    ? await admin.from("viagem_bases").select("base_id, horario_previsto").eq("id", entrega.viagem_base_id).maybeSingle()
    : { data: null };

  const destinoProgramado: string | null = entrega ? (entrega.descarrega_no_posto_nota ? entrega.posto_nota_id : entrega.posto_destino_id) : null;
  const nomes = await nomesPorIds({
    postos: [d.posto_nota_id, destinoProgramado, entrega?.posto_nota_id, entrega?.devolucao_posto_id, ...(destinos ?? []).map((x) => x.posto_id)],
    bases: [d.base_efetiva_id, base?.base_id],
    produtos: [d.produto_id, item?.produto_id],
    motoristas: [viagem?.motorista_id],
    caminhoes: [viagem?.caminhao_id],
  });

  const totalDescarregado = (destinos ?? []).reduce((s, x) => s + x.volume_l, 0);
  const n = (m: Record<string, string>, v: string | null | undefined) => (v && m[v]) || "não informado";

  // Diferenças entre o relatório e a programação (sem alterar nenhum dos dois)
  const diferencas: string[] = [];
  if (base?.base_id && d.base_efetiva_id && base.base_id !== d.base_efetiva_id)
    diferencas.push(`Base efetiva (${n(nomes.bases, d.base_efetiva_id)}) diferente da programada (${n(nomes.bases, base.base_id)}).`);
  if (entrega?.posto_nota_id && entrega.posto_nota_id !== d.posto_nota_id)
    diferencas.push(`Posto da nota informado (${n(nomes.postos, d.posto_nota_id)}) diferente do programado (${n(nomes.postos, entrega.posto_nota_id)}).`);
  if (item?.produto_id && item.produto_id !== d.produto_id)
    diferencas.push(`Produto descarregado (${n(nomes.produtos, d.produto_id)}) diferente do programado (${n(nomes.produtos, item.produto_id)}).`);
  if (item?.volume_l && totalDescarregado !== item.volume_l)
    diferencas.push(`Volume descarregado (${L(totalDescarregado)}) diferente do programado (${L(item.volume_l)}).`);
  const outros = (destinos ?? []).filter((x) => x.posto_id !== destinoProgramado);
  if (outros.length) diferencas.push(`Descarga em posto diferente do programado: ${outros.map((x) => `${n(nomes.postos, x.posto_id)} (${L(x.volume_l)})`).join(", ")}.`);
  if ((destinos ?? []).some((x) => x.posto_id !== d.posto_nota_id)) diferencas.push("Produto recebido em posto diferente do indicado na nota.");
  if (d.parcial) diferencas.push("Descarga parcial.");

  return {
    descarga: d,
    destinos: destinos ?? [],
    item,
    entrega,
    base,
    viagem,
    alocacoes: alocs ?? [],
    destinoProgramado,
    nomes,
    totalDescarregado,
    diferencas,
  };
}
