"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { campo, campoDecimal, data as fData, type EstadoForm } from "@/lib/formato";

function lerValor(form: FormData): { valor: number } | { erro: string } {
  const valor = campoDecimal(form, "valor_litro");
  if (valor === null || Number.isNaN(valor) || valor < 0.0001) return { erro: "Informe o valor por litro (ex.: 0,05)." };
  if (valor >= 10) return { erro: "O valor por litro parece alto demais. Use vírgula para os centavos (ex.: 0,05)." };
  return { valor };
}

/** Define o valor geral do litro a partir de uma data (corrige se já houver um na mesma data). */
export async function salvarTarifa(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const lido = lerValor(form);
  if ("erro" in lido) return lido;
  const desde = campo(form, "vigente_desde");
  if (!desde || !/^\d{4}-\d{2}-\d{2}$/.test(desde)) return { erro: "Informe a partir de que dia o valor vale." };
  const supabase = await criarClienteServidor();
  const dados = { valor_litro: lido.valor, motivo_alteracao: campo(form, "motivo_alteracao") };
  // Sem upsert: assim o histórico registra só o que aconteceu (criado ou alterado)
  const { data: existente, error: erroBusca } = await supabase.from("frete_tarifas").select("id").eq("vigente_desde", desde).maybeSingle();
  if (erroBusca) return { erro: erroBusca.message };
  const { error } = existente
    ? await supabase.from("frete_tarifas").update(dados).eq("id", existente.id)
    : await supabase.from("frete_tarifas").insert({ ...dados, vigente_desde: desde });
  if (error) return { erro: error.message };
  revalidatePath("/fretes");
  return { ok: `Valor geral salvo. Vale para as descargas a partir de ${fData(desde)}.` };
}

/** Valor especial por litro de uma viagem. */
export async function salvarEspecial(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const viagem = campo(form, "viagem_id");
  if (!viagem) return { erro: "Escolha a viagem especial." };
  const lido = lerValor(form);
  if ("erro" in lido) return lido;
  const supabase = await criarClienteServidor();
  const dados = { valor_litro: lido.valor, motivo_alteracao: campo(form, "motivo_alteracao") };
  const { data: existente, error: erroBusca } = await supabase.from("frete_especiais").select("id").eq("viagem_id", viagem).maybeSingle();
  if (erroBusca) return { erro: erroBusca.message };
  const { error } = existente
    ? await supabase.from("frete_especiais").update(dados).eq("id", existente.id)
    : await supabase.from("frete_especiais").insert({ ...dados, viagem_id: viagem });
  if (error) return { erro: error.message };
  revalidatePath("/fretes");
  return { ok: "Valor especial salvo para esta viagem." };
}

/** Remove o valor especial: a viagem volta ao valor geral. */
export async function removerEspecial(id: string) {
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("frete_especiais").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/fretes");
}
