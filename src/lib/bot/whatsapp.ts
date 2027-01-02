import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Saida } from "@/lib/bot/motor";

const VERSAO = process.env.WHATSAPP_GRAPH_VERSAO || "v27.0";

export function whatsappConfigurado() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_VERIFY_TOKEN);
}

/**
 * Confere a assinatura que a Meta coloca em cada aviso (X-Hub-Signature-256).
 * Sem WHATSAPP_APP_SECRET a conferência fica desligada (modo de teste, menos seguro).
 */
export function assinaturaValida(corpo: string, assinatura: string | null) {
  const segredo = process.env.WHATSAPP_APP_SECRET;
  if (!segredo) {
    console.warn("WHATSAPP_APP_SECRET não configurado: assinatura do WhatsApp não conferida.");
    return true;
  }
  if (!assinatura?.startsWith("sha256=")) return false;
  const esperado = Buffer.from(createHmac("sha256", segredo).update(corpo, "utf8").digest("hex"));
  const recebido = Buffer.from(assinatura.slice(7));
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

async function postar(corpo: Record<string, unknown>) {
  const resp = await fetch(`https://graph.facebook.com/${VERSAO}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...corpo }),
  });
  if (!resp.ok) throw new Error(`WhatsApp ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
}

/** Envia as respostas do bot (ou da central) para o celular do motorista. */
export async function enviarWhatsApp(telefone: string, saidas: Saida[]) {
  for (const s of saidas) {
    if (s.botoes?.length) {
      let corpoTexto = s.texto;
      // Mensagem com botões aceita até 1024 caracteres: se passar, manda o texto antes
      if (corpoTexto.length > 1000) {
        await postar({ to: telefone, type: "text", text: { body: corpoTexto } });
        corpoTexto = "Está certo?";
      }
      await postar({
        to: telefone,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: corpoTexto },
          action: { buttons: s.botoes.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.titulo.slice(0, 20) } })) },
        },
      });
    } else {
      for (let i = 0; i < s.texto.length; i += 4000) await postar({ to: telefone, type: "text", text: { body: s.texto.slice(i, i + 4000) } });
    }
  }
}

/** Marca a mensagem como lida e mostra "digitando..." para o motorista (some sozinho em até 25 s ou quando a resposta chega). */
export async function mostrarDigitando(waMessageId: string) {
  try {
    await postar({ status: "read", message_id: waMessageId, typing_indicator: { type: "text" } });
  } catch (e) {
    console.error("Não foi possível mostrar 'digitando':", e);
  }
}
