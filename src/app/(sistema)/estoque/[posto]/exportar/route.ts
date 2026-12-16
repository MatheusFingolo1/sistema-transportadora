import { NextResponse } from "next/server";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { hojeBrasilia } from "@/lib/formato";
import { gerarPlanilhaEstoque } from "@/lib/exportar-estoque";

/** Baixa a planilha (.xlsx) de estoque e vendas do posto, um mês por aba. */
export async function GET(req: Request, ctx: RouteContext<"/estoque/[posto]/exportar">) {
  const { posto: postoId } = await ctx.params;
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") return new NextResponse("Sem permissão.", { status: 403 });
  const supabase = await criarClienteServidor();
  // As permissões do banco só deixam o escritório ver os próprios postos
  const { data: posto } = await supabase.from("postos").select("id, nome").eq("id", postoId).maybeSingle();
  if (!posto) return new NextResponse("Posto não encontrado ou sem permissão.", { status: 404 });

  const hoje = hojeBrasilia();
  const anoParam = Number(new URL(req.url).searchParams.get("ano"));
  const anoAtual = Number(hoje.slice(0, 4));
  const ano = Number.isInteger(anoParam) && anoParam >= 2020 && anoParam <= anoAtual ? anoParam : anoAtual;

  const arquivo = await gerarPlanilhaEstoque(posto.id, posto.nome, ano, hoje);
  const nome = `estoque-vendas-${posto.nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}-${ano}.xlsx`;
  return new NextResponse(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}
