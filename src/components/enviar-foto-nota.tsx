"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { criarClienteNavegador } from "@/lib/supabase/navegador";
import { registrarFotoDescarga } from "@/lib/acoes/descargas";

const LIMITE = 20 * 1024 * 1024;

/** Envio da foto da nota fiscal pelo motorista (pode usar a câmera do celular). */
export function EnviarFotoNota({ descargaId }: { descargaId: string }) {
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<{ erro?: string; ok?: string }>({});
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  async function enviar(form: FormData) {
    setMensagem({});
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File) || arquivo.size === 0) return setMensagem({ erro: "Escolha a foto da nota." });
    if (arquivo.size > LIMITE) return setMensagem({ erro: "O arquivo passa de 20 MB." });
    setEnviando(true);
    const nomeSeguro = arquivo.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
    const caminho = `descarga/${descargaId}/${crypto.randomUUID()}-${nomeSeguro}`;
    const { error } = await criarClienteNavegador().storage.from("anexos").upload(caminho, arquivo, { contentType: arquivo.type });
    if (error) {
      setEnviando(false);
      return setMensagem({ erro: `Falha no envio: ${error.message}` });
    }
    const r = await registrarFotoDescarga({
      descarga_id: descargaId,
      nome_arquivo: arquivo.name,
      caminho_storage: caminho,
      tipo_mime: arquivo.type || null,
      tamanho_bytes: arquivo.size,
      descricao: String(form.get("descricao") ?? "").trim() || null,
    });
    setEnviando(false);
    if (r.erro) return setMensagem({ erro: r.erro });
    formRef.current?.reset();
    setMensagem({ ok: "Foto enviada." });
    router.refresh();
  }

  return (
    <form ref={formRef} action={enviar} className="mt-4 grid gap-3 rounded-md bg-slate-50 p-4 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Foto da nota fiscal</span>
        <input aria-label="Foto da nota fiscal" name="arquivo" type="file" accept="image/*,application/pdf" required className="mt-1 block w-full text-sm" />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Descrição (opcional)</span>
        <input name="descricao" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      </label>
      <div className="flex items-end">
        <button disabled={enviando} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
          {enviando ? "Enviando..." : "Enviar foto"}
        </button>
      </div>
      {mensagem.erro && <p className="text-sm text-red-700 sm:col-span-3">{mensagem.erro}</p>}
      {mensagem.ok && <p className="text-sm text-emerald-700 sm:col-span-3">{mensagem.ok}</p>}
    </form>
  );
}
