"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { registrarDescarga } from "@/lib/acoes/descargas";
import { L, inteiro } from "@/lib/programacao";
import type { Opcao } from "@/lib/viagens";
import { estiloInput } from "./ui";

type Linha = { posto_id: string; volume: string };

function agoraLocal() {
  const d = new Date(Date.now() - 3 * 60 * 60 * 1000); // horário de Brasília (UTC-3)
  return d.toISOString().slice(0, 16);
}

export function FormDescarga({
  itemId,
  programado,
  bases,
  postos,
  produtos,
}: {
  itemId: string;
  programado: { base_id: string; posto_nota_id: string; posto_destino_id: string; produto_id: string; volume_l: number | null; compartimentos: string };
  bases: Opcao[];
  postos: Opcao[];
  produtos: Opcao[];
}) {
  const [base, setBase] = useState(programado.base_id);
  const [postoNota, setPostoNota] = useState(programado.posto_nota_id);
  const [produto, setProduto] = useState(programado.produto_id);
  const [parcial, setParcial] = useState<boolean | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([{ posto_id: programado.posto_destino_id, volume: "" }]);
  const [compartimentos, setCompartimentos] = useState("");
  const [dataHora, setDataHora] = useState("");
  const [ocorrencias, setOcorrencias] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const router = useRouter();

  const nome = (l: Opcao[], id: string) => l.find((x) => x.id === id)?.nome ?? "não informado";
  const total = linhas.reduce((s, l) => s + (inteiro(l.volume) ?? 0), 0);
  const outroPosto = linhas.some((l) => l.posto_id && l.posto_id !== postoNota);
  const exigeManifestacao = parcial === true || outroPosto;

  const diferencas: string[] = [];
  if (base && base !== programado.base_id) diferencas.push(`Base diferente da programada (${nome(bases, programado.base_id)}).`);
  if (postoNota && postoNota !== programado.posto_nota_id) diferencas.push(`Posto da nota diferente do programado (${nome(postos, programado.posto_nota_id)}).`);
  if (produto && produto !== programado.produto_id) diferencas.push(`Produto diferente do programado (${nome(produtos, programado.produto_id)}).`);
  if (programado.volume_l && total > 0 && total !== programado.volume_l)
    diferencas.push(`Volume descarregado (${L(total)}) diferente do programado (${L(programado.volume_l)}).`);
  const destinosInformados = linhas.filter((l) => l.posto_id).map((l) => l.posto_id);
  if (destinosInformados.some((p) => p !== programado.posto_destino_id))
    diferencas.push(`Descarga em posto diferente do programado (${nome(postos, programado.posto_destino_id)}).`);

  function enviar() {
    setErro(null);
    if (parcial === null) return setErro("Informe se a descarga foi completa ou parcial.");
    if (!dataHora) return setErro("Informe a data e o horário em que concluiu a descarga.");
    iniciar(async () => {
      const r = await registrarDescarga({
        item_id: itemId,
        base_efetiva_id: base,
        posto_nota_id: postoNota,
        produto_id: produto,
        parcial,
        compartimentos,
        data_hora_local: dataHora,
        ocorrencias,
        destinos: linhas.map((l) => ({ posto_id: l.posto_id, volume_l: inteiro(l.volume) })),
      });
      if (r.erro) return setErro(r.erro);
      router.push(`/descargas/${r.id}?novo=1`);
    });
  }

  const sel = (rotulo: string, valor: string, set: (v: string) => void, lista: Opcao[]) => (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">
        {rotulo} <span className="text-red-600">*</span>
      </span>
      <select aria-label={rotulo} value={valor} onChange={(e) => set(e.target.value)} className={estiloInput}>
        <option value="">Escolha...</option>
        {lista.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        {sel("Base de origem efetiva", base, setBase, bases)}
        {sel("Posto indicado na nota", postoNota, setPostoNota, postos)}
        {sel("Produto descarregado", produto, setProduto, produtos)}
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-slate-700">
          A descarga foi completa ou parcial? <span className="text-red-600">*</span>
        </legend>
        <div className="mt-2 flex gap-6 text-sm">
          <label className="flex items-center gap-1">
            <input type="radio" name="parcial" checked={parcial === false} onChange={() => setParcial(false)} /> Completa
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" name="parcial" checked={parcial === true} onChange={() => setParcial(true)} /> Parcial
          </label>
        </div>
      </fieldset>

      <fieldset className="rounded-md border border-slate-300 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-800">Onde descarregou e quantos litros em cada posto</legend>
        {linhas.map((l, i) => (
          <div key={i} className="mb-2 flex flex-wrap gap-2">
            <select
              aria-label={`Posto que recebeu ${i + 1}`}
              value={l.posto_id}
              onChange={(e) => setLinhas(linhas.map((x, k) => (k === i ? { ...x, posto_id: e.target.value } : x)))}
              className={`${estiloInput} mt-0 min-w-56 flex-1`}
            >
              <option value="">Escolha o posto...</option>
              {postos.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
            </select>
            <input
              aria-label={`Litros descarregados ${i + 1}`}
              value={l.volume}
              placeholder="litros"
              inputMode="numeric"
              onChange={(e) => setLinhas(linhas.map((x, k) => (k === i ? { ...x, volume: e.target.value } : x)))}
              className={`${estiloInput} mt-0 w-32`}
            />
            {linhas.length > 1 && (
              <button type="button" onClick={() => setLinhas(linhas.filter((_, k) => k !== i))} className="px-2 text-red-600" title="Remover">
                ×
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => setLinhas([...linhas, { posto_id: "", volume: "" }])} className="text-sm text-blue-700 hover:underline">
          + descarreguei também em outro posto
        </button>
        <p className="mt-2 text-sm text-slate-700">
          Total informado: <strong>{L(total)}</strong>
          {programado.volume_l ? ` (programado: ${L(programado.volume_l)})` : ""}
        </p>
      </fieldset>

      {exigeManifestacao && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Descarga parcial ou em posto diferente da nota: informe os litros entregues em cada posto. O escritório do posto indicado na nota terá que se manifestar antes da conciliação.
        </p>
      )}
      {diferencas.length > 0 && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
          <p className="font-semibold">Diferenças em relação à programação (serão destacadas para o escritório):</p>
          <ul className="list-disc pl-5">
            {diferencas.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Compartimento(s) utilizado(s)</span>
          <input value={compartimentos} onChange={(e) => setCompartimentos(e.target.value)} placeholder="ex.: 2 e 3" className={estiloInput} />
          {programado.compartimentos && <span className="mt-1 block text-xs text-slate-500">Programado: {programado.compartimentos}</span>}
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">
            Data e horário em que concluiu a descarga <span className="text-red-600">*</span>
          </span>
          <div className="flex gap-2">
            <input aria-label="Data e horário da descarga" type="datetime-local" value={dataHora} onChange={(e) => setDataHora(e.target.value)} className={estiloInput} />
            <button type="button" onClick={() => setDataHora(agoraLocal())} className="mt-1 rounded-md border border-slate-300 px-3 text-sm">
              Agora
            </button>
          </div>
        </label>
      </div>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Ocorrências, mudanças e observações</span>
        <textarea value={ocorrencias} onChange={(e) => setOcorrencias(e.target.value)} rows={3} className={estiloInput} />
      </label>

      {erro && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">{erro}</p>}
      <button type="button" onClick={enviar} disabled={enviando} className="rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
        {enviando ? "Enviando..." : "Enviar relatório"}
      </button>
      <p className="text-xs text-slate-500">Depois de enviar, você poderá anexar a foto da nota fiscal.</p>
    </div>
  );
}
