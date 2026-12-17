/**
 * Regras da programação de viagens: conferência dos dados, da capacidade e
 * dos compartimentos, sugestão de distribuição e montagem da mensagem.
 * Usado tanto na tela (para mostrar avisos na hora) quanto no servidor
 * (para impedir a aprovação de uma programação com erro).
 */

export type Tratamento = "" | "baixa" | "destroca" | "devolucao";

export type ItemProg = { chave: string; produto_id: string; volume_l: string; numero_pedido: string };
export type EntregaProg = {
  chave: string;
  posto_nota_id: string;
  descarrega_no_posto_nota: boolean;
  posto_destino_id: string;
  tratamento: Tratamento;
  devolucao_posto_id: string;
  devolucao_pedido_original: string;
  observacao: string;
  itens: ItemProg[];
};
export type BaseProg = { chave: string; base_id: string; horario_previsto: string; entregas: EntregaProg[] };
export type AlocacaoProg = { compartimento_numero: number; capacidade_l: number; item_chave: string; volume_l: number };
export type Programacao = {
  data_retirada: string;
  motorista_id: string;
  caminhao_id: string;
  ordem: string;
  observacoes: string;
  bases: BaseProg[];
  alocacoes: AlocacaoProg[];
};

export type Compartimento = { numero: number; capacidade_l: number };
export type CaminhaoInfo = { id: string; placa: string; capacidade_total_l: number; compartimentos: Compartimento[] };
export type ConfigEmpresa = { multiplo: number; permitirDividido: boolean };
export type Nomes = {
  postos: Record<string, string>;
  bases: Record<string, string>;
  produtos: Record<string, string>;
  motoristas: Record<string, string>;
};

export const NOME_TRATAMENTO: Record<Exclude<Tratamento, "">, string> = {
  baixa: "Dada baixa",
  destroca: "Destrocada futuramente",
  devolucao: "Devolução",
};

const fmt = new Intl.NumberFormat("pt-BR");
export const L = (v: number) => `${fmt.format(v)} L`;

/** "5.000", "5000" ou "5000 L" -> 5000. Vazio ou inválido -> null. */
export function inteiro(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : null;
  const t = v.replace(/\./g, "").replace(/\s/g, "").replace(/l$/i, "");
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
}

let contador = 0;
export function novaChave() {
  contador += 1;
  return `n${Date.now().toString(36)}${contador}`;
}

export function novoItem(): ItemProg {
  return { chave: novaChave(), produto_id: "", volume_l: "", numero_pedido: "" };
}
export function novaEntrega(): EntregaProg {
  return {
    chave: novaChave(),
    posto_nota_id: "",
    descarrega_no_posto_nota: true,
    posto_destino_id: "",
    tratamento: "",
    devolucao_posto_id: "",
    devolucao_pedido_original: "",
    observacao: "",
    itens: [novoItem()],
  };
}
export function novaBase(): BaseProg {
  return { chave: novaChave(), base_id: "", horario_previsto: "", entregas: [novaEntrega()] };
}
export function programacaoVazia(): Programacao {
  return { data_retirada: "", motorista_id: "", caminhao_id: "", ordem: "1", observacoes: "", bases: [novaBase()], alocacoes: [] };
}

/** Se um bloco de base já tem algo preenchido (para pedir confirmação antes de remover). */
export function basePreenchida(b: BaseProg) {
  return (
    !!b.base_id ||
    !!b.horario_previsto ||
    b.entregas.some((e) => !!e.posto_nota_id || e.itens.some((i) => !!i.produto_id || !!i.volume_l || !!i.numero_pedido))
  );
}

export function destinoDaEntrega(e: EntregaProg) {
  return e.descarrega_no_posto_nota ? e.posto_nota_id : e.posto_destino_id;
}

/** Lista plana dos produtos programados, com a identificação de onde estão. */
export type ItemPlano = {
  chave: string;
  produto_id: string;
  volume: number | null;
  numero_pedido: string;
  posto_destino_id: string;
  posto_nota_id: string;
  baseIndice: number;
  rotulo: string;
};
export function itensPlanos(p: Programacao, nomes?: Nomes): ItemPlano[] {
  const lista: ItemPlano[] = [];
  p.bases.forEach((b, bi) =>
    b.entregas.forEach((e) =>
      e.itens.forEach((i) => {
        const destino = destinoDaEntrega(e);
        const produto = nomes?.produtos[i.produto_id] ?? "produto não escolhido";
        const posto = nomes?.postos[destino] ?? "posto não escolhido";
        lista.push({
          chave: i.chave,
          produto_id: i.produto_id,
          volume: inteiro(i.volume_l),
          numero_pedido: i.numero_pedido.trim(),
          posto_destino_id: destino,
          posto_nota_id: e.posto_nota_id,
          baseIndice: bi,
          rotulo: `${produto} → ${posto} (base ${bi + 1})`,
        });
      }),
    ),
  );
  return lista;
}

export type Resultado = { erros: string[]; avisos: string[] };

/** Confere dados obrigatórios, capacidade do caminhão e compartimentos. */
export function validar(p: Programacao, caminhao: CaminhaoInfo | null, config: ConfigEmpresa, nomes?: Nomes): Resultado {
  const erros: string[] = [];
  const avisos: string[] = [];

  // Dados gerais
  if (!p.data_retirada) erros.push("Informe a data da retirada.");
  if (!p.motorista_id) erros.push("Escolha o motorista.");
  if (!p.caminhao_id) erros.push("Escolha o caminhão.");
  if (!inteiro(p.ordem)) erros.push("Informe a ordem da viagem (1, 2, 3...).");
  if (p.bases.length === 0) erros.push("Inclua ao menos uma base de retirada.");

  p.bases.forEach((b, bi) => {
    const nb = `Base ${bi + 1}`;
    if (!b.base_id) erros.push(`${nb}: escolha a base de retirada.`);
    if (!b.horario_previsto) erros.push(`${nb}: informe o horário previsto de entrada/retirada.`);
    if (b.entregas.length === 0) erros.push(`${nb}: inclua ao menos uma entrega.`);
    b.entregas.forEach((e, ei) => {
      const ne = `${nb}, entrega ${ei + 1}`;
      if (!e.posto_nota_id) erros.push(`${ne}: escolha o posto indicado na nota.`);
      if (!e.descarrega_no_posto_nota) {
        if (!e.posto_destino_id) erros.push(`${ne}: escolha o posto que vai receber o produto.`);
        else if (e.posto_destino_id === e.posto_nota_id)
          erros.push(`${ne}: o posto que recebe é o mesmo da nota. Marque "Sim" na pergunta sobre o destino.`);
        if (!e.tratamento) erros.push(`${ne}: escolha o tratamento da diferença (baixa, destroca ou devolução).`);
        if (e.tratamento === "devolucao") {
          if (!e.devolucao_posto_id) erros.push(`${ne}: informe o posto relacionado à devolução.`);
          if (!e.devolucao_pedido_original.trim()) erros.push(`${ne}: informe o número do pedido original da devolução.`);
        }
      }
      if (e.itens.length === 0) erros.push(`${ne}: inclua ao menos um produto.`);
      e.itens.forEach((i, ii) => {
        const ni = `${ne}, produto ${ii + 1}`;
        if (!i.produto_id) erros.push(`${ni}: escolha o produto.`);
        if (!inteiro(i.volume_l)) erros.push(`${ni}: informe o volume em litros (número inteiro).`);
        if (!i.numero_pedido.trim()) erros.push(`${ni}: informe o número do pedido no sistema da base.`);
      });
    });
  });

  if (!caminhao) return { erros, avisos };

  // Capacidade
  const itens = itensPlanos(p, nomes);
  const total = itens.reduce((s, i) => s + (i.volume ?? 0), 0);
  const comps = caminhao.compartimentos;
  const somaComps = comps.reduce((s, c) => s + c.capacidade_l, 0);

  if (comps.length === 0) erros.push(`O caminhão ${caminhao.placa} não tem compartimentos cadastrados.`);
  if (comps.length && somaComps !== caminhao.capacidade_total_l)
    avisos.push(
      `No cadastro do ${caminhao.placa}, a soma dos compartimentos (${L(somaComps)}) é diferente da capacidade total (${L(caminhao.capacidade_total_l)}).`,
    );
  const foraDoMultiplo = comps.filter((c) => config.multiplo > 0 && c.capacidade_l % config.multiplo !== 0);
  if (foraDoMultiplo.length)
    avisos.push(
      `Compartimento(s) ${foraDoMultiplo.map((c) => c.numero).join(", ")} do ${caminhao.placa} fora do múltiplo de ${L(config.multiplo)} configurado.`,
    );
  if (total > caminhao.capacidade_total_l)
    erros.push(`A carga total (${L(total)}) ultrapassa a capacidade do caminhão (${L(caminhao.capacidade_total_l)}) em ${L(total - caminhao.capacidade_total_l)}.`);

  // Compartimentos
  const porComp = new Map<number, AlocacaoProg[]>();
  const validas = p.alocacoes.filter((a) => itens.some((i) => i.chave === a.item_chave) && a.volume_l > 0);
  for (const a of validas) {
    if (!comps.some((c) => c.numero === a.compartimento_numero)) {
      erros.push(`O compartimento ${a.compartimento_numero} não existe no caminhão ${caminhao.placa}.`);
      continue;
    }
    porComp.set(a.compartimento_numero, [...(porComp.get(a.compartimento_numero) ?? []), a]);
  }
  for (const c of comps) {
    const lista = porComp.get(c.numero) ?? [];
    if (!lista.length) continue;
    const soma = lista.reduce((s, a) => s + a.volume_l, 0);
    if (soma > c.capacidade_l)
      erros.push(`Compartimento ${c.numero} (${L(c.capacidade_l)}) recebeu ${L(soma)}: passa ${L(soma - c.capacidade_l)} da capacidade.`);
    const produtos = new Set(lista.map((a) => itens.find((i) => i.chave === a.item_chave)?.produto_id));
    if (produtos.size > 1) {
      const nomesProd = [...produtos].map((id) => (id && nomes?.produtos[id]) || "produto não escolhido").join(" e ");
      erros.push(`Compartimento ${c.numero}: produtos diferentes no mesmo compartimento (${nomesProd}).`);
    }
    if (lista.length > 1) {
      const postos = new Set(lista.map((a) => itens.find((i) => i.chave === a.item_chave)?.posto_destino_id));
      if (postos.size > 1) {
        if (config.permitirDividido) avisos.push(`Compartimento ${c.numero} dividido entre ${postos.size} postos.`);
        else erros.push(`Compartimento ${c.numero} dividido entre postos, o que não é permitido pela configuração da empresa.`);
      }
    }
    if (soma < c.capacidade_l && soma > 0) avisos.push(`Compartimento ${c.numero} parcialmente cheio: ${L(soma)} de ${L(c.capacidade_l)}.`);
  }
  for (const i of itens) {
    if (!i.volume) continue;
    const alocado = validas.filter((a) => a.item_chave === i.chave).reduce((s, a) => s + a.volume_l, 0);
    if (alocado < i.volume) erros.push(`${i.rotulo}: ${L(i.volume - alocado)} ainda sem compartimento.`);
    if (alocado > i.volume) erros.push(`${i.rotulo}: foram colocados ${L(alocado)} nos compartimentos, mas o programado é ${L(i.volume)}.`);
  }

  return { erros: [...new Set(erros)], avisos: [...new Set(avisos)] };
}

// ---------------------------------------------------------------------
// Sugestão de distribuição (nunca inventa: só propõe combinações válidas)
// ---------------------------------------------------------------------
type Pedaco = { chave: string; produto_id: string; volume: number };

function subconjuntos(comps: Compartimento[], aceita: (soma: number, menor: number) => boolean) {
  const res: Compartimento[][] = [];
  const n = comps.length;
  for (let m = 1; m < 1 << n; m++) {
    const sub = comps.filter((_, i) => m & (1 << i));
    const soma = sub.reduce((s, c) => s + c.capacidade_l, 0);
    const menor = Math.min(...sub.map((c) => c.capacidade_l));
    if (aceita(soma, menor)) res.push(sub);
  }
  // menos sobra e menos compartimentos primeiro
  return res.sort(
    (a, b) => a.reduce((s, c) => s + c.capacidade_l, 0) - b.reduce((s, c) => s + c.capacidade_l, 0) || a.length - b.length,
  );
}

/** Procura compartimentos inteiros para cada pedaço; "exato" = sem sobra. */
function buscar(pedacos: Pedaco[], comps: Compartimento[], exato: boolean): Map<string, Compartimento[]> | null {
  const ordenados = [...pedacos].sort((a, b) => b.volume - a.volume);
  let passos = 0;
  function rec(i: number, livres: Compartimento[], acc: Map<string, Compartimento[]>): Map<string, Compartimento[]> | null {
    if (i === ordenados.length) return acc;
    if (++passos > 200000) return null;
    const p = ordenados[i];
    const opcoes = subconjuntos(livres, (soma, menor) => (exato ? soma === p.volume : soma >= p.volume && soma - menor < p.volume));
    for (const sub of opcoes) {
      const resto = livres.filter((c) => !sub.includes(c));
      const r = rec(i + 1, resto, new Map(acc).set(p.chave, sub));
      if (r) return r;
    }
    return null;
  }
  return rec(0, comps, new Map());
}

function encher(volume: number, sub: Compartimento[]) {
  const out: { numero: number; capacidade_l: number; volume: number }[] = [];
  let resta = volume;
  for (const c of [...sub].sort((a, b) => b.capacidade_l - a.capacidade_l)) {
    if (resta <= 0) break;
    const v = Math.min(resta, c.capacidade_l);
    out.push({ numero: c.numero, capacidade_l: c.capacidade_l, volume: v });
    resta -= v;
  }
  return out;
}

export function sugerirDistribuicao(
  p: Programacao,
  caminhao: CaminhaoInfo,
  config: ConfigEmpresa,
): { alocacoes: AlocacaoProg[]; observacao: string } | { problema: string } {
  const itens = itensPlanos(p);
  const pedacos: Pedaco[] = itens.filter((i) => i.volume).map((i) => ({ chave: i.chave, produto_id: i.produto_id, volume: i.volume! }));
  if (itens.some((i) => !i.volume)) return { problema: "Preencha o volume de todos os produtos antes de pedir a sugestão." };
  if (itens.some((i) => !i.produto_id)) return { problema: "Escolha o produto de todas as linhas antes de pedir a sugestão." };
  if (!pedacos.length) return { problema: "Não há produtos com volume para distribuir." };
  const comps = caminhao.compartimentos;
  if (!comps.length) return { problema: `O caminhão ${caminhao.placa} não tem compartimentos cadastrados.` };
  const total = pedacos.reduce((s, x) => s + x.volume, 0);
  const cap = comps.reduce((s, c) => s + c.capacidade_l, 0);
  if (total > cap) return { problema: `A carga (${L(total)}) é maior que a soma dos compartimentos (${L(cap)}). Reduza ${L(total - cap)}.` };

  const montar = (mapa: Map<string, Compartimento[]>, porChave: Pedaco[]) =>
    porChave.flatMap((x) =>
      encher(x.volume, mapa.get(x.chave)!).map((e) => ({ compartimento_numero: e.numero, capacidade_l: e.capacidade_l, item_chave: x.chave, volume_l: e.volume })),
    );

  // 1) cada produto/posto em compartimentos inteiros e cheios
  const exato = buscar(pedacos, comps, true);
  if (exato) return { alocacoes: montar(exato, pedacos), observacao: "Todos os compartimentos usados ficam cheios, um posto por compartimento." };
  // 2) um compartimento parcialmente cheio por linha
  const parcial = buscar(pedacos, comps, false);
  if (parcial) return { alocacoes: montar(parcial, pedacos), observacao: "Há compartimento parcialmente cheio. Confira antes de aprovar." };
  // 3) mesmo produto dividido entre postos no mesmo compartimento
  if (config.permitirDividido) {
    const porProduto = new Map<string, Pedaco[]>();
    for (const x of pedacos) porProduto.set(x.produto_id, [...(porProduto.get(x.produto_id) ?? []), x]);
    const grupos: Pedaco[] = [...porProduto.entries()].map(([produto, lista]) => ({
      chave: produto,
      produto_id: produto,
      volume: lista.reduce((s, x) => s + x.volume, 0),
    }));
    const mapa = buscar(grupos, comps, true) ?? buscar(grupos, comps, false);
    if (mapa) {
      const alocacoes: AlocacaoProg[] = [];
      for (const [produto, lista] of porProduto) {
        const partes = encher(lista.reduce((s, x) => s + x.volume, 0), mapa.get(produto)!);
        let idx = 0;
        let livre = partes[0]?.volume ?? 0;
        for (const x of lista) {
          let resta = x.volume;
          while (resta > 0 && idx < partes.length) {
            const v = Math.min(resta, livre);
            alocacoes.push({ compartimento_numero: partes[idx].numero, capacidade_l: partes[idx].capacidade_l, item_chave: x.chave, volume_l: v });
            resta -= v;
            livre -= v;
            if (livre === 0) {
              idx += 1;
              livre = partes[idx]?.volume ?? 0;
            }
          }
        }
      }
      return { alocacoes, observacao: "Algum compartimento leva o mesmo produto para mais de um posto. Confira antes de aprovar." };
    }
  }
  const produtos = new Set(pedacos.map((x) => x.produto_id)).size;
  return {
    problema:
      `Não encontrei uma distribuição válida para ${pedacos.length} linha(s) e ${produtos} produto(s) nos compartimentos ` +
      `${comps.map((c) => `${c.numero}: ${L(c.capacidade_l)}`).join(", ")}. ` +
      `Cada compartimento só pode levar um produto. Ajuste os volumes ou distribua manualmente.`,
  };
}

// ---------------------------------------------------------------------
// Mensagem para o motorista (somente para copiar e enviar pelo WhatsApp)
// ---------------------------------------------------------------------
function dataBR(d: string) {
  if (!d) return "não informada";
  const [a, m, dia] = d.split("-");
  return `${dia}/${m}/${a}`;
}

/** Data de hoje em Brasília (AAAA-MM-DD). */
function hojeBrasil(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function somarDias(d: string, dias: number) {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + dias);
  return t.toISOString().slice(0, 10);
}

/** "Para amanhã - 18/12/2026", "Para hoje - 17/12/2026" ou "Para 20/12/2026 (domingo)". */
function tituloData(d: string, hoje: string) {
  if (!d) return "Data não informada";
  if (d === hoje) return `Para hoje - ${dataBR(d)}`;
  if (d === somarDias(hoje, 1)) return `Para amanhã - ${dataBR(d)}`;
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return `Para ${dataBR(d)} (${semana})`;
}

/**
 * Mensagem curta para o motorista, no modelo usado no WhatsApp:
 * data, motorista e placa, viagem, horários nas bases e, por posto,
 * "volume produto - pedido". Troca de nota aparece na própria linha.
 */
export function gerarMensagem(p: Programacao, nomes: Nomes, caminhao: CaminhaoInfo | null, hoje: string = hojeBrasil()): string {
  const n = (mapa: Record<string, string>, id: string) => (id && mapa[id]) || "não informado";
  const variasBases = p.bases.length > 1;
  const linhas: string[] = [];

  linhas.push(tituloData(p.data_retirada, hoje));
  const motorista = p.motorista_id && nomes.motoristas[p.motorista_id] ? nomes.motoristas[p.motorista_id] : "não informado";
  linhas.push(`Motorista ${motorista} retira ${caminhao?.placa ?? "placa não informada"}`);
  linhas.push(`Viagem ${inteiro(p.ordem) ?? "não informada"}`);
  for (const b of p.bases) linhas.push(`${b.horario_previsto ? b.horario_previsto.slice(0, 5) : "Horário não informado"} na base ${n(nomes.bases, b.base_id)}`);

  // Agrupa por posto que recebe, na ordem em que aparecem
  const grupos = new Map<string, string[]>();
  p.bases.forEach((b) =>
    b.entregas.forEach((e) => {
      const destino = destinoDaEntrega(e);
      const lista = grupos.get(destino) ?? [];
      const troca = !e.descarrega_no_posto_nota && e.posto_destino_id && e.posto_destino_id !== e.posto_nota_id;
      e.itens.forEach((i) => {
        const v = inteiro(i.volume_l);
        const partes = [`${v ? fmt.format(v) : "volume não informado"} ${n(nomes.produtos, i.produto_id).toLowerCase()}${variasBases ? ` ${n(nomes.bases, b.base_id)}` : ""}`];
        if (troca) partes.push(`Nota do ${n(nomes.postos, e.posto_nota_id)} vai cair no ${n(nomes.postos, e.posto_destino_id)}`);
        partes.push(i.numero_pedido.trim() || "pedido não informado");
        lista.push(partes.join(" - "));
      });
      if (e.observacao.trim()) lista.push(`Obs.: ${e.observacao.trim()}`);
      grupos.set(destino, lista);
    }),
  );
  for (const [posto, lista] of grupos) {
    linhas.push("");
    linhas.push(n(nomes.postos, posto));
    linhas.push(...lista);
  }

  if (p.observacoes.trim()) {
    linhas.push("");
    linhas.push(`Obs.: ${p.observacoes.trim()}`);
  }
  return linhas.join("\n");
}

/** Quando o relatório de descarga passa a ser esperado (2 horas após o horário previsto na base). */
export function inicioRelatorio(data: string | null, horario: string | null): Date | null {
  if (!data || !horario) return null;
  const d = new Date(`${data}T${horario.slice(0, 5)}:00-03:00`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 2 * 60 * 60 * 1000);
}
