"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { campo, campoInteiro, type EstadoForm } from "@/lib/formato";

/** Regras da empresa usadas na programação das viagens. */
export async function salvarConfiguracoes(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const multiplo = campoInteiro(form, "multiplo");
  if (!multiplo || Number.isNaN(multiplo) || multiplo < 1) return { erro: "Informe o múltiplo em litros (ex.: 1000)." };
  const motivo = campo(form, "motivo_alteracao");
  if (!motivo) return { erro: "Informe o motivo da alteração." };
  const dividido = form.get("permitir_dividido") === "on";
  const supabase = await criarClienteServidor();
  const r1 = await supabase.from("configuracoes").update({ valor: multiplo, motivo_alteracao: motivo }).eq("chave", "multiplo_compartimento_l");
  const r2 = await supabase.from("configuracoes").update({ valor: dividido, motivo_alteracao: motivo }).eq("chave", "permitir_compartimento_dividido");
  if (r1.error || r2.error) return { erro: (r1.error ?? r2.error)!.message };
  revalidatePath("/admin/configuracoes");
  return { ok: "Configurações salvas." };
}
