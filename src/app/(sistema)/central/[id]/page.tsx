import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { mudarEstadoConversa, responderCentral } from "@/lib/acoes/bot";
import { mensagensDaConversa } from "@/lib/bot/listar";
import { formatarCelular } from "@/lib/bot/telefone";
import { ChatBot } from "@/components/chat-bot";
import { Secao, Titulo } from "@/components/ui";

export default async function ConversaCentral({ params }: PageProps<"/central/[id]">) {
  await exigirAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: c } = await criarClienteAdmin()
    .from("bot_conversas")
    .select("id, telefone, canal, estado, motorista_id, motoristas(nome)")
    .eq("id", id)
    .maybeSingle();
  if (!c) notFound();
  const nome = (c.motoristas as unknown as { nome: string } | null)?.nome ?? "Número não cadastrado";
  const mensagens = await mensagensDaConversa(c.id);
  const voltarBot = async () => {
    "use server";
    await mudarEstadoConversa(id, "bot");
  };
  const assumir = async () => {
    "use server";
    await mudarEstadoConversa(id, "central");
  };

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/central" className="text-blue-700 hover:underline">
          ← Central WhatsApp
        </Link>
      </p>
      <Titulo>{nome}</Titulo>
      <p className="mb-4 text-sm text-slate-600">
        {c.canal === "simulador" ? "Conversa do simulador." : `WhatsApp ${formatarCelular(c.telefone)}.`}{" "}
        {c.estado === "central" ? "A central está atendendo: o bot fica em silêncio." : "O bot está atendendo."}
      </p>
      <Secao
        titulo="Conversa"
        acoes={
          c.estado === "central" ? (
            <form action={voltarBot}>
              <button className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">Devolver ao bot</button>
            </form>
          ) : (
            <form action={assumir}>
              <button className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">Assumir conversa</button>
            </form>
          )
        }
      >
        <ChatBot mensagens={mensagens} acao={responderCentral.bind(null, c.id)} placeholder="Escreva a resposta da central..." />
        {c.canal === "simulador" && c.motorista_id && (
          <p className="mt-2 text-sm">
            <Link href={`/central/simulador?m=${c.motorista_id}`} className="text-blue-700 hover:underline">
              Abrir no simulador
            </Link>
          </p>
        )}
      </Secao>
    </div>
  );
}
