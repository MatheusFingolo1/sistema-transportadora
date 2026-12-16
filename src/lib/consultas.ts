import "server-only";
import { criarClienteServidor } from "./supabase/server";

export async function opcoesVinculo() {
  const supabase = await criarClienteServidor();
  const [{ data: postos }, { data: motoristas }] = await Promise.all([
    supabase.from("postos").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("motoristas").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  return { postos: postos ?? [], motoristas: motoristas ?? [] };
}
