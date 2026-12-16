"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { cifrar, decifrar } from "@/lib/cofre";
import { campo, type EstadoForm } from "@/lib/formato";

const PAPEIS = ["admin", "motorista", "posto"] as const;
const SENHA_MINIMA = 6;

function lerVinculo(form: FormData) {
  const papel = campo(form, "papel");
  if (papel && !PAPEIS.includes(papel as (typeof PAPEIS)[number])) return { erro: "Perfil inválido." };
  const posto_id = papel === "posto" ? campo(form, "posto_id") : null;
  const motorista_id = papel === "motorista" ? campo(form, "motorista_id") : null;
  if (papel === "posto" && !posto_id) return { erro: "Escolha o posto deste usuário." };
  if (papel === "motorista" && !motorista_id) return { erro: "Escolha o motorista deste usuário." };
  return { papel, posto_id, motorista_id };
}

async function guardarSenha(usuarioId: string, senha: string, motivo: string) {
  const supabase = await criarClienteServidor();
  return supabase
    .from("senhas_cofre")
    .upsert({ id: usuarioId, senha_cifrada: cifrar(senha), definida_em: new Date().toISOString(), motivo_alteracao: motivo });
}

/** O administrador cria o usuário já com a senha definida por ele. */
export async function criarUsuario(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const nome = campo(form, "nome");
  const senha = String(form.get("senha") ?? "");
  let email = campo(form, "email")?.toLowerCase() ?? null;
  const vinculo = lerVinculo(form);
  if ("erro" in vinculo) return { erro: vinculo.erro };
  if (senha.length < SENHA_MINIMA) return { erro: `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.` };

  const supabase = await criarClienteServidor();
  if (vinculo.papel === "motorista") {
    const { data: m } = await supabase.from("motoristas").select("numero_acesso").eq("id", vinculo.motorista_id!).maybeSingle();
    if (!m?.numero_acesso) return { erro: "Cadastre antes o número de acesso deste motorista (5 primeiros números do CPF)." };
    const { data: existente } = await supabase.from("perfis").select("id").eq("motorista_id", vinculo.motorista_id!).maybeSingle();
    if (existente) return { erro: "Este motorista já tem um usuário de acesso." };
    // Motorista entra pelo número de acesso; sem e-mail, usamos um endereço interno só para identificação
    if (!email) email = `motorista-${vinculo.motorista_id}@motoristas.example.com`;
  }
  if (!email || !email.includes("@")) return { erro: "Informe um e-mail válido." };

  const admin = criarClienteAdmin();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  });
  if (error || !data.user) {
    const msg = error?.message ?? "erro desconhecido";
    return { erro: msg.includes("already") ? "Já existe um usuário com esse e-mail." : `Não foi possível criar o usuário: ${msg}` };
  }

  const { error: erroPerfil } = await supabase
    .from("perfis")
    .update({ nome, papel: vinculo.papel, posto_id: vinculo.posto_id, motorista_id: vinculo.motorista_id, motivo_alteracao: "Criação do usuário" })
    .eq("id", data.user.id);
  if (erroPerfil) return { erro: `Usuário criado, mas o perfil não foi salvo: ${erroPerfil.message}` };
  const { error: erroCofre } = await guardarSenha(data.user.id, senha, "Senha inicial");
  if (erroCofre) return { erro: `Usuário criado, mas a senha não foi guardada no cofre: ${erroCofre.message}` };

  revalidatePath("/admin/usuarios");
  if (vinculo.motorista_id) revalidatePath(`/informacoes/motoristas/${vinculo.motorista_id}`);
  return { ok: "Usuário criado. Entregue a senha ao usuário; ela fica guardada no cofre do administrador." };
}

export async function atualizarPerfil(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  const eu = await exigirAdmin();
  const vinculo = lerVinculo(form);
  if ("erro" in vinculo) return { erro: vinculo.erro };
  const ativo = form.get("ativo") === "on";
  if (id === eu.id && (!ativo || vinculo.papel !== "admin")) {
    return { erro: "Você não pode remover o seu próprio acesso de administrador." };
  }

  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("perfis")
    .update({ nome: campo(form, "nome"), ...vinculo, ativo, motivo_alteracao: campo(form, "motivo_alteracao") })
    .eq("id", id);
  if (error) return { erro: error.message.includes("último administrador") ? "Não é possível remover o último administrador ativo." : error.message };

  // Usuário desativado também fica bloqueado no login
  await criarClienteAdmin().auth.admin.updateUserById(id, { ban_duration: ativo ? "none" : "876000h" });
  revalidatePath(`/admin/usuarios/${id}`);
  return { ok: "Perfil salvo." };
}

/** Define uma nova senha (fica guardada no cofre do administrador). */
export async function definirSenha(id: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const senha = String(form.get("senha") ?? "");
  if (senha.length < SENHA_MINIMA) return { erro: `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.` };
  const { error } = await criarClienteAdmin().auth.admin.updateUserById(id, { password: senha });
  if (error) return { erro: error.message };
  const { error: erroCofre } = await guardarSenha(id, senha, campo(form, "motivo") ?? "Senha redefinida pelo administrador");
  if (erroCofre) return { erro: `Senha alterada, mas não foi guardada no cofre: ${erroCofre.message}` };
  revalidatePath(`/admin/usuarios/${id}`);
  return { ok: "Nova senha definida e guardada no cofre." };
}

/** Mostra a senha guardada. Cada consulta fica registrada no histórico. */
export async function consultarSenha(id: string, _: EstadoForm): Promise<EstadoForm> {
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  const { error: erroLog } = await supabase.rpc("registrar_consulta_senha", { p_usuario: id });
  if (erroLog) return { erro: erroLog.message };
  const { data } = await supabase.from("senhas_cofre").select("senha_cifrada, definida_em").eq("id", id).maybeSingle();
  if (!data) return { erro: "Nenhuma senha guardada para este usuário. Defina uma nova senha." };
  try {
    return { ok: "Senha atual:", extra: decifrar(data.senha_cifrada) };
  } catch {
    return { erro: "Não foi possível abrir a senha (a chave do cofre mudou?). Defina uma nova senha." };
  }
}

export async function concederAutorizacao(usuarioId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const motivo = campo(form, "motivo");
  if (!motivo) return { erro: "Informe o motivo da autorização." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("autorizacoes_historico").insert({
    usuario_id: usuarioId,
    caminhao_id: campo(form, "caminhao_id"),
    motivo,
    motivo_alteracao: motivo,
  });
  if (error) return { erro: error.message };
  revalidatePath(`/admin/usuarios/${usuarioId}`);
  return { ok: "Autorização concedida." };
}

export async function revogarAutorizacao(id: string, usuarioId: string) {
  const eu = await exigirAdmin();
  const supabase = await criarClienteServidor();
  await supabase
    .from("autorizacoes_historico")
    .update({ revogado_em: new Date().toISOString(), revogado_por: eu.id, motivo_alteracao: "Autorização revogada" })
    .eq("id", id);
  revalidatePath(`/admin/usuarios/${usuarioId}`);
  redirect(`/admin/usuarios/${usuarioId}`);
}

/** Escritório de posto: inclui outro posto sob a responsabilidade do usuário. */
export async function adicionarPostoEscritorio(usuarioId: string, _: EstadoForm, form: FormData): Promise<EstadoForm> {
  await exigirAdmin();
  const posto = campo(form, "posto_id");
  if (!posto) return { erro: "Escolha o posto." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase
    .from("escritorio_postos")
    .insert({ usuario_id: usuarioId, posto_id: posto, motivo_alteracao: campo(form, "motivo") ?? "Posto incluído no escritório" });
  if (error) return { erro: error.message.includes("duplicate") ? "Esse posto já está com este escritório." : error.message };
  revalidatePath(`/admin/usuarios/${usuarioId}`);
  return { ok: "Posto incluído." };
}

export async function removerPostoEscritorio(vinculoId: string, usuarioId: string) {
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  await supabase.from("escritorio_postos").delete().eq("id", vinculoId);
  revalidatePath(`/admin/usuarios/${usuarioId}`);
}
