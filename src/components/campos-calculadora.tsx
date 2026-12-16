"use client";

import { useState } from "react";

type TanqueCalc = { id: string; numero: number; produto_id: string; capacidade_l: number; volume: number | null };
type ProdutoCalc = { id: string; nome: string; venda: number | null; chegada: number | null };

const fmt = new Intl.NumberFormat("pt-BR");
const lit = (v: number) => `${fmt.format(v)} L`;
/** "13.000" ou "13000" -> 13000; vazio -> null */
function ler(v: string) {
  const t = v.replace(/\./g, "").replace(/\s/g, "").replace(/l$/i, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n) : null;
}
const estiloInput = "mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600";

/** Campos da calculadora de pedido, com as contas atualizadas na hora. */
export function CamposCalculadora({ tanques, produtos }: { tanques: TanqueCalc[]; produtos: ProdutoCalc[] }) {
  const [vol, setVol] = useState<Record<string, string>>(() => Object.fromEntries(tanques.map((t) => [t.id, t.volume === null ? "" : String(t.volume)])));
  const [venda, setVenda] = useState<Record<string, string>>(() => Object.fromEntries(produtos.map((p) => [p.id, p.venda === null ? "" : String(p.venda)])));
  const [chegada, setChegada] = useState<Record<string, string>>(() => Object.fromEntries(produtos.map((p) => [p.id, p.chegada === null ? "" : String(p.chegada)])));

  const linhas = produtos.map((p) => {
    const tq = tanques.filter((t) => t.produto_id === p.id);
    const capacidade = tq.reduce((s, t) => s + t.capacidade_l, 0);
    const preenchido = tq.every((t) => ler(vol[t.id] ?? "") !== null);
    const estoque = tq.reduce((s, t) => s + (ler(vol[t.id] ?? "") ?? 0), 0);
    const v = ler(venda[p.id] ?? "") ?? 0;
    const c = ler(chegada[p.id] ?? "") ?? 0;
    const depois = estoque - v + c;
    return { p, tq, capacidade, preenchido, estoque, cabe: capacidade - estoque, depois, cabeDepois: capacidade - depois };
  });

  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-2 font-semibold text-slate-800">Estoque dos tanques às 00:00</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tanques.map((t) => {
            const v = ler(vol[t.id] ?? "");
            const passou = v !== null && v > t.capacidade_l;
            return (
              <label key={t.id} className={`block rounded-md border p-3 ${passou ? "border-red-400 bg-red-50" : "border-slate-200"}`}>
                <span className="text-sm font-semibold text-slate-800">
                  Tanque {t.numero}: {produtos.find((p) => p.id === t.produto_id)?.nome ?? "produto"}
                </span>
                <span className="block text-xs text-slate-500">Capacidade: {lit(t.capacidade_l)}</span>
                <input
                  name={`tanque_${t.id}`}
                  aria-label={`Tanque ${t.numero}`}
                  inputMode="numeric"
                  required
                  placeholder="litros"
                  value={vol[t.id] ?? ""}
                  onChange={(e) => setVol({ ...vol, [t.id]: e.target.value })}
                  className={estiloInput}
                />
                <span className={`mt-1 block text-xs ${passou ? "font-semibold text-red-700" : "text-slate-600"}`}>
                  {v === null ? "Livre: —" : passou ? `Passa da capacidade em ${lit(v - t.capacidade_l)}` : `Livre: ${lit(t.capacidade_l - v)}`}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="mb-2 font-semibold text-slate-800">Previsão por produto</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm" data-calculadora>
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="px-2 py-2">Produto</th>
                <th className="px-2 py-2">Estoque 00:00</th>
                <th className="px-2 py-2">Cabe no posto</th>
                <th className="px-2 py-2">Venda diária média</th>
                <th className="px-2 py-2">Chegada (já chegou ou vai chegar)</th>
                <th className="px-2 py-2">Estoque − venda + chegada</th>
                <th className="px-2 py-2">Cabe depois</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.p.id} className="border-b border-slate-100" data-produto={l.p.nome}>
                  <td className="px-2 py-2 font-medium">
                    {l.p.nome}
                    <span className="block text-xs font-normal text-slate-500">{l.tq.map((t) => `T${t.numero}`).join(" + ")}</span>
                  </td>
                  <td className="px-2 py-2" data-col="estoque">{l.preenchido ? lit(l.estoque) : "—"}</td>
                  <td className="px-2 py-2" data-col="cabe">{l.preenchido ? lit(l.cabe) : "—"}</td>
                  <td className="px-2 py-2">
                    <input
                      name={`venda_${l.p.id}`}
                      aria-label={`Venda média ${l.p.nome}`}
                      inputMode="numeric"
                      value={venda[l.p.id] ?? ""}
                      onChange={(e) => setVenda({ ...venda, [l.p.id]: e.target.value })}
                      className={`${estiloInput} w-28`}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      name={`chegada_${l.p.id}`}
                      aria-label={`Chegada ${l.p.nome}`}
                      inputMode="numeric"
                      value={chegada[l.p.id] ?? ""}
                      onChange={(e) => setChegada({ ...chegada, [l.p.id]: e.target.value })}
                      className={`${estiloInput} w-28`}
                    />
                  </td>
                  <td className={`px-2 py-2 font-semibold ${l.preenchido && l.depois < 0 ? "text-red-700" : ""}`} data-col="depois">
                    {l.preenchido ? lit(l.depois) : "—"}
                    {l.preenchido && l.depois < 0 && <span className="block text-xs font-normal">falta produto</span>}
                  </td>
                  <td className={`px-2 py-2 font-semibold ${l.preenchido && l.cabeDepois < 0 ? "text-red-700" : ""}`} data-col="cabe-depois">
                    {l.preenchido ? lit(l.cabeDepois) : "—"}
                    {l.preenchido && l.cabeDepois < 0 && <span className="block text-xs font-normal">não cabe</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Cabe no posto = capacidade dos tanques do produto − estoque. Cabe depois = capacidade − (estoque − venda + chegada). As contas mudam enquanto você digita.
        </p>
      </div>
    </div>
  );
}
