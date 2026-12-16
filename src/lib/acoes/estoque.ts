"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirAdmin, obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { campo, campoInteiro, hojeBrasilia, type EstadoForm } from "@/lib/formato";
import { somarDias } from "@/lib/estoque";

/** Administrador: inclui ou altera um tanque do posto. */
export async function salvarTanque(postoId: string, tanqueId: string | null, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const numero = campoInteiro(form, "numero");
  const capacidade = campoInteiro(form, "capacidade_l");
  const produto = campo(form, "produto_id");
  if (!numero || Number.isNaN(numero)) return { erro: "Informe o número do tanque." };
  if (!produto) return { erro: "Escolha o produto do tanque." };
  if (!capacidade || Number.isNaN(capacidade)) return { erro: "Informe a capacidade máxima em litros." };
  const motivo = tanqueId ? campo(form, "motivo_alteracao") : "Novo tanque";
  if (tanqueId && !motivo) return { erro: "Informe o motivo da alteração do tanque." };
  const dados = {
    posto_id: postoId,
    numero,
    produto_id: produto,
    capacidade_l: capacidade,
    ...(tanqueId ? { ativo: form.get("ativo") === "on" } : {}),
    motivo_alteracao: motivo,
  };
  const supabase = await criarClienteServidor();
  const { error } = tanqueId ? await supabase.from("posto_tanques").update(dados).eq("id", tanqueId) : await supabase.from("posto_tanques").insert(dados);
  if (error) return { erro: error.message.includes("duplicate") ? `Já existe o tanque ${numero} neste posto.` : error.message };
  revalidatePath(`/informacoes/postos/${postoId}`);
  revalidatePath(`/estoque/${postoId}`);
  return { ok: tanqueId ? "Tanque alterado." : "Tanque incluído." };
}

/**
 * Escritório: medição dos tanques às 00:00 da data. Depois de salvar, segue
 * para o fechamento do dia anterior (descargas, venda e conciliação).
 */
export async function salvarMedicao(postoId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") return { erro: "Sem permissão." };
  const data = campo(form, "data");
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data da medição." };
  if (data > hojeBrasilia()) return { erro: "Não é possível registrar a medição de um dia que ainda não começou." };

  const supabase = await criarClienteServidor();
  const { data: tanques } = await supabase.from("posto_tanques").select("id, numero, produto_id, capacidade_l").eq("posto_id", postoId).eq("ativo", true).order("numero");
  if (!tanques?.length) return { erro: "Este posto ainda não tem tanques cadastrados. Peça ao administrador para cadastrá-los." };

  const volumes: { tanque: (typeof tanques)[number]; volume: number }[] = [];
  for (const t of tanques) {
    const v = campoInteiro(form, `tanque_${t.id}`);
    if (v === null || Number.isNaN(v)) return { erro: `Informe o volume do tanque ${t.numero} em litros (número inteiro; pode ser 0).` };
    if (v > t.capacidade_l) return { erro: `Tanque ${t.numero}: ${v.toLocaleString("pt-BR")} L passa da capacidade de ${t.capacidade_l.toLocaleString("pt-BR")} L.` };
    volumes.push({ tanque: t, volume: v });
  }

  const { data: existente } = await supabase.from("estoque_medicoes").select("id").eq("posto_id", postoId).eq("data", data).maybeSingle();
  const motivo = campo(form, "motivo_alteracao");
  if (existente && !motivo) return { erro: "Já existe medição para este dia. Informe o motivo da correção (o valor anterior fica guardado)." };

  let medicaoId = existente?.id as string | undefined;
  if (!medicaoId) {
    const { data: nova, error } = await supabase
      .from("estoque_medicoes")
      .insert({ posto_id: postoId, data, observacoes: campo(form, "observacoes"), motivo_alteracao: "Medição de 00:00" })
      .select("id")
      .single();
    if (error) return { erro: error.message };
    medicaoId = nova.id;
  } else {
    await supabase.from("estoque_medicoes").update({ observacoes: campo(form, "observacoes"), motivo_alteracao: motivo }).eq("id", medicaoId);
  }

  const { data: atuais } = await supabase.from("estoque_medicao_tanques").select("id, tanque_id, volume_l").eq("medicao_id", medicaoId!);
  for (const { tanque, volume } of volumes) {
    const atual = atuais?.find((a) => a.tanque_id === tanque.id);
    const { error } = atual
      ? atual.volume_l === volume
        ? { error: null }
        : await supabase.from("estoque_medicao_tanques").update({ volume_l: volume, motivo_alteracao: motivo }).eq("id", atual.id)
      : await supabase.from("estoque_medicao_tanques").insert({
          medicao_id: medicaoId,
          tanque_id: tanque.id,
          produto_id: tanque.produto_id,
          capacidade_l: tanque.capacidade_l,
          volume_l: volume,
          motivo_alteracao: existente ? motivo : "Medição de 00:00",
        });
    if (error) return { erro: error.message };
  }
  revalidatePath(`/estoque/${postoId}`);
  revalidatePath("/estoque");
  // Próximo passo: fechamento do dia anterior (descargas, venda informada e conciliação)
  redirect(`/estoque/${postoId}/${somarDias(data, -1)}?medicao=${data}`);
}

/** Escritório: venda do dia informada pelo sistema do posto, por produto. */
export async function salvarVendas(postoId: string, data: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") return { erro: "Sem permissão." };
  const supabase = await criarClienteServidor();
  const produtos = form.getAll("produto").map(String);
  const { data: atuais } = await supabase.from("estoque_vendas").select("id, produto_id, volume_l").eq("posto_id", postoId).eq("data", data);
  const motivo = campo(form, "motivo_alteracao");
  const mudancas: { produto: string; volume: number; id?: string }[] = [];
  for (const p of produtos) {
    const v = campoInteiro(form, `venda_${p}`);
    if (v === null) continue;
    if (Number.isNaN(v)) return { erro: "Informe as vendas em litros (números inteiros)." };
    const atual = atuais?.find((a) => a.produto_id === p);
    if (atual && atual.volume_l === v) continue;
    mudancas.push({ produto: p, volume: v, id: atual?.id });
  }
  if (!mudancas.length) return { erro: "Nenhuma venda nova ou alterada." };
  if (mudancas.some((m) => m.id) && !motivo) return { erro: "Para corrigir uma venda já registrada, informe o motivo (o valor anterior fica guardado)." };
  for (const m of mudancas) {
    const { error } = m.id
      ? await supabase.from("estoque_vendas").update({ volume_l: m.volume, motivo_alteracao: motivo }).eq("id", m.id)
      : await supabase.from("estoque_vendas").insert({ posto_id: postoId, data, produto_id: m.produto, volume_l: m.volume, motivo_alteracao: "Venda informada pelo escritório" });
    if (error) return { erro: error.message };
  }
  revalidatePath(`/estoque/${postoId}/${data}`);
  revalidatePath(`/estoque/${postoId}`);
  return { ok: "Vendas registradas." };
}
