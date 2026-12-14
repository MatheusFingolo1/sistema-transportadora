"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { CATEGORIAS_ANEXO, type Entidade } from "@/lib/rotulos";

/** Registra um anexo que o navegador já enviou para o Storage. */
export async function registrarAnexo(dados: {
  entidade: Entidade;
  entidade_id: string;
  categoria: string;
  descricao: string | null;
  nome_arquivo: string;
  caminho_storage: string;
  tipo_mime: string | null;
  tamanho_bytes: number;
  caminho_pagina: string;
}): Promise<{ erro?: string }> {
  await exigirAdmin();
  if (!CATEGORIAS_ANEXO[dados.entidade]?.includes(dados.categoria)) return { erro: "Categoria inválida." };
  if (!dados.caminho_storage.startsWith(`${dados.entidade}/${dados.entidade_id}/`)) return { erro: "Caminho inválido." };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("anexos").insert({
    entidade: dados.entidade,
    entidade_id: dados.entidade_id,
    categoria: dados.categoria,
    descricao: dados.descricao,
    nome_arquivo: dados.nome_arquivo,
    caminho_storage: dados.caminho_storage,
    tipo_mime: dados.tipo_mime,
    tamanho_bytes: dados.tamanho_bytes,
    motivo_alteracao: "Envio de anexo",
  });
  if (error) return { erro: `Não foi possível registrar o anexo: ${error.message}` };
  revalidatePath(dados.caminho_pagina);
  return {};
}

/** Anexos não são apagados: ficam marcados como removidos (o histórico mostra quem removeu). */
export async function removerAnexo(id: string, caminhoPagina: string, form: FormData) {
  const usuario = await exigirAdmin();
  const motivo = String(form.get("motivo") ?? "").trim() || "Removido pelo administrador";
  const supabase = await criarClienteServidor();
  await supabase
    .from("anexos")
    .update({ removido_em: new Date().toISOString(), removido_por: usuario.id, motivo_alteracao: motivo })
    .eq("id", id);
  revalidatePath(caminhoPagina);
}
