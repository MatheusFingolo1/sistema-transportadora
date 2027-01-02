import "server-only";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { carregarContexto, listarPostos, type ContextoMotorista, type ItemPendente } from "@/lib/bot/contexto";
import { perguntarIA } from "@/lib/bot/ia";

export type Canal = "whatsapp" | "simulador";
export type Botao = { id: string; titulo: string };
export type Saida = { texto: string; botoes?: Botao[] };

export type Entrada =
  | { tipo: "texto"; texto: string }
  | { tipo: "botao"; id: string; titulo: string }
  | { tipo: "outro"; descricao: string }; // áudio, foto, figurinha...

type Pendente = {
  tipo: "descarga";
  criado_em: string;
  observacao: string;
  itens: { item_id: string; posto_nota_id: string; produto_id: string; base_id: string | null; volume_programado: number | null; destinos: { posto_id: string; volume_l: number }[] }[];
};

const fmt = new Intl.NumberFormat("pt-BR");

/**
 * Tempo de "digitação" em ms, conforme a resposta: 5 s para respostas curtas (até 10 palavras),
 * 10 s para as maiores e 15 s para a programação. BOT_ATRASO_ESCALA multiplica os tempos (0 desliga; usado nos testes).
 */
function tempoDigitando(texto: string, programacao: boolean) {
  const escala = Number(process.env.BOT_ATRASO_ESCALA ?? 1);
  const segundos = programacao ? 15 : texto.trim().split(/\s+/).filter(Boolean).length > 10 ? 10 : 5;
  return Math.round(segundos * escala * 1000);
}
const primeiroNome = (n: string) => n.trim().split(/\s+/)[0];

function agoraBrasilia() {
  const d = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  return { iso: d.slice(0, 16), legivel: `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`, hora: d.slice(11, 16) };
}

/** Acha (ou cria) a conversa deste telefone. */
async function obterConversa(telefone: string, canal: Canal, motoristaId: string | null) {
  const db = criarClienteAdmin();
  const { data } = await db.from("bot_conversas").select("*").eq("telefone", telefone).eq("canal", canal).maybeSingle();
  if (data) {
    if (motoristaId && data.motorista_id !== motoristaId) await db.from("bot_conversas").update({ motorista_id: motoristaId }).eq("id", data.id);
    return { ...data, motorista_id: motoristaId ?? data.motorista_id };
  }
  const { data: nova, error } = await db.from("bot_conversas").insert({ telefone, canal, motorista_id: motoristaId }).select("*").single();
  if (error) throw new Error(error.message);
  return nova;
}

async function gravar(conversaId: string, m: { direcao: "entrada" | "saida"; autor: string; texto: string; botoes?: Botao[]; wa_message_id?: string }) {
  const db = criarClienteAdmin();
  const { error } = await db.from("bot_mensagens").insert({ conversa_id: conversaId, ...m, botoes: m.botoes ?? null });
  if (error && error.code === "23505") return false; // mensagem repetida (o WhatsApp reenvia)
  if (error) throw new Error(error.message);
  const agora = new Date().toISOString();
  await db
    .from("bot_conversas")
    .update(m.autor === "motorista" ? { ultima_msg_em: agora, ultima_msg_motorista_em: agora } : { ultima_msg_em: agora })
    .eq("id", conversaId);
  return true;
}

function resumoPendente(p: Pendente, ctx: ContextoMotorista, postos: { id: string; nome: string }[]) {
  const nomePosto = (id: string) => postos.find((x) => x.id === id)?.nome ?? "posto";
  const linhas: string[] = [];
  const porPosto = new Map<string, string[]>();
  for (const it of p.itens) {
    const info = ctx.pendentes.find((x) => x.item_id === it.item_id)!;
    for (const d of it.destinos) {
      const l = `${info.produto}: ${fmt.format(d.volume_l)} L` + (d.posto_id !== info.posto_nota_id ? ` (nota do ${info.posto_nota})` : "");
      porPosto.set(d.posto_id, [...(porPosto.get(d.posto_id) ?? []), l]);
    }
  }
  for (const [posto, itens] of porPosto) {
    linhas.push(nomePosto(posto));
    linhas.push(...itens);
    linhas.push("");
  }
  if (p.observacao.trim()) linhas.push(`Obs.: ${p.observacao.trim()}`, "");
  linhas.push("Está certo?");
  return linhas.join("\n");
}

/** Confere a proposta da IA contra os itens pendentes de verdade. */
function validarProposta(
  itens: { item_id: string; destinos: { posto_id: string; volume_l: number }[] }[],
  ctx: ContextoMotorista,
  postos: { id: string; nome: string }[],
): { pendente?: Omit<Pendente, "observacao" | "criado_em">; erro?: string } {
  if (!itens?.length) return { erro: "sem itens" };
  const vistos = new Set<string>();
  const out: Pendente["itens"] = [];
  for (const it of itens) {
    const info: ItemPendente | undefined = ctx.pendentes.find((x) => x.item_id === it.item_id);
    if (!info || vistos.has(it.item_id)) return { erro: "item inválido" };
    vistos.add(it.item_id);
    const destinos = (it.destinos ?? []).filter((d) => d.volume_l > 0);
    if (!destinos.length) return { erro: "sem destino" };
    if (destinos.some((d) => !postos.some((p) => p.id === d.posto_id) || !Number.isInteger(d.volume_l) || d.volume_l > 60000)) return { erro: "destino inválido" };
    if (new Set(destinos.map((d) => d.posto_id)).size !== destinos.length) return { erro: "posto repetido" };
    out.push({ item_id: info.item_id, posto_nota_id: info.posto_nota_id, produto_id: info.produto_id, base_id: info.base_id, volume_programado: info.volume_l, destinos });
  }
  return { pendente: { tipo: "descarga", itens: out } };
}

/** Grava as descargas confirmadas pelo motorista. */
async function registrarPendente(p: Pendente, motoristaId: string): Promise<{ ok: number; erros: string[] }> {
  const db = criarClienteAdmin();
  const agora = agoraBrasilia();
  let ok = 0;
  const erros: string[] = [];
  for (const it of p.itens) {
    const total = it.destinos.reduce((s, d) => s + d.volume_l, 0);
    const parcial = it.volume_programado !== null && total < it.volume_programado;
    const { error } = await db.rpc("registrar_descarga_como", {
      p_motorista: motoristaId,
      p_dados: {
        item_id: it.item_id,
        base_efetiva_id: it.base_id,
        posto_nota_id: it.posto_nota_id,
        produto_id: it.produto_id,
        parcial,
        compartimentos: "",
        data_hora_descarga: `${agora.iso}:00-03:00`,
        ocorrencias: p.observacao,
        destinos: it.destinos,
        origem: "whatsapp",
      },
    });
    if (error) erros.push(error.message);
    else ok += 1;
  }
  return { ok, erros };
}

function textoProgramacao(ctx: ContextoMotorista) {
  const amanha = new Date(`${ctx.hoje}T12:00:00Z`);
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  const dataAmanha = amanha.toISOString().slice(0, 10);
  const lista = ctx.programacoes.filter((p) => (p.data === ctx.hoje || p.data === dataAmanha) && p.mensagem);
  if (!lista.length) return "Não encontrei programação aprovada para hoje nem para amanhã. Se precisar, posso chamar a central.";
  return lista.map((p) => p.mensagem).join("\n\n------------------------------\n\n");
}

const BOTOES_CONFIRMAR: Botao[] = [
  { id: "confirmar_descarga", titulo: "✅ Sim, está certo" },
  { id: "corrigir_descarga", titulo: "✏️ Corrigir" },
];

/**
 * Processa uma mensagem do motorista e devolve o que o bot responde.
 * As respostas já ficam gravadas na conversa; quem envia é o canal.
 */
export async function processarMensagem(args: { canal: Canal; telefone: string; entrada: Entrada; waMessageId?: string; motoristaId?: string; aoDigitar?: () => void }): Promise<Saida[]> {
  const db = criarClienteAdmin();
  const ctx = await carregarContexto(args.motoristaId ? { motoristaId: args.motoristaId } : { telefone: args.telefone });
  const conversa = await obterConversa(args.telefone, args.canal, ctx.motorista?.id ?? null);

  const textoEntrada = args.entrada.tipo === "texto" ? args.entrada.texto : args.entrada.tipo === "botao" ? args.entrada.titulo : `[${args.entrada.descricao}]`;
  const nova = await gravar(conversa.id, { direcao: "entrada", autor: "motorista", texto: textoEntrada, wa_message_id: args.waMessageId });
  if (!nova) return [];

  const saidas: Saida[] = [];
  // Espera antes da primeira resposta (a contar da mensagem do motorista), como uma pessoa digitando
  const inicio = Date.now();
  let ehProgramacao = false;
  let esperou = false;
  let digitando = false;
  const comecarDigitar = () => {
    if (!digitando) {
      digitando = true;
      args.aoDigitar?.();
    }
  };
  const responder = async (s: Saida, autor: "bot" | "sistema" = "bot") => {
    if (!esperou) {
      esperou = true;
      comecarDigitar();
      const resta = tempoDigitando(s.texto, ehProgramacao) - (Date.now() - inicio);
      if (resta > 0) await new Promise((r) => setTimeout(r, resta));
    }
    saidas.push(s);
    await gravar(conversa.id, { direcao: "saida", autor, texto: s.texto, botoes: s.botoes });
  };

  // Número desconhecido: avisa e manda para a central
  if (!ctx.motorista) {
    if (conversa.estado !== "central") {
      await db.from("bot_conversas").update({ estado: "central", aguardando_central_desde: new Date().toISOString() }).eq("id", conversa.id);
      await responder({ texto: "Olá! Este número não está cadastrado como motorista da Rota do Sudeste. Já avisei a central, que vai responder por aqui." });
    }
    return saidas;
  }

  // Conversa com a central: o bot fica em silêncio (a central responde pelo site)
  if (conversa.estado === "central") return saidas;
  comecarDigitar();

  const nome = primeiroNome(ctx.motorista.nome);
  const pendente = conversa.pendente as Pendente | null;

  // Botões da confirmação
  if (args.entrada.tipo === "botao" && pendente && (args.entrada.id === "confirmar_descarga" || args.entrada.id === "corrigir_descarga")) {
    await db.from("bot_conversas").update({ pendente: null }).eq("id", conversa.id);
    if (args.entrada.id === "corrigir_descarga") {
      await responder({ texto: "Sem problema. Me escreve o que foi diferente (por exemplo: \"só coube 4 mil de etanol\" ou \"o resto ficou no Dinnei\")." });
      return saidas;
    }
    const r = await registrarPendente(pendente, ctx.motorista.id);
    const hora = agoraBrasilia().hora;
    if (r.ok && !r.erros.length) await responder({ texto: `✅ Descarga registrada às ${hora}. Obrigado, ${nome}!` });
    else if (r.ok) await responder({ texto: `Registrei parte da descarga às ${hora}, mas ${r.erros.length} produto(s) deram erro. Já avisei a central.` });
    else await responder({ texto: "Não consegui registrar essa descarga. Já avisei a central, que vai resolver com você." });
    if (r.erros.length) {
      await db.from("bot_conversas").update({ estado: "central", aguardando_central_desde: new Date().toISOString() }).eq("id", conversa.id);
      await gravar(conversa.id, { direcao: "saida", autor: "sistema", texto: `Erro ao registrar descarga: ${r.erros.join(" | ")}` });
    }
    return saidas;
  }
  if (args.entrada.tipo === "botao" && !pendente) {
    await responder({ texto: "Essa confirmação já foi usada ou expirou. Me diga de novo em qual posto você descarregou." });
    return saidas;
  }

  // Qualquer outra mensagem cancela a confirmação que estava esperando
  if (pendente) await db.from("bot_conversas").update({ pendente: null }).eq("id", conversa.id);

  if (args.entrada.tipo === "outro") {
    await responder({ texto: `${nome}, ainda não consigo ouvir áudio nem ver fotos. Pode escrever, por favor? Por exemplo: "descarreguei no Via light".` });
    return saidas;
  }

  // Texto livre: a IA entende e propõe
  const { data: hist } = await db.from("bot_mensagens").select("autor, texto").eq("conversa_id", conversa.id).order("criado_em", { ascending: false }).limit(20);
  const historico = (hist ?? []).reverse() as { autor: "motorista" | "bot" | "central" | "sistema"; texto: string }[];
  const postos = await listarPostos();
  const ia = await perguntarIA(historico, ctx, postos, agoraBrasilia().legivel);

  if (ia.falhou) {
    await db.from("bot_conversas").update({ estado: "central", aguardando_central_desde: new Date().toISOString() }).eq("id", conversa.id);
    await responder({ texto: `${nome}, não consegui entender agora. Já passei sua mensagem para a central, que vai responder por aqui.` });
    return saidas;
  }

  const acao = ia.acao;
  if (acao?.tipo === "propor_descarga") {
    const v = validarProposta(acao.itens, ctx, postos);
    if (!v.pendente) {
      await responder({ texto: ia.texto || "Não consegui montar essa descarga. Me diga o posto e os produtos, por favor." });
      return saidas;
    }
    const p: Pendente = { ...v.pendente, observacao: acao.observacao ?? "", criado_em: new Date().toISOString() };
    await db.from("bot_conversas").update({ pendente: p }).eq("id", conversa.id);
    await responder({ texto: `${ia.texto ? `${ia.texto}\n\n` : ""}${resumoPendente(p, ctx, postos)}`, botoes: BOTOES_CONFIRMAR });
    return saidas;
  }
  if (acao?.tipo === "enviar_programacao") {
    ehProgramacao = true;
    if (ia.texto) await responder({ texto: ia.texto });
    await responder({ texto: textoProgramacao(ctx) });
    return saidas;
  }
  if (acao?.tipo === "chamar_central") {
    await db.from("bot_conversas").update({ estado: "central", aguardando_central_desde: new Date().toISOString() }).eq("id", conversa.id);
    await gravar(conversa.id, { direcao: "saida", autor: "sistema", texto: `Bot chamou a central: ${acao.motivo}` });
    await responder({ texto: ia.texto || `Certo, ${nome}. Já chamei a central, que vai te responder por aqui.` });
    return saidas;
  }
  await responder({ texto: ia.texto || "Pode repetir, por favor?" });
  return saidas;
}
