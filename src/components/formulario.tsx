"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { EstadoForm } from "@/lib/formato";

type Acao = (estado: EstadoForm, form: FormData) => Promise<EstadoForm>;

/** Formulário que mostra mensagens de erro/sucesso devolvidas pelo servidor. */
export function Formulario({
  acao,
  children,
  textoBotao = "Salvar",
  className = "space-y-4",
  confirmar,
}: {
  acao: Acao;
  children: ReactNode;
  textoBotao?: string;
  className?: string;
  confirmar?: string;
}) {
  const [estado, executar] = useActionState(acao, undefined);
  return (
    <form
      action={executar}
      className={className}
      onSubmit={(e) => {
        if (confirmar && !window.confirm(confirmar)) e.preventDefault();
      }}
    >
      {children}
      {estado?.erro && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">{estado.erro}</p>
      )}
      {estado?.ok && (
        <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">{estado.ok}</p>
      )}
      <BotaoEnviar>{textoBotao}</BotaoEnviar>
    </form>
  );
}

export function BotaoEnviar({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
    >
      {pending ? "Aguarde..." : children}
    </button>
  );
}
