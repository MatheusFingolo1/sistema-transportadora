"use server";

import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { campo, type EstadoForm } from "@/lib/formato";

const ERRO_LOGIN = "Dados de acesso incorretos. Confira e tente de novo.";

/** Descobre o e-mail do motorista pelo número de acesso (5 primeiros dígitos do CPF). */
async function emailDoMotorista(numero: string): Promise<string | null> {
  if (!/^\d{5}$/.test(numero)) return null;
  const admin = criarClienteAdmin();
  const { data: motorista } = await admin
    .from("motoristas")
    .select("id")
    .eq("numero_acesso", numero)
    .eq("ativo", true)
    .maybeSingle();
  if (!motorista) return null;
  const { data: perfil } = await admin
    .from("perfis")
    .select("email")
    .eq("motorista_id", motorista.id)
    .eq("papel", "motorista")
    .eq("ativo", true)
    .maybeSingle();
  return perfil?.email ?? null;
}

export async function entrar(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const senha = String(form.get("senha") ?? "");
  const identificacao = campo(form, "identificacao") ?? "";
  if (!identificacao || !senha) return { erro: "Preencha todos os campos." };

  const email = identificacao.includes("@") ? identificacao.toLowerCase() : await emailDoMotorista(identificacao);
  if (!email) return { erro: ERRO_LOGIN };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) return { erro: ERRO_LOGIN };
  redirect("/");
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
