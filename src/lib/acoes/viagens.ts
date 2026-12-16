"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { gerarMensagem, inteiro, validar, type Programacao } from "@/lib/programacao";
import { carregarOpcoes, nomesDe } from "@/lib/viagens";
import { campo, type EstadoForm } from "@/lib/formato";

export type RespostaViagem = { id?: string; erro?: string; erros?: string[]; ok?: string };

function traduzir(msg: string) {
  if (msg.includes("violates foreign key")) return "Algum cadastro escolhido não existe mais. Recarregue a página e confira.";
  return msg;
}

/** Salva o rascunho ou aprova a programação. A conferência é refeita aqui no servidor. */
export async function salvarViagem(id: string | null, prog: Programacao, aprovar: boolean, motivo: string | null): Promise<RespostaViagem> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();

  let statusAtual: string | null = null;
  if (id) {
    const { data } = await supabase.from("viagens").select("status").eq("id", id).maybeSingle();
    if (!data) return { erro: "Viagem não encontrada." };
    statusAtual = data.status;
  }
  // Viagem aprovada continua aprovada: a alteração precisa passar pela mesma conferência
  const aprovarAgora = aprovar || statusAtual === "aprovada";

  const opcoes = await carregarOpcoes(limparUsados(prog));
  const caminhao = opcoes.caminhoes.find((c) => c.id === prog.caminhao_id) ?? null;
  if (prog.caminhao_id && !caminhao) return { erro: "Caminhão não encontrado." };

  // A distribuição usa sempre a capacidade atual dos compartimentos do caminhão
  const alocacoes = caminhao
    ? prog.alocacoes
        .filter((a) => a.volume_l > 0)
        .map((a) => ({ ...a, capacidade_l: caminhao.compartimentos.find((c) => c.numero === a.compartimento_numero)?.capacidade_l ?? a.capacidade_l }))
    : [];
  const dados: Programacao = { ...prog, alocacoes };

  let mensagem: string | null = null;
  if (aprovarAgora) {
    const r = validar(dados, caminhao, opcoes.config, nomesDe(opcoes));
    if (r.erros.length) return { erro: "A programação ainda tem pendências e não pode ser aprovada.", erros: r.erros };
    mensagem = gerarMensagem(dados, nomesDe(opcoes), caminhao);
  } else if (prog.ordem && !inteiro(prog.ordem)) {
    return { erro: "A ordem da viagem precisa ser um número inteiro." };
  }
  if (statusAtual === "aprovada" && !motivo?.trim()) return { erro: "Informe o motivo da alteração. A versão anterior fica guardada." };

  const payload = {
    ...dados,
    ordem: inteiro(dados.ordem) ?? "",
    bases: dados.bases.map((b) => ({
      ...b,
      entregas: b.entregas.map((e) => ({ ...e, itens: e.itens.map((i) => ({ ...i, volume_l: inteiro(i.volume_l) ?? "" })) })),
    })),
  };
  const { data, error } = await supabase.rpc("salvar_viagem", {
    p_viagem: id,
    p_dados: payload,
    p_status: aprovarAgora ? "aprovada" : "rascunho",
    p_motivo: motivo?.trim() || null,
    p_mensagem: mensagem,
  });
  if (error) return { erro: traduzir(error.message) };
  revalidatePath("/viagens");
  revalidatePath(`/viagens/${data}`);
  return {
    id: data as string,
    ok: aprovarAgora
      ? statusAtual === "aprovada"
        ? "Alteração salva. A viagem continua aprovada e a versão anterior ficou guardada."
        : "Programação aprovada."
      : "Rascunho salvo.",
  };
}

function limparUsados(prog: Programacao) {
  const l = (x: string[]) => x.filter(Boolean);
  return {
    motoristas: l([prog.motorista_id]),
    caminhoes: l([prog.caminhao_id]),
    bases: l(prog.bases.map((b) => b.base_id)),
    postos: l(prog.bases.flatMap((b) => b.entregas.flatMap((e) => [e.posto_nota_id, e.posto_destino_id, e.devolucao_posto_id]))),
    produtos: l(prog.bases.flatMap((b) => b.entregas.flatMap((e) => e.itens.map((i) => i.produto_id)))),
  };
}

export async function cancelarViagem(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const motivo = campo(form, "motivo");
  if (!motivo) return { erro: "Informe o motivo do cancelamento." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("cancelar_viagem", { p_viagem: id, p_motivo: motivo });
  if (error) return { erro: error.message };
  revalidatePath(`/viagens/${id}`);
  revalidatePath("/viagens");
  return { ok: "Viagem cancelada." };
}
