import { NextResponse } from "next/server";
import { obterUsuario } from "@/lib/auth";
import { carregarFretes, lerFiltro } from "@/lib/fretes";
import { gerarPlanilhaFretes } from "@/lib/exportar-fretes";

/** Baixa a planilha (.xlsx) dos fretes a receber com o mesmo filtro da tela. */
export async function GET(req: Request) {
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin") return new NextResponse("Sem permissão.", { status: 403 });
  const filtro = lerFiltro(Object.fromEntries(new URL(req.url).searchParams));
  const f = await carregarFretes(filtro);
  if (!f.ok) return new NextResponse("Não foi possível gerar a planilha.", { status: 500 });
  const alvo = filtro.posto ? f.nomes.postos[filtro.posto] : filtro.caminhao ? f.nomes.caminhoes[filtro.caminhao] : null;
  const sufixo = alvo ? `-${alvo.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}` : "";
  return new NextResponse(new Uint8Array(await gerarPlanilhaFretes(f, filtro)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="fretes-a-receber${sufixo}-${filtro.inicio}-a-${filtro.fim}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
