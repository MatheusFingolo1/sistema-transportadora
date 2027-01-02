"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { processarMensagem, type Entrada } from "@/lib/bot/motor";
import { redirect } from "next/navigation";
import { enviarWhatsApp, ligarRecebimentoWhatsApp, whatsappConfigurado } from "@/lib/bot/whatsapp";
import type { EstadoForm } from "@/lib/formato";

/** Simulador: o administrador escreve como se fosse o motorista. */
export async function enviarSimulador(motoristaId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const botao = String(form.get("botao_id") ?? "");
  const texto = String(form.get("texto") ?? "").trim();
  let entrada: Entrada;
  if (botao) entrada = { tipo: "botao", id: botao, titulo: String(form.get("botao_titulo") ?? botao) };
  else if (texto === "[áudio]") entrada = { tipo: "outro", descricao: "áudio" };
  else if (texto) entrada = { tipo: "texto", texto };
  else return { erro: "Escreva uma mensagem." };
  try {
    await processarMensagem({ canal: "simulador", telefone: `simulador-${motoristaId}`, motoristaId, entrada });
  } catch (e) {
    return { erro: `Erro no bot: ${e instanceof Error ? e.message : String(e)}` };
  }
  revalidatePath("/central/simulador");
  return undefined;
}

/** Apaga a conversa do simulador (não mexe em descargas já registradas). */
export async function limparSimulador(motoristaId: string): Promise<EstadoForm> {
  await exigirAdmin();
  await criarClienteAdmin().from("bot_conversas").delete().eq("telefone", `simulador-${motoristaId}`).eq("canal", "simulador");
  revalidatePath("/central/simulador");
  return { ok: "Conversa do simulador apagada." };
}

/** Resposta da central para o motorista. */
export async function responderCentral(conversaId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  const eu = await exigirAdmin();
  const texto = String(form.get("texto") ?? "").trim();
  if (!texto) return { erro: "Escreva a resposta." };
  const db = criarClienteAdmin();
  const { data: c } = await db.from("bot_conversas").select("id, telefone, canal, ultima_msg_motorista_em").eq("id", conversaId).maybeSingle();
  if (!c) return { erro: "Conversa não encontrada." };
  if (c.canal === "whatsapp") {
    if (!whatsappConfigurado()) return { erro: "O WhatsApp ainda não está ligado ao sistema." };
    const ultima = c.ultima_msg_motorista_em ? new Date(c.ultima_msg_motorista_em).getTime() : 0;
    if (Date.now() - ultima > 24 * 60 * 60 * 1000)
      return { erro: "O motorista não escreve há mais de 24 horas. Pelas regras do WhatsApp, só dá para responder depois que ele mandar uma nova mensagem." };
    try {
      await enviarWhatsApp(c.telefone, [{ texto }]);
    } catch (e) {
      return { erro: `Não foi possível enviar pelo WhatsApp: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  const agora = new Date().toISOString();
  await db.from("bot_mensagens").insert({ conversa_id: c.id, direcao: "saida", autor: "central", texto, autor_id: eu.id });
  await db.from("bot_conversas").update({ estado: "central", aguardando_central_desde: null, ultima_msg_em: agora }).eq("id", c.id);
  revalidatePath(`/central/${c.id}`);
  revalidatePath("/central/simulador");
  return { ok: "Resposta enviada." };
}

/** Devolve a conversa para o bot (ou assume a conversa pela central). */
export async function mudarEstadoConversa(conversaId: string, estado: "bot" | "central"): Promise<EstadoForm> {
  await exigirAdmin();
  const db = criarClienteAdmin();
  await db
    .from("bot_conversas")
    .update({ estado, aguardando_central_desde: null, pendente: null })
    .eq("id", conversaId);
  await db.from("bot_mensagens").insert({
    conversa_id: conversaId,
    direcao: "saida",
    autor: "sistema",
    texto: estado === "bot" ? "A central devolveu a conversa para o bot." : "A central assumiu a conversa.",
  });
  revalidatePath(`/central/${conversaId}`);
  revalidatePath("/central");
  revalidatePath("/central/simulador");
  return { ok: estado === "bot" ? "Conversa devolvida ao bot." : "Você assumiu a conversa." };
}

/** Pede à Meta para entregar as mensagens recebidas no número ao site. */
export async function ligarRecebimento(): Promise<void> {
  await exigirAdmin();
  let erro = "";
  try {
    await ligarRecebimentoWhatsApp();
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e);
  }
  revalidatePath("/central");
  redirect(erro ? `/central?erro_whatsapp=${encodeURIComponent(erro.slice(0, 200))}` : "/central?whatsapp=ok");
}
