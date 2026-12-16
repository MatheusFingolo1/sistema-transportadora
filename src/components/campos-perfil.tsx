"use client";

import { useState } from "react";
import { estiloInput } from "./ui";

type Opcao = { id: string; nome: string };

/** Perfil de acesso e vínculo (posto ou motorista), mostrando só o que se aplica. */
export function CamposPerfil({
  postos,
  motoristas,
  papel: papelInicial,
  postoId,
  motoristaId,
  fixarMotorista,
}: {
  postos: Opcao[];
  motoristas: Opcao[];
  papel?: string | null;
  postoId?: string | null;
  motoristaId?: string | null;
  fixarMotorista?: boolean;
}) {
  const [papel, setPapel] = useState(papelInicial ?? "");
  if (fixarMotorista)
    return (
      <>
        <input type="hidden" name="papel" value="motorista" />
        <input type="hidden" name="motorista_id" value={motoristaId ?? ""} />
      </>
    );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Perfil de acesso</span>
        <select name="papel" value={papel} onChange={(e) => setPapel(e.target.value)} className={estiloInput}>
          <option value="">Sem acesso</option>
          <option value="admin">Administrador</option>
          <option value="motorista">Motorista</option>
          <option value="posto">Escritório de posto</option>
        </select>
      </label>
      {papel === "posto" && (
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Posto principal do escritório *</span>
          <select name="posto_id" defaultValue={postoId ?? ""} required className={estiloInput}>
            <option value="">Escolha...</option>
            {postos.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}</option>
            ))}
          </select>
        </label>
      )}
      {papel === "motorista" && (
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Motorista vinculado *</span>
          <select name="motorista_id" defaultValue={motoristaId ?? ""} required className={estiloInput}>
            <option value="">Escolha...</option>
            {motoristas.map((m) => (
              <option key={m.id} value={m.id}>{m.nome}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
