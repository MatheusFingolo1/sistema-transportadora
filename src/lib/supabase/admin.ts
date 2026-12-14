import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente com a chave secreta. Ignora as permissões do banco, por isso
 * só pode ser usado no servidor e somente depois de conferir quem está pedindo.
 */
export function criarClienteAdmin() {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) throw new Error("SUPABASE_SECRET_KEY não configurada.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, chave, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
