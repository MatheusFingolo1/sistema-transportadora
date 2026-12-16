"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  L,
  NOME_TRATAMENTO,
  basePreenchida,
  gerarMensagem,
  inteiro,
  itensPlanos,
  novaBase,
  novaEntrega,
  novoItem,
  sugerirDistribuicao,
  validar,
  type AlocacaoProg,
  type BaseProg,
  type EntregaProg,
  type ItemProg,
  type Nomes,
  type Programacao,
  type Tratamento,
} from "@/lib/programacao";
import type { Opcao, OpcoesProgramacao } from "@/lib/viagens";
import { salvarViagem } from "@/lib/acoes/viagens";
import { CopiarTexto } from "./copiar-texto";
import { Etiqueta, estiloInput } from "./ui";

const MAX_BASES = 10;

function SelecaoSimples({
  rotulo,
  valor,
  opcoes,
  aoMudar,
  obrigatorio,
  vazio = "Escolha...",
  nome,
}: {
  rotulo: string;
  valor: string;
  opcoes: Opcao[];
  aoMudar: (v: string) => void;
  obrigatorio?: boolean;
  vazio?: string;
  nome?: string;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">
        {rotulo}
        {obrigatorio && <span className="text-red-600"> *</span>}
      </span>
      <select aria-label={nome ?? rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} className={estiloInput}>
        <option value="">{vazio}</option>
        {opcoes.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

function Texto({
  rotulo,
  valor,
  aoMudar,
  tipo = "text",
  obrigatorio,
  ajuda,
  ...resto
}: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  tipo?: string;
  obrigatorio?: boolean;
  ajuda?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">
        {rotulo}
        {obrigatorio && <span className="text-red-600"> *</span>}
      </span>
      <input type={tipo} value={valor} onChange={(e) => aoMudar(e.target.value)} className={estiloInput} {...resto} />
      {ajuda && <span className="mt-1 block text-xs text-slate-500">{ajuda}</span>}
    </label>
  );
}

/** Remove da distribuição o que aponta para produtos que não existem mais. */
function semOrfaos(p: Programacao): Programacao {
  const chaves = new Set(p.bases.flatMap((b) => b.entregas.flatMap((e) => e.itens.map((i) => i.chave))));
  return { ...p, alocacoes: p.alocacoes.filter((a) => a.item_chave === "" || chaves.has(a.item_chave)) };
}

export function EditorViagem({
  id,
  status,
  inicial,
  opcoes,
}: {
  id: string | null;
  status: "rascunho" | "aprovada" | null;
  inicial: Programacao;
  opcoes: OpcoesProgramacao;
}) {
  const [prog, setProg] = useState<Programacao>(inicial);
  const [motivo, setMotivo] = useState("");
  const [sugestao, setSugestao] = useState<{ tipo: "ok" | "problema"; texto: string } | null>(null);
  const [resposta, setResposta] = useState<{ erro?: string; erros?: string[]; ok?: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const router = useRouter();

  const nomes: Nomes = useMemo(() => {
    const m = (l: Opcao[]) => Object.fromEntries(l.map((x) => [x.id, x.nome]));
    return { postos: m(opcoes.postos), bases: m(opcoes.bases), produtos: m(opcoes.produtos), motoristas: m(opcoes.motoristas) };
  }, [opcoes]);
  const caminhao = opcoes.caminhoes.find((c) => c.id === prog.caminhao_id) ?? null;
  const conferencia = validar(prog, caminhao, opcoes.config, nomes);
  const mensagem = gerarMensagem(prog, nomes, caminhao);
  const itens = itensPlanos(prog, nomes);
  const totalProgramado = itens.reduce((s, i) => s + (i.volume ?? 0), 0);

  const mudar = (f: (p: Programacao) => Programacao) => {
    setResposta(null);
    setProg((p) => semOrfaos(f(p)));
  };
  const mudarBase = (bi: number, f: (b: BaseProg) => BaseProg) => mudar((p) => ({ ...p, bases: p.bases.map((b, i) => (i === bi ? f(b) : b)) }));
  const mudarEntrega = (bi: number, ei: number, f: (e: EntregaProg) => EntregaProg) =>
    mudarBase(bi, (b) => ({ ...b, entregas: b.entregas.map((e, i) => (i === ei ? f(e) : e)) }));
  const mudarItem = (bi: number, ei: number, ii: number, f: (i: ItemProg) => ItemProg) =>
    mudarEntrega(bi, ei, (e) => ({ ...e, itens: e.itens.map((x, i) => (i === ii ? f(x) : x)) }));

  function definirQuantidadeBases(n: number) {
    if (!Number.isInteger(n) || n < 1 || n > MAX_BASES) return;
    const atual = prog.bases.length;
    if (n > atual) {
      mudar((p) => ({ ...p, bases: [...p.bases, ...Array.from({ length: n - atual }, novaBase)] }));
    } else if (n < atual) {
      const removidas = prog.bases.slice(n);
      const preenchidas = removidas.map((b, i) => (basePreenchida(b) ? n + i + 1 : null)).filter(Boolean);
      if (
        preenchidas.length &&
        !window.confirm(`A(s) base(s) ${preenchidas.join(", ")} já tem dados preenchidos. Remover mesmo assim? Os dados dessa(s) base(s) serão descartados.`)
      )
        return;
      mudar((p) => ({ ...p, bases: p.bases.slice(0, n) }));
    }
  }

  function removerBase(bi: number) {
    const b = prog.bases[bi];
    if (prog.bases.length === 1) return;
    if (basePreenchida(b) && !window.confirm(`A base ${bi + 1} já tem dados preenchidos. Remover mesmo assim?`)) return;
    mudar((p) => ({ ...p, bases: p.bases.filter((_, i) => i !== bi) }));
  }

  function removerEntrega(bi: number, ei: number) {
    const e = prog.bases[bi].entregas[ei];
    const preenchida = !!e.posto_nota_id || e.itens.some((i) => i.produto_id || i.volume_l || i.numero_pedido);
    if (preenchida && !window.confirm(`Remover a entrega ${ei + 1} da base ${bi + 1}? Os produtos dela serão descartados.`)) return;
    mudarBase(bi, (b) => ({ ...b, entregas: b.entregas.filter((_, i) => i !== ei) }));
  }

  function removerItem(bi: number, ei: number, ii: number) {
    const i = prog.bases[bi].entregas[ei].itens[ii];
    if ((i.produto_id || i.volume_l || i.numero_pedido) && !window.confirm("Remover esta linha de produto?")) return;
    mudarEntrega(bi, ei, (e) => ({ ...e, itens: e.itens.filter((_, k) => k !== ii) }));
  }

  // Distribuição pelos compartimentos
  const mudarAlocacoes = (f: (a: AlocacaoProg[]) => AlocacaoProg[]) => mudar((p) => ({ ...p, alocacoes: f(p.alocacoes) }));

  function sugerir() {
    if (!caminhao) return;
    if (prog.alocacoes.length && !window.confirm("Substituir a distribuição atual pela sugestão?")) return;
    const r = sugerirDistribuicao(prog, caminhao, opcoes.config);
    if ("problema" in r) setSugestao({ tipo: "problema", texto: r.problema });
    else {
      setSugestao({ tipo: "ok", texto: `Sugestão aplicada. ${r.observacao} Você pode ajustar abaixo.` });
      mudarAlocacoes(() => r.alocacoes);
    }
  }

  function salvar(aprovar: boolean) {
    setResposta(null);
    iniciar(async () => {
      const r = await salvarViagem(id, prog, aprovar, motivo || null);
      setResposta(r);
      if (r.id && !r.erro) {
        if (!id || aprovar || status === "aprovada") router.push(`/viagens/${r.id}`);
        else router.refresh();
      }
    });
  }

  const aprovada = status === "aprovada";

  return (
    <div className="space-y-6">
      {/* 1. Dados gerais */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-slate-800">1. Dados gerais da viagem</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Texto rotulo="Data da retirada" tipo="date" valor={prog.data_retirada} aoMudar={(v) => mudar((p) => ({ ...p, data_retirada: v }))} obrigatorio />
          <SelecaoSimples rotulo="Motorista" valor={prog.motorista_id} opcoes={opcoes.motoristas} aoMudar={(v) => mudar((p) => ({ ...p, motorista_id: v }))} obrigatorio />
          <SelecaoSimples
            rotulo="Caminhão e placa"
            valor={prog.caminhao_id}
            opcoes={opcoes.caminhoes.map((c) => ({ id: c.id, nome: `${c.placa} (${L(c.capacidade_total_l)})` }))}
            aoMudar={(v) => {
              if (prog.alocacoes.length && v !== prog.caminhao_id && !window.confirm("Trocar o caminhão apaga a distribuição pelos compartimentos. Continuar?")) return;
              setSugestao(null);
              mudar((p) => ({ ...p, caminhao_id: v, alocacoes: v === p.caminhao_id ? p.alocacoes : [] }));
            }}
            obrigatorio
          />
          <Texto
            rotulo="Ordem da viagem"
            valor={prog.ordem}
            aoMudar={(v) => mudar((p) => ({ ...p, ordem: v }))}
            inputMode="numeric"
            obrigatorio
            ajuda="1 = primeira viagem do motorista no dia, 2 = segunda..."
          />
        </div>
        <label className="mt-4 block">
          <span className="text-sm font-medium text-slate-700">Observações gerais</span>
          <textarea value={prog.observacoes} onChange={(e) => mudar((p) => ({ ...p, observacoes: e.target.value }))} rows={2} className={estiloInput} />
        </label>
      </section>

      {/* 2. Bases, postos e produtos */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-800">2. Bases de retirada, postos e produtos</h2>
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">Quantidade de bases</span>
            <button type="button" aria-label="Diminuir bases" onClick={() => definirQuantidadeBases(prog.bases.length - 1)} className="rounded border border-slate-300 px-2 py-1">
              −
            </button>
            <input
              aria-label="Quantidade de bases"
              type="number"
              min={1}
              max={MAX_BASES}
              value={prog.bases.length}
              onChange={(e) => definirQuantidadeBases(Number(e.target.value))}
              className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center"
            />
            <button type="button" aria-label="Aumentar bases" onClick={() => definirQuantidadeBases(prog.bases.length + 1)} className="rounded border border-slate-300 px-2 py-1">
              +
            </button>
          </label>
        </div>

        <div className="space-y-5">
          {prog.bases.map((b, bi) => (
            <fieldset key={b.chave} className="rounded-lg border-2 border-blue-200 bg-blue-50/40 p-4" data-bloco-base={bi + 1}>
              <legend className="px-2 text-sm font-bold text-blue-900">Base {bi + 1}</legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <SelecaoSimples
                  rotulo="Base de retirada"
                  nome={`Base de retirada ${bi + 1}`}
                  valor={b.base_id}
                  opcoes={opcoes.bases}
                  aoMudar={(v) => mudarBase(bi, (x) => ({ ...x, base_id: v }))}
                  obrigatorio
                />
                <Texto
                  rotulo="Horário previsto de entrada/retirada"
                  tipo="time"
                  valor={b.horario_previsto}
                  aoMudar={(v) => mudarBase(bi, (x) => ({ ...x, horario_previsto: v }))}
                  obrigatorio
                  aria-label={`Horário previsto ${bi + 1}`}
                />
                <div className="flex items-end justify-end">
                  {prog.bases.length > 1 && (
                    <button type="button" onClick={() => removerBase(bi)} className="text-sm text-red-700 hover:underline">
                      Remover esta base
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-4">
                {b.entregas.map((e, ei) => (
                  <div key={e.chave} className="rounded-md border border-slate-300 bg-white p-4" data-entrega={`${bi + 1}.${ei + 1}`}>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-800">
                        Entrega {ei + 1} da base {bi + 1}
                      </h3>
                      {b.entregas.length > 1 && (
                        <button type="button" onClick={() => removerEntrega(bi, ei)} className="text-xs text-red-700 hover:underline">
                          Remover entrega
                        </button>
                      )}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <SelecaoSimples
                        rotulo="Posto indicado na nota"
                        nome={`Posto da nota ${bi + 1}.${ei + 1}`}
                        valor={e.posto_nota_id}
                        opcoes={opcoes.postos}
                        aoMudar={(v) => mudarEntrega(bi, ei, (x) => ({ ...x, posto_nota_id: v }))}
                        obrigatorio
                      />
                      <div>
                        <span className="text-sm font-medium text-slate-700">O produto será descarregado no posto indicado na nota?</span>
                        <div className="mt-2 flex gap-4 text-sm">
                          <label className="flex items-center gap-1">
                            <input
                              type="radio"
                              name={`descarrega-${e.chave}`}
                              checked={e.descarrega_no_posto_nota}
                              onChange={() => mudarEntrega(bi, ei, (x) => ({ ...x, descarrega_no_posto_nota: true }))}
                            />
                            Sim
                          </label>
                          <label className="flex items-center gap-1">
                            <input
                              type="radio"
                              name={`descarrega-${e.chave}`}
                              checked={!e.descarrega_no_posto_nota}
                              onChange={() => mudarEntrega(bi, ei, (x) => ({ ...x, descarrega_no_posto_nota: false }))}
                            />
                            Não
                          </label>
                        </div>
                      </div>
                      {!e.descarrega_no_posto_nota && (
                        <>
                          <SelecaoSimples
                            rotulo="Posto que receberá o produto"
                            nome={`Posto que recebe ${bi + 1}.${ei + 1}`}
                            valor={e.posto_destino_id}
                            opcoes={opcoes.postos.filter((p) => p.id !== e.posto_nota_id)}
                            aoMudar={(v) => mudarEntrega(bi, ei, (x) => ({ ...x, posto_destino_id: v }))}
                            obrigatorio
                          />
                          <label className="block">
                            <span className="text-sm font-medium text-slate-700">
                              Tratamento da diferença <span className="text-red-600">*</span>
                            </span>
                            <select
                              aria-label={`Tratamento ${bi + 1}.${ei + 1}`}
                              value={e.tratamento}
                              onChange={(ev) => mudarEntrega(bi, ei, (x) => ({ ...x, tratamento: ev.target.value as Tratamento }))}
                              className={estiloInput}
                            >
                              <option value="">Escolha...</option>
                              {Object.entries(NOME_TRATAMENTO).map(([v, t]) => (
                                <option key={v} value={v}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </label>
                          {e.tratamento === "devolucao" && (
                            <>
                              <SelecaoSimples
                                rotulo="Posto relacionado à devolução"
                                nome={`Posto da devolução ${bi + 1}.${ei + 1}`}
                                valor={e.devolucao_posto_id}
                                opcoes={opcoes.postos}
                                aoMudar={(v) => mudarEntrega(bi, ei, (x) => ({ ...x, devolucao_posto_id: v }))}
                                obrigatorio
                              />
                              <Texto
                                rotulo="Número do pedido original"
                                valor={e.devolucao_pedido_original}
                                aoMudar={(v) => mudarEntrega(bi, ei, (x) => ({ ...x, devolucao_pedido_original: v }))}
                                obrigatorio
                                aria-label={`Pedido original ${bi + 1}.${ei + 1}`}
                              />
                            </>
                          )}
                        </>
                      )}
                    </div>

                    <div className="mt-4 overflow-x-auto">
                      <table className="min-w-full text-sm">
                        <thead>
                          <tr className="text-left text-slate-600">
                            <th className="py-1 pr-2 font-medium">Produto *</th>
                            <th className="py-1 pr-2 font-medium">Volume (litros) *</th>
                            <th className="py-1 pr-2 font-medium">Nº do pedido na base *</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {e.itens.map((i, ii) => (
                            <tr key={i.chave}>
                              <td className="py-1 pr-2">
                                <select
                                  aria-label={`Produto ${bi + 1}.${ei + 1}.${ii + 1}`}
                                  value={i.produto_id}
                                  onChange={(ev) => mudarItem(bi, ei, ii, (x) => ({ ...x, produto_id: ev.target.value }))}
                                  className={`${estiloInput} mt-0 min-w-44`}
                                >
                                  <option value="">Escolha...</option>
                                  {opcoes.produtos.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.nome}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-1 pr-2">
                                <input
                                  aria-label={`Volume ${bi + 1}.${ei + 1}.${ii + 1}`}
                                  value={i.volume_l}
                                  inputMode="numeric"
                                  placeholder="ex.: 5000"
                                  onChange={(ev) => mudarItem(bi, ei, ii, (x) => ({ ...x, volume_l: ev.target.value }))}
                                  className={`${estiloInput} mt-0 w-32`}
                                />
                              </td>
                              <td className="py-1 pr-2">
                                <input
                                  aria-label={`Pedido ${bi + 1}.${ei + 1}.${ii + 1}`}
                                  value={i.numero_pedido}
                                  onChange={(ev) => mudarItem(bi, ei, ii, (x) => ({ ...x, numero_pedido: ev.target.value }))}
                                  className={`${estiloInput} mt-0 w-40`}
                                />
                              </td>
                              <td className="py-1">
                                {e.itens.length > 1 && (
                                  <button type="button" title="Remover produto" onClick={() => removerItem(bi, ei, ii)} className="px-2 text-red-600">
                                    ×
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <button
                        type="button"
                        onClick={() => mudarEntrega(bi, ei, (x) => ({ ...x, itens: [...x.itens, novoItem()] }))}
                        className="mt-2 text-sm text-blue-700 hover:underline"
                      >
                        + adicionar produto
                      </button>
                    </div>
                    <label className="mt-3 block">
                      <span className="text-xs font-medium text-slate-600">Observação desta entrega</span>
                      <input
                        value={e.observacao}
                        onChange={(ev) => mudarEntrega(bi, ei, (x) => ({ ...x, observacao: ev.target.value }))}
                        className={`${estiloInput} mt-0.5`}
                      />
                    </label>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => mudarBase(bi, (x) => ({ ...x, entregas: [...x.entregas, novaEntrega()] }))}
                  className="rounded-md border border-blue-300 bg-white px-3 py-1.5 text-sm text-blue-800 hover:bg-blue-50"
                >
                  + adicionar posto nesta base
                </button>
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      {/* 3. Compartimentos */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-800">3. Distribuição pelos compartimentos</h2>
          {caminhao && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={sugerir} className="rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-900">
                Sugerir distribuição
              </button>
              <button
                type="button"
                onClick={() => {
                  if (prog.alocacoes.length && !window.confirm("Limpar toda a distribuição?")) return;
                  setSugestao(null);
                  mudarAlocacoes(() => []);
                }}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                Limpar distribuição
              </button>
            </div>
          )}
        </div>
        {!caminhao ? (
          <p className="text-sm italic text-slate-500">Escolha o caminhão para ver os compartimentos.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-700">
              Caminhão <strong>{caminhao.placa}</strong>: capacidade total <strong>{L(caminhao.capacidade_total_l)}</strong>, {caminhao.compartimentos.length}{" "}
              compartimento(s). Carga programada: <strong>{L(totalProgramado)}</strong>{" "}
              {totalProgramado > caminhao.capacidade_total_l ? (
                <Etiqueta tipo="alerta">passa {L(totalProgramado - caminhao.capacidade_total_l)} da capacidade</Etiqueta>
              ) : (
                <Etiqueta tipo="calculado">livre: {L(caminhao.capacidade_total_l - totalProgramado)}</Etiqueta>
              )}{" "}
              <Link href={`/informacoes/caminhoes/${caminhao.id}`} target="_blank" className="text-blue-700 hover:underline">
                alterar compartimentos do caminhão
              </Link>
            </p>
            {sugestao && (
              <p
                className={`mb-3 rounded-md p-3 text-sm ring-1 ${sugestao.tipo === "ok" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-red-50 text-red-800 ring-red-200"}`}
              >
                {sugestao.texto}
              </p>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              {caminhao.compartimentos.map((c) => {
                const lista = prog.alocacoes.map((a, idx) => ({ a, idx })).filter(({ a }) => a.compartimento_numero === c.numero);
                const soma = lista.reduce((s, { a }) => s + (a.volume_l || 0), 0);
                const pct = Math.min(100, Math.round((soma / c.capacidade_l) * 100));
                const excedeu = soma > c.capacidade_l;
                return (
                  <div key={c.numero} className="rounded-md border border-slate-300 p-3" data-compartimento={c.numero}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <strong>
                        Compartimento {c.numero} ({L(c.capacidade_l)})
                      </strong>
                      <span className={excedeu ? "font-semibold text-red-700" : "text-slate-600"}>
                        {L(soma)} / {L(c.capacidade_l)}
                      </span>
                    </div>
                    <div className="mb-2 h-2 rounded bg-slate-200">
                      <div className={`h-2 rounded ${excedeu ? "bg-red-600" : soma === c.capacidade_l ? "bg-emerald-600" : "bg-blue-500"}`} style={{ width: `${pct}%` }} />
                    </div>
                    {lista.map(({ a, idx }) => (
                      <div key={idx} className="mb-1 flex gap-1">
                        <select
                          aria-label={`Produto do compartimento ${c.numero}`}
                          value={a.item_chave}
                          onChange={(e) => mudarAlocacoes((l) => l.map((x, k) => (k === idx ? { ...x, item_chave: e.target.value } : x)))}
                          className={`${estiloInput} mt-0 flex-1`}
                        >
                          <option value="">Escolha o produto/posto...</option>
                          {itens.map((i) => (
                            <option key={i.chave} value={i.chave}>
                              {i.rotulo}
                              {i.volume ? ` · ${L(i.volume)}` : ""}
                            </option>
                          ))}
                        </select>
                        <input
                          aria-label={`Volume no compartimento ${c.numero}`}
                          value={a.volume_l || ""}
                          inputMode="numeric"
                          onChange={(e) => mudarAlocacoes((l) => l.map((x, k) => (k === idx ? { ...x, volume_l: inteiro(e.target.value) ?? 0 } : x)))}
                          className={`${estiloInput} mt-0 w-24`}
                        />
                        <button type="button" title="Remover" onClick={() => mudarAlocacoes((l) => l.filter((_, k) => k !== idx))} className="px-1 text-red-600">
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        mudarAlocacoes((l) => [...l, { compartimento_numero: c.numero, capacidade_l: c.capacidade_l, item_chave: "", volume_l: Math.max(0, c.capacidade_l - soma) }])
                      }
                      className="text-xs text-blue-700 hover:underline"
                    >
                      + colocar produto neste compartimento
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* 4. Conferência */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm" aria-label="Conferência">
        <h2 className="mb-3 text-lg font-semibold text-slate-800">4. Conferência</h2>
        {conferencia.erros.length === 0 ? (
          <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">Tudo certo: nenhum erro impede a aprovação.</p>
        ) : (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            <p className="mb-1 font-semibold">Erros que impedem a aprovação ({conferencia.erros.length}):</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {conferencia.erros.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {conferencia.avisos.length > 0 && (
          <div className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <p className="mb-1 font-semibold">Avisos (não impedem a aprovação):</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {conferencia.avisos.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 5. Mensagem e aprovação */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold text-slate-800">5. Prévia da mensagem para o motorista</h2>
        <p className="mb-2 text-sm text-slate-600">A mensagem não é enviada pelo sistema: copie e envie pelo WhatsApp.</p>
        <pre aria-label="Prévia da mensagem" className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-4 font-sans text-sm text-slate-800 ring-1 ring-slate-200">
          {mensagem}
        </pre>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <CopiarTexto texto={mensagem} rotulo="Copiar mensagem" />
          {aprovada && (
            <label className="block min-w-72 flex-1">
              <span className="text-sm font-medium text-slate-700">
                Motivo da alteração <span className="text-red-600">*</span>
              </span>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className={estiloInput} />
            </label>
          )}
          {!aprovada && (
            <button
              type="button"
              disabled={salvando}
              onClick={() => salvar(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              Salvar rascunho
            </button>
          )}
          <button
            type="button"
            disabled={salvando || conferencia.erros.length > 0}
            title={conferencia.erros.length ? "Resolva os erros da conferência para aprovar." : undefined}
            onClick={() => salvar(true)}
            className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {salvando ? "Aguarde..." : aprovada ? "Salvar alterações (continua aprovada)" : "Aprovar programação"}
          </button>
        </div>
        {resposta?.erro && (
          <div className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            <p>{resposta.erro}</p>
            {resposta.erros && (
              <ul className="mt-1 list-disc pl-5">
                {resposta.erros.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {resposta?.ok && <p className="mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">{resposta.ok}</p>}
        <p className="mt-3 text-xs text-slate-500">
          Aprovar não significa que o produto foi retirado, descarregado ou conciliado. Depois da aprovação, a viagem aparece para o motorista e para os escritórios dos postos envolvidos.
        </p>
      </section>
    </div>
  );
}
