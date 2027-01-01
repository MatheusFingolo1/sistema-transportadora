"use server";

import { revalidatePath } from "next/cache";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { campo, campoInteiro, type EstadoForm } from "@/lib/formato";

export type DadosDescarga = {
  item_id: string;
  base_efetiva_id: string;
  posto_nota_id: string;
  produto_id: string;
  parcial: boolean;
  compartimentos: string;
  data_hora_local: string; // "AAAA-MM-DDTHH:MM" no horário de Brasília
  ocorrencias: string;
  destinos: { posto_id: string; volume_l: number | null }[];
};

/** Relatório do motorista: grava a descarga e cria as solicitações de conciliação. */
export async function registrarDescarga(d: DadosDescarga): Promise<{ erro?: string; id?: string }> {
  const usuario = await obterUsuario();
  if (usuario.papel !== "motorista") return { erro: "Somente o motorista da viagem registra a descarga." };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.data_hora_local)) return { erro: "Informe a data e o horário da descarga." };
  if (!d.posto_nota_id) return { erro: "Informe o posto indicado na nota." };
  if (!d.produto_id) return { erro: "Informe o produto descarregado." };
  const destinos = d.destinos.filter((x) => x.posto_id || x.volume_l);
  if (!destinos.length) return { erro: "Informe em qual posto descarregou e quantos litros." };
  if (destinos.some((x) => !x.posto_id || !x.volume_l || x.volume_l <= 0))
    return { erro: "Para cada posto que recebeu produto, informe o posto e o volume em litros." };
  if (new Set(destinos.map((x) => x.posto_id)).size !== destinos.length) return { erro: "O mesmo posto aparece duas vezes. Some os volumes numa linha só." };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("registrar_descarga", {
    p_dados: {
      item_id: d.item_id,
      base_efetiva_id: d.base_efetiva_id || null,
      posto_nota_id: d.posto_nota_id,
      produto_id: d.produto_id,
      parcial: d.parcial,
      compartimentos: d.compartimentos,
      data_hora_descarga: `${d.data_hora_local}:00-03:00`,
      ocorrencias: d.ocorrencias,
      destinos,
    },
  });
  if (error) return { erro: error.message };
  revalidatePath("/viagens");
  return { id: data as string };
}

/** Registra a foto da nota fiscal (o arquivo já foi enviado pelo navegador). */
export async function registrarFotoDescarga(dados: {
  descarga_id: string;
  nome_arquivo: string;
  caminho_storage: string;
  tipo_mime: string | null;
  tamanho_bytes: number;
  descricao: string | null;
}): Promise<{ erro?: string }> {
  await obterUsuario();
  if (!dados.caminho_storage.startsWith(`descarga/${dados.descarga_id}/`)) return { erro: "Caminho inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("anexos").insert({
    entidade: "descarga",
    entidade_id: dados.descarga_id,
    categoria: "Nota fiscal",
    descricao: dados.descricao,
    nome_arquivo: dados.nome_arquivo,
    caminho_storage: dados.caminho_storage,
    tipo_mime: dados.tipo_mime,
    tamanho_bytes: dados.tamanho_bytes,
    motivo_alteracao: "Foto da nota fiscal da descarga",
  });
  if (error) return { erro: `Não foi possível registrar a foto: ${error.message}` };
  revalidatePath(`/descargas/${dados.descarga_id}`);
  return {};
}

// ---------------------------------------------------------------------
// Conciliação pelo escritório
// ---------------------------------------------------------------------
const ESTADOS = ["pendente", "avancado_baixa", "concluida"] as const;

export async function comentarConciliacao(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await obterUsuario();
  const comentario = campo(form, "comentario");
  if (!comentario) return { erro: "Escreva o comentário." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("conciliacao_eventos").insert({ conciliacao_id: id, tipo: "comentario", comentario });
  if (error) return { erro: "Sem permissão para comentar nesta conciliação." };
  revalidatePath(`/conciliacao/${id}`);
  return { ok: "Comentário registrado." };
}

export async function mudarEstadoConciliacao(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await obterUsuario();
  const novo = campo(form, "estado") as (typeof ESTADOS)[number] | null;
  const comentario = campo(form, "comentario");
  if (!novo || !ESTADOS.includes(novo)) return { erro: "Escolha o novo estado." };
  if (!comentario) return { erro: "Explique a mudança de estado no comentário." };
  const supabase = await criarClienteServidor();
  const { data: atual } = await supabase.from("conciliacoes").select("estado").eq("id", id).maybeSingle();
  if (!atual) return { erro: "Conciliação não encontrada." };
  if (atual.estado === novo) return { erro: "A conciliação já está nesse estado." };
  const { data: alterada, error } = await supabase
    .from("conciliacoes")
    .update({ estado: novo, motivo_alteracao: comentario })
    .eq("id", id)
    .select("id");
  if (error) return { erro: error.message };
  if (!alterada?.length) return { erro: "Sem permissão para alterar esta conciliação." };
  await supabase.from("conciliacao_eventos").insert({ conciliacao_id: id, tipo: "estado", estado_anterior: atual.estado, estado_novo: novo, comentario });
  revalidatePath(`/conciliacao/${id}`);
  revalidatePath("/conciliacao");
  return { ok: "Estado atualizado." };
}

/** Escritório do posto que recebeu: estoque inicial, descarga e estoque final do produto (obrigatório para concluir). */
export async function registrarEstoqueConciliacao(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  const inicial = campoInteiro(form, "estoque_inicial_l");
  const descarga = campoInteiro(form, "estoque_descarga_l");
  const final = campoInteiro(form, "estoque_final_l");
  const invalido = (v: number | null): v is null => v === null || Number.isNaN(v);
  if (invalido(inicial)) return { erro: "Informe o estoque inicial em litros (número inteiro; pode ser 0)." };
  if (invalido(descarga)) return { erro: "Informe a descarga recebida em litros (número inteiro; pode ser 0)." };
  if (invalido(final)) return { erro: "Informe o estoque final em litros (número inteiro; pode ser 0)." };

  const supabase = await criarClienteServidor();
  const { data: antes } = await supabase
    .from("conciliacoes")
    .select("papel, estoque_inicial_l, estoque_descarga_l, estoque_final_l, estoque_informado_em")
    .eq("id", id)
    .maybeSingle();
  if (!antes) return { erro: "Conciliação não encontrada." };
  if (antes.papel === "nota") return { erro: "Este posto não recebeu o produto, então não há estoque a informar." };
  const motivo = campo(form, "motivo_alteracao");
  if (antes.estoque_informado_em && !motivo) return { erro: "Para corrigir o estoque já informado, escreva o motivo (os valores anteriores ficam guardados)." };

  const volumes = { estoque_inicial_l: inicial, estoque_descarga_l: descarga, estoque_final_l: final };
  const { data: alterada, error } = await supabase
    .from("conciliacoes")
    .update({
      ...volumes,
      estoque_informado_em: new Date().toISOString(),
      estoque_informado_por: usuario.id,
      motivo_alteracao: motivo ?? "Estoque informado pelo escritório",
    })
    .eq("id", id)
    .select("id");
  if (error) return { erro: error.message };
  if (!alterada?.length) return { erro: "Sem permissão para informar o estoque desta conciliação." };
  await supabase.from("conciliacao_eventos").insert({
    conciliacao_id: id,
    tipo: "estoque",
    comentario: motivo,
    dados: {
      ...volumes,
      anterior: antes.estoque_informado_em
        ? { estoque_inicial_l: antes.estoque_inicial_l, estoque_descarga_l: antes.estoque_descarga_l, estoque_final_l: antes.estoque_final_l }
        : null,
    },
  });
  revalidatePath(`/conciliacao/${id}`);
  revalidatePath("/conciliacao");
  return { ok: "Estoque registrado." };
}

export async function registrarManifestacao(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  const postoDescarga = campo(form, "manif_posto_descarga_id");
  const recebido = campoInteiro(form, "manif_volume_recebido_l");
  const outro = campoInteiro(form, "manif_volume_outro_posto_l");
  const saldo = campo(form, "manif_destino_saldo");
  const justificativa = campo(form, "manif_justificativa");
  const envolvido = campo(form, "manif_posto_envolvido_id");
  if (!postoDescarga) return { erro: "Informe ou confirme em qual posto o produto foi descarregado." };
  if (recebido === null || Number.isNaN(recebido)) return { erro: "Informe o volume recebido pelo posto indicado na nota (pode ser 0)." };
  if (outro === null || Number.isNaN(outro)) return { erro: "Informe o volume destinado a outro posto (pode ser 0)." };
  if (saldo !== "devolucao_produto" && saldo !== "baixa") return { erro: "Informe se o saldo será devolvido como produto ou se será dada baixa." };
  if (!justificativa) return { erro: "Registre a justificativa ou o comentário." };
  if (!envolvido) return { erro: "Identifique o posto envolvido na devolução ou baixa." };

  const supabase = await criarClienteServidor();
  const { data: antes } = await supabase.from("conciliacoes").select("*").eq("id", id).maybeSingle();
  if (!antes) return { erro: "Conciliação não encontrada." };
  const dados = {
    manif_posto_descarga_id: postoDescarga,
    manif_volume_recebido_l: recebido,
    manif_volume_outro_posto_l: outro,
    manif_destino_saldo: saldo,
    manif_justificativa: justificativa,
    manif_posto_envolvido_id: envolvido,
    manifestacao_em: new Date().toISOString(),
    manifestacao_por: usuario.id,
    motivo_alteracao: antes.manifestacao_em ? "Manifestação corrigida pelo escritório" : "Manifestação do escritório",
  };
  const { data: alterada, error } = await supabase.from("conciliacoes").update(dados).eq("id", id).select("id");
  if (error) return { erro: error.message };
  if (!alterada?.length) return { erro: "Sem permissão para registrar a manifestação." };
  await supabase.from("conciliacao_eventos").insert({
    conciliacao_id: id,
    tipo: "manifestacao",
    comentario: justificativa,
    dados: {
      ...dados,
      anterior: antes.manifestacao_em
        ? {
            manif_posto_descarga_id: antes.manif_posto_descarga_id,
            manif_volume_recebido_l: antes.manif_volume_recebido_l,
            manif_volume_outro_posto_l: antes.manif_volume_outro_posto_l,
            manif_destino_saldo: antes.manif_destino_saldo,
            manif_justificativa: antes.manif_justificativa,
            manif_posto_envolvido_id: antes.manif_posto_envolvido_id,
          }
        : null,
    },
  });
  revalidatePath(`/conciliacao/${id}`);
  return { ok: "Manifestação registrada." };
}
