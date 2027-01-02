import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { horaBrasilia } from "@/lib/bot/listar";
import { formatarCelular } from "@/lib/bot/telefone";
import { situacaoWhatsApp, whatsappConfigurado } from "@/lib/bot/whatsapp";
import { ligarRecebimento } from "@/lib/acoes/bot";
import { BotaoLink, Celula, Etiqueta, Secao, Tabela, Titulo, Vazio } from "@/components/ui";

export default async function Central({ searchParams }: PageProps<"/central">) {
  await exigirAdmin();
  const params = await searchParams;
  const erroWhatsApp = typeof params.erro_whatsapp === "string" ? params.erro_whatsapp : "";
  const situacao = whatsappConfigurado() ? await situacaoWhatsApp() : null;
  const { data } = await criarClienteAdmin()
    .from("bot_conversas")
    .select("id, telefone, canal, estado, aguardando_central_desde, ultima_msg_em, motoristas(nome)")
    .order("ultima_msg_em", { ascending: false })
    .limit(100);
  const conversas = data ?? [];
  const aguardando = conversas.filter((c) => c.aguardando_central_desde);

  const linha = (c: (typeof conversas)[number]) => {
    const nome = (c.motoristas as unknown as { nome: string } | null)?.nome ?? "Número não cadastrado";
    return (
      <tr key={c.id}>
        <Celula>
          <Link href={`/central/${c.id}`} className="font-medium text-blue-700 hover:underline">
            {nome}
          </Link>
          <div className="text-xs text-slate-500">{c.canal === "simulador" ? "Simulador" : formatarCelular(c.telefone)}</div>
        </Celula>
        <Celula>
          {c.aguardando_central_desde ? (
            <Etiqueta tipo="alerta">Aguardando a central</Etiqueta>
          ) : c.estado === "central" ? (
            <Etiqueta tipo="pendente">Com a central</Etiqueta>
          ) : (
            <Etiqueta tipo="real">Com o bot</Etiqueta>
          )}
        </Celula>
        <Celula>{horaBrasilia(c.ultima_msg_em)}</Celula>
      </tr>
    );
  };

  return (
    <div>
      <Titulo acoes={<BotaoLink href="/central/simulador">Simulador do bot</BotaoLink>}>Central WhatsApp</Titulo>
      <p className="mb-4 text-sm text-slate-600">
        Conversas dos motoristas com o bot. Quando o bot não sabe resolver, a conversa aparece em “Aguardando a central” para você responder.
      </p>
      {!whatsappConfigurado() && (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          O número de WhatsApp ainda não está ligado ao sistema. Por enquanto, use o simulador.
        </p>
      )}
      {situacao && (
        <div className="mb-4 rounded-md bg-slate-50 p-3 text-sm text-slate-700 ring-1 ring-slate-200">
          <div>
            <span className="font-medium">WhatsApp:</span> {situacao.numero || "número não informado"}
            {situacao.nome ? ` (${situacao.nome})` : ""}
            {situacao.recebendo === true && <span className="ml-2 text-green-700">recebendo mensagens</span>}
            {situacao.recebendo === false && <span className="ml-2 text-amber-700">ainda não está recebendo mensagens</span>}
          </div>
          {situacao.apps && <div className="mt-1 text-xs text-slate-500">Apps inscritos na conta: {situacao.apps.join(", ") || "nenhum"}</div>}
          {params.whatsapp === "ok" && <div className="mt-1 text-green-700">Pedido enviado à Meta.</div>}
          {situacao.erro && <div className="mt-1 text-red-700">{situacao.erro}</div>}
          {erroWhatsApp && <div className="mt-1 text-red-700">A Meta recusou: {erroWhatsApp}</div>}
          {situacao.numero && (
            <form action={ligarRecebimento} className="mt-2">
              <button className="rounded-md bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700">{situacao.recebendo ? "Renovar recebimento de mensagens" : "Ligar recebimento de mensagens"}</button>
            </form>
          )}
        </div>
      )}
      <Secao titulo={`Aguardando a central (${aguardando.length})`}>
        {aguardando.length ? <Tabela cabecalho={["Motorista", "Situação", "Última mensagem"]}>{aguardando.map(linha)}</Tabela> : <Vazio>Ninguém esperando.</Vazio>}
      </Secao>
      <Secao titulo="Todas as conversas">
        {conversas.length ? <Tabela cabecalho={["Motorista", "Situação", "Última mensagem"]}>{conversas.map(linha)}</Tabela> : <Vazio>Nenhuma conversa ainda.</Vazio>}
      </Secao>
    </div>
  );
}
