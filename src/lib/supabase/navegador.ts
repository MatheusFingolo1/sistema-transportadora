"use client";
import { createBrowserClient } from "@supabase/ssr";

/** Cliente usado no navegador (envio de anexos direto para o Storage). */
export function criarClienteNavegador() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
