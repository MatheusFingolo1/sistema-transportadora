"use client";

import { useState } from "react";
import { estiloInput } from "./ui";

/** Campo de senha visível para o administrador, com botão para gerar uma senha. */
export function CampoSenha({ rotulo = "Senha", nome = "senha" }: { rotulo?: string; nome?: string }) {
  const [senha, setSenha] = useState("");
  function gerar() {
    const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const v = crypto.getRandomValues(new Uint32Array(8));
    setSenha(Array.from(v, (n) => letras[n % letras.length]).join(""));
  }
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">
        {rotulo} <span className="text-red-600">*</span>
      </span>
      <div className="flex gap-2">
        <input name={nome} value={senha} onChange={(e) => setSenha(e.target.value)} required minLength={6} autoComplete="off" className={estiloInput} />
        <button type="button" onClick={gerar} className="mt-1 whitespace-nowrap rounded-md border border-slate-300 px-3 text-sm">
          Gerar
        </button>
      </div>
      <span className="mt-1 block text-xs text-slate-500">Mínimo de 6 caracteres. Fica guardada no cofre do administrador.</span>
    </label>
  );
}
