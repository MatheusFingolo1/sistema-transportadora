"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { criarClienteNavegador } from "@/lib/supabase/navegador";
import { registrarAnexo } from "@/lib/acoes/anexos";
import type { Entidade } from "@/lib/rotulos";
import { estiloInput } from "./ui";

const LIMITE = 20 * 1024 * 1024;

export function EnviarAnexo({
  entidade,
  entidadeId,
  categorias,
  caminhoPagina,
}: {
  entidade: Entidade;
  entidadeId: string;
  categorias: string[];
  caminhoPagina: string;
}) {
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<{ erro?: string; ok?: string }>({});
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  async function enviar(form: FormData) {
    setMensagem({});
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File) || arquivo.size === 0) return setMensagem({ erro: "Escolha um arquivo." });
    if (arquivo.size > LIMITE) return setMensagem({ erro: "O arquivo passa de 20 MB." });

    setEnviando(true);
    const nomeSeguro = arquivo.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
    const caminho = `${entidade}/${entidadeId}/${crypto.randomUUID()}-${nomeSeguro}`;
    const supabase = criarClienteNavegador();
    const { error } = await supabase.storage.from("anexos").upload(caminho, arquivo, { contentType: arquivo.type });
    if (error) {
      setEnviando(false);
      return setMensagem({ erro: `Falha no envio: ${error.message}` });
    }
    const r = await registrarAnexo({
      entidade,
      entidade_id: entidadeId,
      categoria: String(form.get("categoria")),
      descricao: String(form.get("descricao") ?? "").trim() || null,
      nome_arquivo: arquivo.name,
      caminho_storage: caminho,
      tipo_mime: arquivo.type || null,
      tamanho_bytes: arquivo.size,
      caminho_pagina: caminhoPagina,
    });
    setEnviando(false);
    if (r.erro) return setMensagem({ erro: r.erro });
    formRef.current?.reset();
    setMensagem({ ok: "Anexo enviado." });
    router.refresh();
  }

  return (
    <form ref={formRef} action={enviar} className="mt-5 grid gap-3 rounded-md bg-slate-50 p-4 sm:grid-cols-4">
      <label className="block sm:col-span-1">
        <span className="text-sm font-medium text-slate-700">Categoria</span>
        <select name="categoria" className={estiloInput} required>
          {categorias.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-1">
        <span className="text-sm font-medium text-slate-700">Descrição</span>
        <input name="descricao" className={estiloInput} />
      </label>
      <label className="block sm:col-span-1">
        <span className="text-sm font-medium text-slate-700">Arquivo (até 20 MB)</span>
        <input name="arquivo" type="file" required className="mt-1 block w-full text-sm" />
      </label>
      <div className="flex items-end">
        <button disabled={enviando} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
          {enviando ? "Enviando..." : "Anexar documento"}
        </button>
      </div>
      {mensagem.erro && <p className="text-sm text-red-700 sm:col-span-4">{mensagem.erro}</p>}
      {mensagem.ok && <p className="text-sm text-emerald-700 sm:col-span-4">{mensagem.ok}</p>}
    </form>
  );
}
