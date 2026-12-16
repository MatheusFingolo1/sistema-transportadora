"use client";

import { useState } from "react";

/** Botão que copia um texto para a área de transferência (para colar no WhatsApp). */
export function CopiarTexto({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [copiado, setCopiado] = useState<"ok" | "erro" | null>(null);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado("ok");
    } catch {
      // Navegadores sem permissão de área de transferência: copia por seleção
      const area = document.createElement("textarea");
      area.value = texto;
      document.body.appendChild(area);
      area.select();
      const deu = document.execCommand("copy");
      area.remove();
      setCopiado(deu ? "ok" : "erro");
    }
    setTimeout(() => setCopiado(null), 3000);
  }
  return (
    <button type="button" onClick={copiar} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
      {copiado === "ok" ? "Mensagem copiada!" : copiado === "erro" ? "Não foi possível copiar" : rotulo}
    </button>
  );
}
