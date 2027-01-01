import "server-only";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { hojeBrasilia } from "@/lib/formato";
import { somarDias } from "@/lib/estoque";
import { variantesCelular } from "@/lib/bot/telefone";

export type ItemPendente = {
  item_id: string;
  viagem_id: string;
  viagem_ordem: number | null;
  data_retirada: string;
  placa: string | null;
  base_id: string | null;
  base: string;
  horario_base: string | null;
  posto_nota_id: string;
  posto_nota: string;
  posto_destino_id: string;
  posto_destino: string;
  endereco_destino: string | null;
  produto_id: string;
  produto: string;
  volume_l: number | null;
  numero_pedido: string | null;
};

export type ContextoMotorista = {
  motorista: { id: string; nome: string } | null;
  pendentes: ItemPendente[];
  programacoes: { viagem_id: string; data: string; ordem: number | null; mensagem: string | null }[];
  hoje: string;
};

/** Acha o motorista pelo celular (tolerante ao 9 extra) e o que ele ainda tem para descarregar. */
export async function carregarContexto(opcoes: { telefone?: string; motoristaId?: string }): Promise<ContextoMotorista> {
  const db = criarClienteAdmin();
  const hoje = hojeBrasilia();
  let motorista: { id: string; nome: string } | null = null;
  if (opcoes.motoristaId) {
    const { data } = await db.from("motoristas").select("id, nome").eq("id", opcoes.motoristaId).eq("ativo", true).maybeSingle();
    motorista = data;
  } else if (opcoes.telefone) {
    const { data } = await db.from("motoristas").select("id, nome").in("telefone", variantesCelular(opcoes.telefone)).eq("ativo", true).limit(1);
    motorista = data?.[0] ?? null;
  }
  if (!motorista) return { motorista: null, pendentes: [], programacoes: [], hoje };

  // Viagens aprovadas de ontem a amanhã
  const { data: viagens } = await db
    .from("viagens")
    .select("id, data_retirada, ordem, mensagem, caminhoes(placa)")
    .eq("motorista_id", motorista.id)
    .eq("status", "aprovada")
    .gte("data_retirada", somarDias(hoje, -1))
    .lte("data_retirada", somarDias(hoje, 1))
    .order("data_retirada")
    .order("ordem");
  const ids = (viagens ?? []).map((v) => v.id);
  if (!ids.length) return { motorista, pendentes: [], programacoes: [], hoje };

  const [{ data: bases }, { data: entregas }, { data: itens }, { data: feitas }, { data: postos }, { data: produtos }, { data: basesCad }] = await Promise.all([
    db.from("viagem_bases").select("id, viagem_id, base_id, ordem, horario_previsto").in("viagem_id", ids),
    db.from("viagem_entregas").select("id, viagem_id, viagem_base_id, posto_nota_id, descarrega_no_posto_nota, posto_destino_id, ordem").in("viagem_id", ids),
    db.from("viagem_itens").select("id, viagem_id, entrega_id, produto_id, volume_l, numero_pedido, ordem").in("viagem_id", ids),
    db.from("descargas").select("item_id").in("viagem_id", ids),
    db.from("postos").select("id, nome, endereco"),
    db.from("produtos").select("id, nome"),
    db.from("bases").select("id, nome"),
  ]);
  const nome = (lista: { id: string; nome: string }[] | null, id: string | null) => lista?.find((x) => x.id === id)?.nome ?? "não informado";
  const jaFeitos = new Set((feitas ?? []).map((f) => f.item_id));

  const pendentes: ItemPendente[] = [];
  for (const v of viagens ?? []) {
    const ents = (entregas ?? []).filter((e) => e.viagem_id === v.id);
    const its = (itens ?? [])
      .filter((i) => i.viagem_id === v.id && !jaFeitos.has(i.id))
      .sort((a, b) => {
        const ea = ents.find((e) => e.id === a.entrega_id)?.ordem ?? 0;
        const eb = ents.find((e) => e.id === b.entrega_id)?.ordem ?? 0;
        return ea - eb || a.ordem - b.ordem;
      });
    for (const i of its) {
      const e = ents.find((x) => x.id === i.entrega_id);
      if (!e?.posto_nota_id || !i.produto_id) continue;
      const vb = (bases ?? []).find((b) => b.id === e.viagem_base_id);
      const destino = e.descarrega_no_posto_nota || !e.posto_destino_id ? e.posto_nota_id : e.posto_destino_id;
      const caminhao = v.caminhoes as unknown as { placa: string } | null;
      pendentes.push({
        item_id: i.id,
        viagem_id: v.id,
        viagem_ordem: v.ordem,
        data_retirada: v.data_retirada,
        placa: caminhao?.placa ?? null,
        base_id: vb?.base_id ?? null,
        base: nome(basesCad, vb?.base_id ?? null),
        horario_base: vb?.horario_previsto ? String(vb.horario_previsto).slice(0, 5) : null,
        posto_nota_id: e.posto_nota_id,
        posto_nota: nome(postos, e.posto_nota_id),
        posto_destino_id: destino,
        posto_destino: nome(postos, destino),
        endereco_destino: postos?.find((x) => x.id === destino)?.endereco ?? null,
        produto_id: i.produto_id,
        produto: nome(produtos, i.produto_id),
        volume_l: i.volume_l,
        numero_pedido: i.numero_pedido,
      });
    }
  }
  const programacoes = (viagens ?? []).map((v) => ({ viagem_id: v.id, data: v.data_retirada, ordem: v.ordem, mensagem: v.mensagem }));
  return { motorista, pendentes, programacoes, hoje };
}

/** Postos ativos (para a IA entender quando o motorista descarrega em outro posto). */
export async function listarPostos() {
  const { data } = await criarClienteAdmin().from("postos").select("id, nome").eq("ativo", true).order("ordem");
  return data ?? [];
}
