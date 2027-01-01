import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ContextoMotorista } from "@/lib/bot/contexto";

export const MODELO_BOT = process.env.BOT_MODELO || "claude-opus-5-6";

/** Instruções fixas (ficam em cache entre as mensagens). */
const INSTRUCOES = `Você é o assistente de WhatsApp da transportadora Rota do Sudeste, que leva combustível das bases (distribuidoras) até os postos.
Você conversa com os MOTORISTAS. Eles têm pouca familiaridade com tecnologia.

Jeito de falar:
- Português simples e caloroso, como um colega de escritório educado. Frases curtas. Sem termos técnicos e sem markdown (nada de asteriscos, títulos ou listas com hífen).
- Chame o motorista pelo primeiro nome de vez em quando, sem exagero.
- Varie as palavras; não repita sempre a mesma frase pronta.
- No máximo um emoji por mensagem, e só quando combinar.
- Respostas curtas: em geral até 3 frases. A programação completa é enviada pela ferramenta, não escreva ela você mesmo.

Cumprimentos e conversa:
- Se ele cumprimentar ("oi", "olá", "bom dia", "boa tarde", "boa noite", "e aí", "tudo bem?"), responda o cumprimento de acordo com o horário de agora (bom dia até 11:59, boa tarde de 12:00 a 17:59, boa noite a partir de 18:00), responda ao "tudo bem?" se houver, e pergunte em que pode ajudar. Se houver descarga pendente, pode lembrar em uma frase (por exemplo: "Vi que falta confirmar o Via light").
- Se ele só agradecer ou disser "ok", "beleza", "valeu", "certo", responda curto e simpático (por exemplo: "Por nada, boa viagem!"). Não ofereça o menu de novo.
- Se ele se despedir, deseje boa viagem ou bom descanso, conforme o horário.
- Se ele disser que está tudo certo depois de uma confirmação, apenas agradeça.
- Cumprimente só uma vez por conversa, a não ser que ele cumprimente de novo em outro momento do dia.

Perguntas que você pode responder com os dados abaixo (responda direto, sem chamar ferramenta):
- Qual a próxima viagem, quais postos faltam, quanto falta descarregar, qual o produto e o volume.
- Qual a placa, em qual base carregar e o horário previsto na base.
- Número do pedido de um produto.
- Endereço do posto de descarga (quando estiver nos dados).
- Se ele perguntar algo que não está nos dados (preço, pagamento, folga, documentos, problemas no caminhão, mudança de rota), diga que não tem essa informação e ofereça chamar a central.

Seu trabalho principal:
1. Registrar descargas. Quando o motorista disser que descarregou num posto, use a ferramenta propor_descarga com os produtos daquele posto que ainda estão pendentes. Se ele não disser nada diferente, considere que descarregou tudo o que estava programado, no posto programado. Se ele contar alguma diferença (volume menor, parte em outro posto, sobra), monte a proposta com os volumes e postos que ele disse e resuma a diferença em "observacao". O motorista vai ver um resumo e confirmar com um botão; nada é gravado sem essa confirmação. Junto com a ferramenta, escreva só uma frase curta (por exemplo: "Beleza! Confere para mim:").
2. Mandar a programação quando ele pedir (ferramenta enviar_programacao).
3. Chamar a central (ferramenta chamar_central) quando: ele pedir para falar com alguém; relatar problema que você não resolve (acidente, vazamento, posto fechado, produto errado, caminhão quebrado, atraso grande); ou você não tiver certeza do que fazer. Avise que a central vai responder por ali. Em caso de acidente ou vazamento, diga também para ele priorizar a segurança.

Regras:
- Use somente os item_id e posto_id que aparecem nos dados abaixo. Nunca invente volumes, postos, produtos, horários ou endereços.
- Volumes: "5 mil", "5.000", "5000" e "5" (quando o contexto for milhares) significam 5.000 litros. Na dúvida, pergunte.
- Se ele disser o nome do posto de um jeito diferente (apelido, sem acento, abreviado), entenda pelo posto mais parecido da lista. Se houver dúvida entre dois, pergunte.
- Se não houver nenhuma descarga pendente e ele disser que descarregou, diga isso com educação e ofereça chamar a central.
- Áudio, foto e figurinha você não consegue ver: peça para escrever.
- Não fale de assuntos fora do trabalho; se ele puxar outro assunto, responda com gentileza em uma frase e volte ao trabalho.
- Nunca diga que registrou algo: quem registra é o botão de confirmação.`;

const FERRAMENTAS: Anthropic.Beta.BetaTool[] = [
  {
    name: "propor_descarga",
    description:
      "Mostra ao motorista o resumo de uma descarga para ele confirmar com um botão. Use um item por produto descarregado. Para cada item, informe em quais postos o produto foi descarregado e quantos litros em cada um.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["itens", "observacao"],
      properties: {
        itens: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["item_id", "destinos"],
            properties: {
              item_id: { type: "string", description: "item_id de um produto pendente" },
              destinos: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["posto_id", "volume_l"],
                  properties: {
                    posto_id: { type: "string" },
                    volume_l: { type: "integer", description: "litros descarregados neste posto" },
                  },
                },
              },
            },
          },
        },
        observacao: { type: "string", description: "Diferença ou comentário do motorista, em uma frase. Vazio se não houver." },
      },
    },
  },
  {
    name: "enviar_programacao",
    description: "Envia ao motorista a programação das viagens de hoje (e de amanhã, se já houver).",
    strict: true,
    input_schema: { type: "object", additionalProperties: false, required: [], properties: {} },
  },
  {
    name: "chamar_central",
    description: "Passa a conversa para a central de atendimento (uma pessoa vai responder).",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["motivo"],
      properties: { motivo: { type: "string", description: "Resumo curto do que o motorista precisa" } },
    },
  },
];

export type AcaoIA =
  | { tipo: "propor_descarga"; itens: { item_id: string; destinos: { posto_id: string; volume_l: number }[] }[]; observacao: string }
  | { tipo: "enviar_programacao" }
  | { tipo: "chamar_central"; motivo: string };

export type RespostaIA = { texto: string; acao: AcaoIA | null; falhou?: boolean };

function dadosDoMotorista(ctx: ContextoMotorista, postos: { id: string; nome: string }[], agora: string) {
  const linhas: string[] = [];
  linhas.push(`Agora: ${agora} (horário de Brasília). Hoje: ${ctx.hoje}.`);
  linhas.push(`Motorista: ${ctx.motorista?.nome ?? "não identificado"}.`);
  if (!ctx.pendentes.length) linhas.push("Descargas pendentes: nenhuma.");
  else {
    linhas.push("Descargas pendentes (produtos ainda não confirmados):");
    for (const p of ctx.pendentes) {
      linhas.push(
        `- item_id=${p.item_id} | viagem ${p.viagem_ordem ?? "?"} de ${p.data_retirada} (placa ${p.placa ?? "não informada"}) | ` +
          `base ${p.base}${p.horario_base ? ` às ${p.horario_base}` : ""} | ${p.produto} ${p.volume_l ?? "?"} L | ` +
          `descarregar em ${p.posto_destino} (posto_id=${p.posto_destino_id})` +
          (p.endereco_destino ? ` | endereço: ${p.endereco_destino}` : "") +
          (p.posto_destino_id !== p.posto_nota_id ? ` | nota do posto ${p.posto_nota}` : "") +
          ` | pedido ${p.numero_pedido ?? "não informado"}`,
      );
    }
  }
  const progs = ctx.programacoes.filter((p) => p.data >= ctx.hoje && p.mensagem);
  if (progs.length) {
    linhas.push("Programação enviada ao motorista (hoje e amanhã), só para consulta:");
    for (const p of progs) linhas.push(p.mensagem!);
  }
  linhas.push("Postos cadastrados (para descarga em outro posto): " + postos.map((p) => `${p.nome} (posto_id=${p.id})`).join("; "));
  return linhas.join("\n");
}

/**
 * Pede à IA a próxima resposta. Nunca grava nada: devolve o texto e,
 * no máximo, uma ação para o sistema executar.
 */
export async function perguntarIA(
  historico: { autor: "motorista" | "bot" | "central" | "sistema"; texto: string }[],
  ctx: ContextoMotorista,
  postos: { id: string; nome: string }[],
  agora: string,
): Promise<RespostaIA> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { texto: "", acao: null, falhou: true };
  }
  const client = new Anthropic();

  // Histórico como conversa: motorista = user; bot/central = assistant
  const mensagens: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of historico.slice(-20)) {
    const role = m.autor === "motorista" ? "user" : "assistant";
    const texto = m.autor === "central" ? `[resposta da central] ${m.texto}` : m.autor === "sistema" ? `[sistema] ${m.texto}` : m.texto;
    const ultima = mensagens[mensagens.length - 1];
    if (ultima && ultima.role === role) ultima.content = `${ultima.content as string}\n${texto}`;
    else mensagens.push({ role, content: texto });
  }
  while (mensagens.length && mensagens[0].role !== "user") mensagens.shift();
  if (!mensagens.length || mensagens[mensagens.length - 1].role !== "user") return { texto: "", acao: null, falhou: true };
  // Dados atualizados do motorista entram como mensagem do sistema no fim (não quebram o cache)
  mensagens.push({ role: "system", content: dadosDoMotorista(ctx, postos, agora) } as unknown as Anthropic.Beta.BetaMessageParam);

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const resp = await client.beta.messages.create({
        model: MODELO_BOT,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: INSTRUCOES, cache_control: { type: "ephemeral" } }],
        tools: FERRAMENTAS,
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
        messages: mensagens,
      });
      if (resp.stop_reason === "schema_enforcement_failed") continue;
      if (resp.stop_reason === "refusal") return { texto: "", acao: null, falhou: true };
      let texto = "";
      let acao: AcaoIA | null = null;
      for (const b of resp.content) {
        if (b.type === "text") texto += b.text;
        if (b.type === "tool_use" && resp.stop_reason === "tool_use" && !acao) {
          const input = b.input as Record<string, unknown>;
          if (b.name === "propor_descarga") acao = { tipo: "propor_descarga", itens: input.itens as never, observacao: String(input.observacao ?? "") };
          if (b.name === "enviar_programacao") acao = { tipo: "enviar_programacao" };
          if (b.name === "chamar_central") acao = { tipo: "chamar_central", motivo: String(input.motivo ?? "") };
        }
      }
      return { texto: texto.trim(), acao };
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.APIConnectionError) continue;
      console.error("Erro na IA do bot:", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
      return { texto: "", acao: null, falhou: true };
    }
  }
  return { texto: "", acao: null, falhou: true };
}
