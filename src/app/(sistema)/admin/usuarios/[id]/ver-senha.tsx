"use client";

import { useActionState } from "react";
import { consultarSenha } from "@/lib/acoes/usuarios";
import { BotaoEnviar } from "@/components/formulario";

export function VerSenha({ id }: { id: string }) {
  const [estado, executar] = useActionState(consultarSenha.bind(null, id), undefined);
  return (
    <form action={executar} className="space-y-3">
      {estado?.extra && (
        <p className="rounded-md bg-amber-50 p-3 font-mono text-lg tracking-wider ring-1 ring-amber-200">{estado.extra}</p>
      )}
      {estado?.erro && <p className="text-sm text-red-700">{estado.erro}</p>}
      <BotaoEnviar>Ver senha</BotaoEnviar>
    </form>
  );
}
