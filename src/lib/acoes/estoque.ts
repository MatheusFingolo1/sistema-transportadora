"use server";

import { revalidatePath } from "next/cache";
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
 * Administrador (calculadora de pedido): estoque dos tanques às 00:00 da data,
 * com a previsão por produto (venda média e chegada). Ao confirmar, o estoque
 * aparece para o escritório do posto.
 */
export async function salvarCalculadora(postoId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const data = campo(form, "data");
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data do estoque." };
  if (data > somarDias(hojeBrasilia(), 7)) return { erro: "A data do estoque pode ser no máximo 7 dias à frente." };

  const supabase = await criarClienteServidor();
  const { data: posto } = await supabase.from("postos").select("nome").eq("id", postoId).maybeSingle();
  const { data: tanques } = await supabase.from("posto_tanques").select("id, numero, produto_id, capacidade_l").eq("posto_id", postoId).eq("ativo", true).order("numero");
  if (!tanques?.length) return { erro: "Este posto ainda não tem tanques cadastrados. Cadastre-os na ficha do posto." };

  const volumes: { tanque: (typeof tanques)[number]; volume: number }[] = [];
  for (const t of tanques) {
    const v = campoInteiro(form, `tanque_${t.id}`);
    if (v === null || Number.isNaN(v)) return { erro: `Informe o volume do tanque ${t.numero} em litros (número inteiro; pode ser 0).` };
    if (v < 0) return { erro: `Tanque ${t.numero}: o volume não pode ser negativo.` };
    if (v > t.capacidade_l) return { erro: `Tanque ${t.numero}: ${v.toLocaleString("pt-BR")} L passa da capacidade de ${t.capacidade_l.toLocaleString("pt-BR")} L.` };
    volumes.push({ tanque: t, volume: v });
  }
  const produtos = [...new Set(tanques.map((t) => t.produto_id))];
  const previsoes: { produto: string; venda: number | null; chegada: number | null }[] = [];
  for (const p of produtos) {
    const venda = campoInteiro(form, `venda_${p}`);
    const chegada = campoInteiro(form, `chegada_${p}`);
    if ((venda !== null && (Number.isNaN(venda) || venda < 0)) || (chegada !== null && (Number.isNaN(chegada) || chegada < 0)))
      return { erro: "Venda média e chegada devem ser números inteiros em litros." };
    previsoes.push({ produto: p, venda, chegada });
  }

  const { data: existente } = await supabase.from("estoque_medicoes").select("id").eq("posto_id", postoId).eq("data", data).maybeSingle();
  const motivo = campo(form, "motivo_alteracao");
  if (existente && !motivo) return { erro: "Já existe estoque lançado para este dia. Informe o motivo da alteração (o valor anterior fica guardado)." };

  let medicaoId = existente?.id as string | undefined;
  if (!medicaoId) {
    const { data: nova, error } = await supabase
      .from("estoque_medicoes")
      .insert({ posto_id: postoId, data, observacoes: campo(form, "observacoes"), motivo_alteracao: "Estoque de 00:00 lançado pelo administrador" })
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
          motivo_alteracao: existente ? motivo : "Estoque de 00:00 lançado pelo administrador",
        });
    if (error) return { erro: error.message };
  }

  const { data: prevAtuais } = await supabase.from("estoque_medicao_produtos").select("id, produto_id, venda_prevista_l, chegada_prevista_l").eq("medicao_id", medicaoId!);
  for (const pv of previsoes) {
    const atual = prevAtuais?.find((a) => a.produto_id === pv.produto);
    if (atual && atual.venda_prevista_l === pv.venda && atual.chegada_prevista_l === pv.chegada) continue;
    const { error } = atual
      ? await supabase.from("estoque_medicao_produtos").update({ venda_prevista_l: pv.venda, chegada_prevista_l: pv.chegada, motivo_alteracao: motivo ?? "Previsão ajustada" }).eq("id", atual.id)
      : await supabase.from("estoque_medicao_produtos").insert({ medicao_id: medicaoId, produto_id: pv.produto, venda_prevista_l: pv.venda, chegada_prevista_l: pv.chegada, motivo_alteracao: "Previsão da calculadora de pedido" });
    if (error) return { erro: error.message };
  }

  revalidatePath(`/estoque/${postoId}`);
  revalidatePath(`/calculadora/${postoId}`);
  revalidatePath("/estoque");
  revalidatePath("/calculadora");
  const [a, m, d] = data.split("-");
  return { ok: `Confirmado: estoque das 00:00 de ${d}/${m}/${a} enviado para o posto ${posto?.nome ?? ""}.` };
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

/** Administrador: venda diária fixa do posto por produto (preenche a calculadora). */
export async function salvarVendaFixa(postoId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  const produtos = form.getAll("produto").map(String);
  const { data: atuais } = await supabase.from("posto_venda_fixa").select("id, produto_id, volume_l").eq("posto_id", postoId);
  let mudou = 0;
  for (const p of produtos) {
    const v = campoInteiro(form, `fixa_${p}`);
    if (v !== null && (Number.isNaN(v) || v < 0)) return { erro: "Informe a venda diária em litros (números inteiros)." };
    const atual = atuais?.find((a) => a.produto_id === p);
    if (v === null) {
      if (atual) {
        await supabase.from("posto_venda_fixa").delete().eq("id", atual.id);
        mudou++;
      }
      continue;
    }
    if (atual?.volume_l === v) continue;
    const { error } = atual
      ? await supabase.from("posto_venda_fixa").update({ volume_l: v, motivo_alteracao: "Venda diária fixa alterada" }).eq("id", atual.id)
      : await supabase.from("posto_venda_fixa").insert({ posto_id: postoId, produto_id: p, volume_l: v, motivo_alteracao: "Venda diária fixa" });
    if (error) return { erro: error.message };
    mudou++;
  }
  revalidatePath(`/calculadora/${postoId}`);
  return mudou ? { ok: "Venda diária fixa salva. Ela já vem preenchida na calculadora." } : { erro: "Nenhuma alteração." };
}

/** Administrador: lança uma descarga sem viagem (dias retroativos), que entra nas contas do estoque. */
export async function salvarDescargaManual(postoId: string, data: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const produto = campo(form, "produto_id");
  const volume = campoInteiro(form, "volume_l");
  const hora = campo(form, "hora") ?? "12:00";
  const caminhao = campo(form, "caminhao_id");
  if (!produto) return { erro: "Escolha o produto." };
  if (!volume || Number.isNaN(volume) || volume <= 0) return { erro: "Informe o volume descarregado em litros." };
  if (!/^\d{2}:\d{2}$/.test(hora)) return { erro: "Informe o horário da descarga (ex.: 14:30)." };
  const quando = `${data}T${hora}:00-03:00`;
  if (new Date(quando).getTime() > Date.now() + 15 * 60e3) return { erro: "A descarga não pode estar no futuro." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("descargas_manuais").insert({
    posto_id: postoId,
    produto_id: produto,
    volume_l: volume,
    data_hora_descarga: quando,
    nota_fiscal: campo(form, "nota_fiscal"),
    observacoes: campo(form, "observacoes"),
    ...(caminhao ? { caminhao_id: caminhao } : {}),
    motivo_alteracao: "Descarga lançada pelo administrador",
  });
  if (error) return { erro: error.message };
  revalidatePath(`/estoque/${postoId}/${data}`);
  revalidatePath(`/estoque/${postoId}`);
  revalidatePath("/fretes");
  return { ok: "Descarga lançada. Ela já entra no cálculo do estoque e na planilha." };
}

/** Administrador: cancela uma descarga lançada manualmente (fica no histórico). */
export async function cancelarDescargaManual(postoId: string, data: string, id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const motivo = campo(form, "motivo_alteracao");
  if (!motivo) return { erro: "Informe o motivo do cancelamento." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("descargas_manuais").update({ ativo: false, motivo_alteracao: motivo }).eq("id", id);
  if (error) return { erro: error.message };
  revalidatePath(`/estoque/${postoId}/${data}`);
  revalidatePath(`/estoque/${postoId}`);
  return { ok: "Descarga cancelada." };
}
