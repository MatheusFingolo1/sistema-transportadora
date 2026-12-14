"use client";

import { useState } from "react";
import { salvarCaminhao } from "@/lib/acoes/caminhoes";
import { Formulario } from "./formulario";
import { AreaTexto, Campo, Etiqueta, estiloInput } from "./ui";

type Caminhao = {
  placa?: string;
  capacidade_total_l?: number;
  marca?: string | null;
  modelo?: string | null;
  ano?: number | null;
  observacoes?: string | null;
  ativo?: boolean;
};

const n = (s: string) => Number(s.replace(/\./g, "")) || 0;

export function FormCaminhao({ id, caminhao = {}, compartimentos = [] }: { id: string | null; caminhao?: Caminhao; compartimentos?: number[] }) {
  const [total, setTotal] = useState(String(caminhao.capacidade_total_l ?? ""));
  const [comps, setComps] = useState<string[]>(compartimentos.length ? compartimentos.map(String) : [""]);
  const soma = comps.reduce((a, c) => a + n(c), 0);
  const diferenca = n(total) - soma;

  return (
    <Formulario acao={salvarCaminhao.bind(null, id)}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo rotulo="Placa" nome="placa" padrao={caminhao.placa} obrigatorio placeholder="ABC1D23" maxLength={8} />
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Capacidade total (litros) <span className="text-red-600">*</span></span>
          <input name="capacidade_total_l" value={total} onChange={(e) => setTotal(e.target.value)} required inputMode="numeric" className={estiloInput} />
        </label>
        <Campo rotulo="Ano" nome="ano" padrao={caminhao.ano} inputMode="numeric" maxLength={4} />
        <Campo rotulo="Marca" nome="marca" padrao={caminhao.marca} />
        <Campo rotulo="Modelo" nome="modelo" padrao={caminhao.modelo} />
      </div>

      <fieldset className="rounded-md border border-slate-200 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-700">Compartimentos (litros)</legend>
        <div className="flex flex-wrap gap-3">
          {comps.map((c, i) => (
            <div key={i} className="w-32">
              <span className="text-xs text-slate-500">Compartimento {i + 1}</span>
              <div className="flex gap-1">
                <input
                  name="compartimento"
                  value={c}
                  inputMode="numeric"
                  onChange={(e) => setComps(comps.map((x, j) => (j === i ? e.target.value : x)))}
                  className={`${estiloInput} mt-0`}
                />
                <button type="button" title="Remover" onClick={() => setComps(comps.filter((_, j) => j !== i))} className="px-1 text-red-600">
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setComps([...comps, ""])} className="mt-3 text-sm text-blue-700 hover:underline">
          + adicionar compartimento
        </button>
        <p className="mt-3 text-sm">
          Soma dos compartimentos: <strong>{soma.toLocaleString("pt-BR")} L</strong>{" "}
          {n(total) > 0 &&
            (diferenca === 0 ? (
              <Etiqueta tipo="real">confere com a capacidade total</Etiqueta>
            ) : (
              <Etiqueta tipo="alerta">
                diferença de {Math.abs(diferenca).toLocaleString("pt-BR")} L ({diferenca > 0 ? "faltam" : "sobram"}) — será marcado para revisão
              </Etiqueta>
            ))}
        </p>
      </fieldset>

      <AreaTexto rotulo="Observações" nome="observacoes" padrao={caminhao.observacoes} />
      {id && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="ativo" defaultChecked={caminhao.ativo !== false} /> Caminhão ativo
          </label>
          <Campo rotulo="Motivo da alteração" nome="motivo_alteracao" ajuda="Fica registrado no histórico." />
        </div>
      )}
    </Formulario>
  );
}
