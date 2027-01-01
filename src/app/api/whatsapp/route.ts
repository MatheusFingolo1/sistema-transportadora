import { after, NextResponse, type NextRequest } from "next/server";
import { processarMensagem, type Entrada } from "@/lib/bot/motor";
import { assinaturaValida, enviarWhatsApp, mostrarDigitando } from "@/lib/bot/whatsapp";

export const maxDuration = 120;

/** Verificação do endereço pela Meta (feita uma vez, ao configurar o webhook). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Proibido", { status: 403 });
}

type MsgWhatsApp = {
  from: string;
  id: string;
  type: string;
  text?: { body: string };
  interactive?: { type: string; button_reply?: { id: string; title: string } };
  button?: { text: string; payload: string };
};

/** Mensagens que chegam do WhatsApp. Responde logo e processa em seguida. */
export async function POST(req: NextRequest) {
  const corpo = await req.text();
  if (!assinaturaValida(corpo, req.headers.get("x-hub-signature-256"))) return new NextResponse("Assinatura inválida", { status: 401 });

  let dados: { entry?: { changes?: { value?: { messages?: MsgWhatsApp[] } }[] }[] };
  try {
    dados = JSON.parse(corpo);
  } catch {
    return new NextResponse("JSON inválido", { status: 400 });
  }
  const mensagens = (dados.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.messages ?? []));

  after(async () => {
    for (const m of mensagens) {
      let entrada: Entrada;
      if (m.type === "text" && m.text?.body) entrada = { tipo: "texto", texto: m.text.body };
      else if (m.type === "interactive" && m.interactive?.button_reply) entrada = { tipo: "botao", id: m.interactive.button_reply.id, titulo: m.interactive.button_reply.title };
      else if (m.type === "button" && m.button) entrada = { tipo: "botao", id: m.button.payload, titulo: m.button.text };
      else entrada = { tipo: "outro", descricao: m.type === "audio" ? "áudio" : m.type === "image" ? "foto" : m.type };
      try {
        // "digitando..." só quando o bot vai responder (some em ~25 s, então é renovado)
        let renovar: ReturnType<typeof setInterval> | undefined;
        let saidas;
        try {
          saidas = await processarMensagem({
            canal: "whatsapp",
            telefone: m.from,
            entrada,
            waMessageId: m.id,
            aoDigitar: () => {
              void mostrarDigitando(m.id);
              renovar = setInterval(() => void mostrarDigitando(m.id), 20000);
            },
          });
        } finally {
          clearInterval(renovar);
        }
        if (saidas.length) await enviarWhatsApp(m.from, saidas);
      } catch (e) {
        console.error("Erro no bot de WhatsApp:", e);
      }
    }
  });
  return NextResponse.json({ ok: true });
}
