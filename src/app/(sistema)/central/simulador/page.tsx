import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { enviarSimulador, limparSimulador, mudarEstadoConversa } from "@/lib/acoes/bot";
import { mensagensDaConversa } from "@/lib/bot/listar";
import { ChatBot } from "@/components/chat-bot";
import { Secao, Titulo, estiloInput } from "@/components/ui";

export default async function Simulador({ searchParams }: PageProps<"/central/simulador">) {
  await exigirAdmin();
  const { m } = await searchParams;
  const db = criarClienteAdmin();
  const { data: motoristas } = await db.from("motoristas").select("id, nome").eq("ativo", true).order("nome");
  const motorista = (motoristas ?? []).find((x) => x.id === m) ?? null;

  let conversa: { id: string; estado: string } | null = null;
  if (motorista) {
    const { data } = await db.from("bot_conversas").select("id, estado").eq("telefone", `simulador-${motorista.id}`).eq("canal", "simulador").maybeSingle();
    conversa = data;
  }
  const mensagens = conversa ? await mensagensDaConversa(conversa.id) : [];
  const iaLigada = !!process.env.ANTHROPIC_API_KEY;

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/central" className="text-blue-700 hover:underline">
          ← Central WhatsApp
        </Link>
      </p>
      <Titulo>Simulador do bot</Titulo>
      <p className="mb-4 text-sm text-slate-600">
        Escreva como se fosse o motorista. O bot responde igual responderia no WhatsApp, usando as viagens de verdade desse motorista. Como uma pessoa digitando, ele leva uns 5 segundos nas respostas curtas (até 10 palavras), 10 nas maiores e 15 para mandar a programação.{" "}
        <strong>Atenção:</strong> ao tocar em “✅ Sim, está certo”, a descarga é registrada de verdade no sistema.
      </p>
      {!iaLigada && (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          A IA ainda não está ligada (falta a chave da Anthropic). Sem ela, o bot passa toda mensagem para a central.
        </p>
      )}

      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Motorista</span>
          <select name="m" defaultValue={motorista?.id ?? ""} className={estiloInput}>
            <option value="">Escolha...</option>
            {(motoristas ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Abrir conversa</button>
      </form>

      {motorista && (
        <Secao
          titulo={`Conversa com ${motorista.nome}`}
          acoes={
            <div className="flex gap-2">
              {conversa?.estado === "central" && (
                <form action={async () => { "use server"; await mudarEstadoConversa(conversa!.id, "bot"); }}>
                  <button className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">Devolver ao bot</button>
                </form>
              )}
              {conversa && (
                <form action={async () => { "use server"; await limparSimulador(motorista.id); }}>
                  <button className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">Apagar conversa</button>
                </form>
              )}
            </div>
          }
        >
          {conversa?.estado === "central" && (
            <p className="mb-3 rounded-md bg-blue-50 p-2 text-sm text-blue-900 ring-1 ring-blue-200">
              Esta conversa está com a central: o bot não responde até você devolver.{" "}
              <Link href={`/central/${conversa.id}`} className="underline">
                Responder como central
              </Link>
            </p>
          )}
          <ChatBot
            mensagens={mensagens}
            acao={enviarSimulador.bind(null, motorista.id)}
            acaoBotao={enviarSimulador.bind(null, motorista.id)}
            placeholder='Ex.: "descarreguei no Via light" ou "manda minha programação"'
            digitando
          />
        </Secao>
      )}
    </div>
  );
}
