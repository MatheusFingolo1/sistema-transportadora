"use client";

import { useState } from "react";
import { Formulario } from "@/components/formulario";
import { Campo } from "@/components/ui";
import { entrar } from "@/lib/acoes/login";

export function FormLogin() {
  const [modo, setModo] = useState<"email" | "motorista">("email");

  return (
    <div>
      <div className="mb-5 grid grid-cols-2 rounded-md bg-slate-100 p-1 text-sm">
        {(["email", "motorista"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModo(m)}
            className={`rounded px-3 py-1.5 font-medium ${modo === m ? "bg-white text-slate-900 shadow" : "text-slate-600"}`}
          >
            {m === "email" ? "Administrador ou posto" : "Motorista"}
          </button>
        ))}
      </div>
      <Formulario acao={entrar} textoBotao="Entrar">
        {modo === "email" ? (
          <Campo key="email" rotulo="E-mail" nome="identificacao" tipo="email" obrigatorio autoComplete="username" />
        ) : (
          <Campo
            key="motorista"
            rotulo="Número de acesso"
            nome="identificacao"
            obrigatorio
            inputMode="numeric"
            pattern="\d{5}"
            maxLength={5}
            autoComplete="username"
            ajuda="Os 5 primeiros números do seu CPF, incluindo zeros no início."
          />
        )}
        <Campo rotulo="Senha" nome="senha" tipo="password" obrigatorio autoComplete="current-password" />
      </Formulario>
      <p className="mt-4 text-sm text-slate-500">Esqueceu a senha? Fale com o administrador.</p>
    </div>
  );
}
