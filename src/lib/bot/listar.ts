import "server-only";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import type { MensagemChat } from "@/components/chat-bot";

export function horaBrasilia(iso: string) {
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`;
}

export async function mensagensDaConversa(conversaId: string): Promise<MensagemChat[]> {
  const { data } = await criarClienteAdmin()
    .from("bot_mensagens")
    .select("id, autor, texto, botoes, criado_em")
    .eq("conversa_id", conversaId)
    .order("criado_em", { ascending: false })
    .limit(200);
  return (data ?? []).reverse().map((m) => ({ id: m.id, autor: m.autor, texto: m.texto, botoes: m.botoes, hora: horaBrasilia(m.criado_em) }));
}
