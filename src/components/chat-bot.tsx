"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import type { EstadoForm } from "@/lib/formato";

type Acao = (estado: EstadoForm, form: FormData) => Promise<EstadoForm>;

export type MensagemChat = {
  id: string;
  autor: "motorista" | "bot" | "central" | "sistema";
  texto: string;
  botoes: { id: string; titulo: string }[] | null;
  hora: string;
};

const ESTILO: Record<MensagemChat["autor"], string> = {
  motorista: "ml-auto bg-emerald-100 text-slate-900",
  bot: "mr-auto bg-white text-slate-900 ring-1 ring-slate-200",
  central: "mr-auto bg-blue-50 text-slate-900 ring-1 ring-blue-200",
  sistema: "mx-auto bg-amber-50 text-amber-900 text-xs ring-1 ring-amber-200",
};
const NOME: Record<MensagemChat["autor"], string> = { motorista: "Motorista", bot: "Bot", central: "Central", sistema: "Aviso" };

function Enviar({ children, className }: { children: React.ReactNode; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${className} disabled:opacity-60`}>
      {pending ? "Aguarde..." : children}
    </button>
  );
}

/** Conversa no estilo WhatsApp. Botões só aparecem quando `acaoBotao` existe (simulador). */
export function ChatBot({
  mensagens,
  acao,
  acaoBotao,
  placeholder,
  digitando = false,
}: {
  mensagens: MensagemChat[];
  acao: Acao;
  acaoBotao?: Acao;
  placeholder: string;
  /** Mostra a mensagem enviada e "digitando..." enquanto espera a resposta (simulador do bot). */
  digitando?: boolean;
}) {
  const [estado, executar, enviandoTexto] = useActionState(acao, undefined);
  const [estadoBotao, executarBotao, enviandoBotao] = useActionState(acaoBotao ?? acao, undefined);
  const [enviada, setEnviada] = useState("");
  const esperando = digitando && (enviandoTexto || enviandoBotao);
  const formRef = useRef<HTMLFormElement>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const ultima = mensagens[mensagens.length - 1];

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: "end" });
    formRef.current?.reset();
  }, [mensagens.length]);
  useEffect(() => {
    if (esperando) fimRef.current?.scrollIntoView({ block: "end" });
  }, [esperando]);

  const erro = estado?.erro ?? estadoBotao?.erro;
  return (
    <div className="rounded-lg bg-[#ECE5DD] p-3">
      <div className="max-h-[60vh] space-y-2 overflow-y-auto p-1">
        {mensagens.length === 0 && <p className="text-center text-sm text-slate-600">Nenhuma mensagem ainda.</p>}
        {mensagens.map((m) => (
          <div key={m.id} className={`w-fit max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm ${ESTILO[m.autor]}`}>
            <p className="mb-0.5 text-[11px] font-semibold text-slate-500">
              {NOME[m.autor]} · {m.hora}
            </p>
            <p className="whitespace-pre-wrap">{m.texto}</p>
            {m.botoes?.length ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {m.botoes.map((b) =>
                  acaoBotao && m.id === ultima?.id ? (
                    <form key={b.id} action={executarBotao} onSubmit={() => setEnviada(b.titulo)}>
                      <input type="hidden" name="botao_id" value={b.id} />
                      <input type="hidden" name="botao_titulo" value={b.titulo} />
                      <Enviar className="rounded-full border border-emerald-600 bg-white px-3 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50">{b.titulo}</Enviar>
                    </form>
                  ) : (
                    <span key={b.id} className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-500">
                      {b.titulo}
                    </span>
                  ),
                )}
              </div>
            ) : null}
          </div>
        ))}
        {esperando && (
          <>
            {enviada && (
              <div className={`w-fit max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm ${ESTILO.motorista}`}>
                <p className="mb-0.5 text-[11px] font-semibold text-slate-500">Motorista · agora</p>
                <p className="whitespace-pre-wrap">{enviada}</p>
              </div>
            )}
            <div className={`w-fit rounded-lg px-3 py-2 text-sm italic text-slate-500 shadow-sm ${ESTILO.bot}`}>digitando...</div>
          </>
        )}
        <div ref={fimRef} />
      </div>
      <form
        ref={formRef}
        action={executar}
        className="mt-3 flex gap-2"
        onSubmit={(e) => setEnviada(String(new FormData(e.currentTarget).get("texto") ?? ""))}
      >
        <textarea
          name="texto"
          rows={2}
          required
          placeholder={placeholder}
          className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <Enviar className="self-end rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">Enviar</Enviar>
      </form>
      {erro && <p className="mt-2 rounded-md bg-red-50 p-2 text-sm text-red-800 ring-1 ring-red-200">{erro}</p>}
      {estado?.ok && <p className="mt-2 text-sm text-emerald-800">{estado.ok}</p>}
    </div>
  );
}
