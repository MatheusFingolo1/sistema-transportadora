"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { campo, campoDecimal, data as fData, type EstadoForm } from "@/lib/formato";

/** Define o valor do frete por litro a partir de uma data (corrige se já houver um na mesma data). */
export async function salvarTarifa(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const valor = campoDecimal(form, "valor_litro");
  if (valor === null || Number.isNaN(valor) || valor < 0.0001) return { erro: "Informe o valor por litro (ex.: 0,05)." };
  if (valor >= 10) return { erro: "O valor por litro parece alto demais. Use vírgula para os centavos (ex.: 0,05)." };
  const desde = campo(form, "vigente_desde");
  if (!desde || !/^\d{4}-\d{2}-\d{2}$/.test(desde)) return { erro: "Informe a partir de que dia o valor vale." };
  const caminhao = campo(form, "caminhao_id");
  const supabase = await criarClienteServidor();
  const dados = { valor_litro: valor, motivo_alteracao: campo(form, "motivo_alteracao") };
  // Sem upsert: assim o histórico registra só o que aconteceu (criado ou alterado)
  const busca = supabase.from("frete_tarifas").select("id").eq("vigente_desde", desde);
  const { data: existente, error: erroBusca } = await (caminhao ? busca.eq("caminhao_id", caminhao) : busca.is("caminhao_id", null)).maybeSingle();
  if (erroBusca) return { erro: erroBusca.message };
  const { error } = existente
    ? await supabase.from("frete_tarifas").update(dados).eq("id", existente.id)
    : await supabase.from("frete_tarifas").insert({ ...dados, caminhao_id: caminhao, vigente_desde: desde });
  if (error) return { erro: error.message };
  revalidatePath("/fretes");
  return { ok: `Valor salvo. Vale para as descargas a partir de ${fData(desde)}.` };
}

/** Informa qual caminhão fez uma descarga lançada pelo administrador. */
export async function definirCaminhaoManual(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const caminhao = campo(form, "caminhao_id");
  if (!caminhao) return { erro: "Escolha o caminhão." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("descargas_manuais").update({ caminhao_id: caminhao, motivo_alteracao: "Caminhão informado nos fretes a receber" }).eq("id", id);
  if (error) return { erro: error.message };
  revalidatePath("/fretes");
  return { ok: "Caminhão salvo." };
}
