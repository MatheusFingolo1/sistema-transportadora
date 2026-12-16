"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { campo, campoDecimal, campoInteiro, type EstadoForm } from "@/lib/formato";
import { TIPOS_REGISTRO } from "@/lib/rotulos";
import { carregarConfig } from "@/lib/viagens";

/** Cria ou altera um caminhão e seus compartimentos. */
export async function salvarCaminhao(id: string | null, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const placa = campo(form, "placa")?.toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
  if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) return { erro: "Placa inválida. Use o formato ABC1234 ou ABC1D23." };
  const capacidade = campoInteiro(form, "capacidade_total_l");
  if (!capacidade || Number.isNaN(capacidade)) return { erro: "Informe a capacidade total em litros (número inteiro)." };
  const ano = campoInteiro(form, "ano");
  if (Number.isNaN(ano)) return { erro: "Ano inválido." };

  const compartimentos: number[] = [];
  for (const v of form.getAll("compartimento")) {
    const t = String(v).replace(/\./g, "").trim();
    if (!t) continue;
    if (!/^\d+$/.test(t) || Number(t) <= 0) return { erro: `Capacidade de compartimento inválida: "${v}".` };
    compartimentos.push(Number(t));
  }
  const motivo = id ? campo(form, "motivo_alteracao") : "Novo cadastro";
  const { multiplo } = await carregarConfig();
  const fora = compartimentos.filter((c) => multiplo > 0 && c % multiplo !== 0);
  if (fora.length)
    return { erro: `Cada compartimento deve ter capacidade em múltiplos de ${multiplo.toLocaleString("pt-BR")} L (configuração da empresa). Confira: ${fora.map((c) => c.toLocaleString("pt-BR")).join(", ")} L.` };

  const dados = {
    placa,
    capacidade_total_l: capacidade,
    marca: campo(form, "marca"),
    modelo: campo(form, "modelo"),
    ano,
    observacoes: campo(form, "observacoes"),
    ...(id ? { ativo: form.get("ativo") === "on" } : {}),
    motivo_alteracao: motivo,
  };

  const supabase = await criarClienteServidor();
  let caminhaoId = id;
  if (id) {
    const { error } = await supabase.from("caminhoes").update(dados).eq("id", id);
    if (error) return { erro: error.message.includes("placa") ? "Já existe um caminhão com essa placa." : error.message };
  } else {
    const { data, error } = await supabase.from("caminhoes").insert(dados).select("id").single();
    if (error) return { erro: error.message.includes("placa") ? "Já existe um caminhão com essa placa." : error.message };
    caminhaoId = data.id;
  }

  // Compartimentos: numerados pela ordem; só grava o que mudou (o histórico registra cada mudança)
  const { data: atuais } = await supabase.from("compartimentos").select("id, numero, capacidade_l").eq("caminhao_id", caminhaoId!);
  for (const [i, cap] of compartimentos.entries()) {
    const numero = i + 1;
    const existente = atuais?.find((a) => a.numero === numero);
    if (!existente) {
      const { error } = await supabase.from("compartimentos").insert({ caminhao_id: caminhaoId, numero, capacidade_l: cap, motivo_alteracao: motivo });
      if (error) return { erro: error.message };
    } else if (existente.capacidade_l !== cap) {
      const { error } = await supabase.from("compartimentos").update({ capacidade_l: cap, motivo_alteracao: motivo }).eq("id", existente.id);
      if (error) return { erro: error.message };
    }
  }
  const sobrando = (atuais ?? []).filter((a) => a.numero > compartimentos.length).map((a) => a.id);
  if (sobrando.length) await supabase.from("compartimentos").delete().in("id", sobrando);

  revalidatePath("/informacoes/caminhoes");
  if (!id) redirect(`/informacoes/caminhoes/${caminhaoId}`);
  revalidatePath(`/informacoes/caminhoes/${id}`);
  const soma = compartimentos.reduce((a, b) => a + b, 0);
  return soma === capacidade
    ? { ok: "Alterações salvas." }
    : { ok: `Alterações salvas. Atenção: a soma dos compartimentos (${soma.toLocaleString("pt-BR")} L) é diferente da capacidade total — ficou marcado para revisão.` };
}

/** Registro do histórico administrativo (manutenção, pneus, rota, abastecimento...). */
export async function salvarRegistro(
  caminhaoId: string,
  registroId: string | null,
  _: EstadoForm,
  form: FormData,
): Promise<EstadoForm> {
  await exigirAdmin();
  const tipo = campo(form, "tipo");
  if (!tipo || !TIPOS_REGISTRO.some((t) => t.valor === tipo)) return { erro: "Escolha o tipo de registro." };
  const data = campo(form, "data");
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data." };
  const quilometragem = campoInteiro(form, "quilometragem");
  const volume = campoDecimal(form, "volume_l");
  const valor = campoDecimal(form, "valor");
  if ([quilometragem, volume, valor].some((n) => Number.isNaN(n))) return { erro: "Confira os campos numéricos (quilometragem, volume e valor)." };
  if (registroId && !campo(form, "motivo_alteracao")) return { erro: "Informe o motivo da correção. Os valores anteriores ficam guardados no histórico." };

  const dados = {
    caminhao_id: caminhaoId,
    tipo,
    data,
    quilometragem,
    volume_l: volume,
    valor,
    descricao: campo(form, "descricao"),
    origem: campo(form, "origem"),
    destino: campo(form, "destino"),
    observacoes: campo(form, "observacoes"),
    motivo_alteracao: registroId ? campo(form, "motivo_alteracao") : "Novo registro",
  };
  const supabase = await criarClienteServidor();
  const { error } = registroId
    ? await supabase.from("caminhao_registros").update(dados).eq("id", registroId).eq("caminhao_id", caminhaoId)
    : await supabase.from("caminhao_registros").insert(dados);
  if (error) return { erro: error.message };
  revalidatePath(`/informacoes/caminhoes/${caminhaoId}`);
  return { ok: registroId ? "Correção salva. O valor anterior ficou no histórico." : "Registro incluído." };
}
