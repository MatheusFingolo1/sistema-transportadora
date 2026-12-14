import { NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

/** Abre um anexo: confere a permissão (pelo banco) e redireciona para um link temporário. */
export async function GET(_req: Request, ctx: RouteContext<"/anexos/[id]">) {
  const { id } = await ctx.params;
  const supabase = await criarClienteServidor();
  const { data: anexo } = await supabase.from("anexos").select("caminho_storage").eq("id", id).maybeSingle();
  if (!anexo) return new NextResponse("Anexo não encontrado ou sem permissão.", { status: 404 });
  const { data, error } = await supabase.storage.from("anexos").createSignedUrl(anexo.caminho_storage, 60);
  if (error || !data) return new NextResponse("Não foi possível abrir o anexo.", { status: 403 });
  return NextResponse.redirect(data.signedUrl);
}
