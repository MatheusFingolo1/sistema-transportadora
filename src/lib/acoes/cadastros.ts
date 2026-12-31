"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { CADASTROS, type DefCadastro } from "@/lib/cadastros";
import { campo, type EstadoForm } from "@/lib/formato";
import { normalizarCelular } from "@/lib/bot/telefone";

function traduzirErro(msg: string, def: DefCadastro) {
  if (msg.includes("numero_acesso")) return "Já existe outro motorista com esse número de acesso.";
  if (msg.includes("motoristas_telefone")) return "Já existe outro motorista com esse celular.";
  if (msg.includes("duplicate key") || msg.includes("unique")) return `Já existe um ${def.singular} com esse nome.`;
  return msg;
}

/** Cria (id nulo) ou altera um posto, base ou motorista. */
export async function salvarCadastro(
  tabela: DefCadastro["tabela"],
  id: string | null,
  _: EstadoForm,
  form: FormData,
): Promise<EstadoForm> {
  await exigirAdmin();
  const def = CADASTROS[tabela];
  if (!def) return { erro: "Cadastro inválido." };

  const dados: Record<string, string | boolean | null> = {};
  for (const c of def.campos) {
    let v = campo(form, c.nome);
    if (v && tabela === "motoristas" && c.nome === "telefone") {
      v = normalizarCelular(v);
      if (!v) return { erro: "Celular inválido. Informe com DDD, por exemplo (21) 99999-8888." };
    }
    if (c.obrigatorio && !v) return { erro: `Preencha o campo ${c.rotulo}.` };
    if (v && c.padrao && !c.padrao.test(v)) return { erro: c.mensagemPadrao ?? `${c.rotulo} inválido.` };
    dados[c.nome] = v;
  }
  if (id) {
    dados.ativo = form.get("ativo") === "on";
    dados.motivo_alteracao = campo(form, "motivo_alteracao");
  } else {
    dados.motivo_alteracao = "Novo cadastro";
  }

  const supabase = await criarClienteServidor();
  if (id) {
    const { error } = await supabase.from(tabela).update(dados).eq("id", id);
    if (error) return { erro: traduzirErro(error.message, def) };
    revalidatePath(`${def.rota}/${id}`);
    return { ok: "Alterações salvas." };
  }
  const { data, error } = await supabase.from(tabela).insert(dados).select("id").single();
  if (error) return { erro: traduzirErro(error.message, def) };
  revalidatePath(def.rota);
  redirect(`${def.rota}/${data.id}`);
}
