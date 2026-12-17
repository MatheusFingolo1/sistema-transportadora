import "server-only";
import ExcelJS from "exceljs";
import { criarClienteServidor } from "./supabase/server";
import { DIAS_SEMANA, carregarTanques, somarDias } from "./estoque";

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

/** Ordem das colunas parecida com a planilha do posto: comum, aditivada, etanol, diesel. */
export function pesoProduto(nome: string) {
  const n = nome.toLowerCase();
  if (n.includes("gasolina") && n.includes("comum")) return 1;
  if (n.includes("aditivada")) return 2;
  if (n.includes("podium") || n.includes("premium") || n.includes("v-power")) return 2.5;
  if (n.includes("etanol")) return 3;
  if (n.includes("10")) return 4;
  if (n.includes("500")) return 5;
  return 9;
}

type Grupo = { titulo: string; cor: string; colunas: { titulo: string; valor: (d: string) => number | null; total: boolean; diferenca?: boolean }[] };

const fmtLitros = "#,##0";
const fmtDiferenca = '#,##0;[Red]-#,##0;"0"';

/**
 * Planilha de estoque e vendas do posto: uma aba por mês, uma linha por dia.
 * Só volumes (venda informada, venda calculada, diferença, estoque 00:00 e chegadas).
 */
export async function gerarPlanilhaEstoque(postoId: string, postoNome: string, ano: number, hoje: string) {
  const supabase = await criarClienteServidor();
  const inicio = `${ano}-01-01`;
  const fim = `${ano}-12-31`;
  const [tanques, { data: produtos }, { data: medicoes }, { data: vendas }, { data: descargas }] = await Promise.all([
    carregarTanques(postoId),
    supabase.from("produtos").select("id, nome"),
    supabase
      .from("estoque_medicoes")
      .select("data, estoque_medicao_tanques(tanque_id, produto_id, volume_l)")
      .eq("posto_id", postoId)
      .gte("data", inicio)
      .lte("data", somarDias(fim, 1)),
    supabase.from("estoque_vendas").select("data, produto_id, volume_l").eq("posto_id", postoId).gte("data", inicio).lte("data", fim),
    supabase.rpc("descargas_por_dia", { p_posto: postoId, p_inicio: inicio, p_fim: fim }),
  ]);

  const nomeProduto = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";
  const listaMedicoes = (medicoes ?? []) as { data: string; estoque_medicao_tanques: { tanque_id: string; produto_id: string; volume_l: number }[] }[];
  const listaVendas = (vendas ?? []) as { data: string; produto_id: string; volume_l: number }[];
  const listaDescargas = (descargas ?? []) as { data: string; produto_id: string; volume_l: number }[];

  const idsProdutos = [
    ...new Set([
      ...tanques.map((t) => t.produto_id),
      ...listaMedicoes.flatMap((m) => m.estoque_medicao_tanques.map((t) => t.produto_id)),
      ...listaVendas.map((v) => v.produto_id),
      ...listaDescargas.map((d) => d.produto_id),
    ]),
  ].sort((a, b) => pesoProduto(nomeProduto(a)) - pesoProduto(nomeProduto(b)) || nomeProduto(a).localeCompare(nomeProduto(b)));

  const medicaoPorData = new Map(listaMedicoes.map((m) => [m.data, m.estoque_medicao_tanques]));
  const estoqueProduto = (d: string, p: string) => {
    const m = medicaoPorData.get(d);
    if (!m) return null;
    return m.filter((t) => t.produto_id === p).reduce((s, t) => s + Number(t.volume_l), 0);
  };
  const estoqueTanque = (d: string, tanqueId: string) => {
    const m = medicaoPorData.get(d);
    const t = m?.find((x) => x.tanque_id === tanqueId);
    return t ? Number(t.volume_l) : null;
  };
  const chegada = (d: string, p: string) => {
    const x = listaDescargas.find((v) => String(v.data) === d && v.produto_id === p);
    return x ? Number(x.volume_l) : null;
  };
  const vendaInformada = (d: string, p: string) => {
    const x = listaVendas.find((v) => v.data === d && v.produto_id === p);
    return x ? Number(x.volume_l) : null;
  };
  const vendaCalculada = (d: string, p: string) => {
    const ini = estoqueProduto(d, p);
    const fimDia = estoqueProduto(somarDias(d, 1), p);
    if (ini === null || fimDia === null) return null;
    return ini + (chegada(d, p) ?? 0) - fimDia;
  };
  const diferenca = (d: string, p: string) => {
    const inf = vendaInformada(d, p);
    const calc = vendaCalculada(d, p);
    return inf === null || calc === null ? null : inf - calc;
  };
  const tanquesDoProduto = (p: string) =>
    tanques
      .filter((t) => t.produto_id === p)
      .map((t) => `T${t.numero}`)
      .join("+");

  const grupos: Grupo[] = [
    {
      titulo: "VENDA INFORMADA (L)",
      cor: "FFD9E1F2",
      colunas: [
        ...idsProdutos.map((p) => ({ titulo: nomeProduto(p).toUpperCase(), valor: (d: string) => vendaInformada(d, p), total: true })),
        {
          titulo: "TOTAL LTS",
          valor: (d: string) => {
            const v = idsProdutos.map((p) => vendaInformada(d, p)).filter((x): x is number => x !== null);
            return v.length ? v.reduce((s, x) => s + x, 0) : null;
          },
          total: true,
        },
      ],
    },
    {
      titulo: "VENDA CALCULADA PELO ESTOQUE (L)",
      cor: "FFE2EFDA",
      colunas: idsProdutos.map((p) => ({ titulo: nomeProduto(p).toUpperCase(), valor: (d: string) => vendaCalculada(d, p), total: true })),
    },
    {
      titulo: "DIFERENÇA (+ SOBRA / − FALTA) (L)",
      cor: "FFFCE4D6",
      colunas: idsProdutos.map((p) => ({ titulo: nomeProduto(p).toUpperCase(), valor: (d: string) => diferenca(d, p), total: true, diferenca: true })),
    },
    {
      titulo: "ESTOQUE 00:00 POR PRODUTO (L)",
      cor: "FFFFF2CC",
      colunas: idsProdutos.map((p) => {
        const tq = tanquesDoProduto(p);
        return { titulo: `${nomeProduto(p).toUpperCase()}${tq ? ` (${tq})` : ""}`, valor: (d: string) => estoqueProduto(d, p), total: false };
      }),
    },
    {
      titulo: "ESTOQUE 00:00 POR TANQUE (L)",
      cor: "FFEDEDED",
      colunas: tanques.map((t) => ({ titulo: `T${t.numero} ${nomeProduto(t.produto_id).toUpperCase()}`, valor: (d: string) => estoqueTanque(d, t.id), total: false })),
    },
    {
      titulo: "CHEGADA DE PRODUTO (L)",
      cor: "FFDDEBF7",
      colunas: idsProdutos.map((p) => ({ titulo: nomeProduto(p).toUpperCase(), valor: (d: string) => chegada(d, p), total: true })),
    },
  ].filter((g) => g.colunas.length > 0);

  // Meses: do primeiro mês com dados (ou o mês atual) até o mês atual; ano passado vai até dezembro.
  const anoHoje = Number(hoje.slice(0, 4));
  const ultimoMes = ano < anoHoje ? 12 : Number(hoje.slice(5, 7));
  const datasComDados = [...listaMedicoes.map((m) => m.data), ...listaVendas.map((v) => v.data), ...listaDescargas.map((d) => String(d.data))].filter((d) => d.startsWith(String(ano)));
  const primeiroMes = datasComDados.length ? Math.min(ultimoMes, ...datasComDados.map((d) => Number(d.slice(5, 7)))) : ultimoMes;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Rota do Sudeste";
  wb.created = new Date();

  for (let mes = primeiroMes; mes <= ultimoMes; mes++) {
    const ws = wb.addWorksheet(`${MESES[mes - 1]} ${ano}`, { views: [{ state: "frozen", xSplit: 2, ySplit: 2 }] });
    const borda: Partial<ExcelJS.Borders> = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };

    // Linha 1: nome do posto e grupos; linha 2: títulos das colunas
    ws.getCell(1, 1).value = postoNome.toUpperCase();
    ws.mergeCells(1, 1, 1, 2);
    ws.getCell(2, 1).value = "DATA";
    ws.getCell(2, 2).value = "D. SEMANA";
    let col = 3;
    for (const g of grupos) {
      const inicioGrupo = col;
      for (const c of g.colunas) {
        const cel = ws.getCell(2, col);
        cel.value = c.titulo;
        cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: g.cor } };
        ws.getColumn(col).width = Math.max(12, Math.min(26, c.titulo.length + 2));
        col++;
      }
      ws.getCell(1, inicioGrupo).value = g.titulo;
      if (col - 1 > inicioGrupo) ws.mergeCells(1, inicioGrupo, 1, col - 1);
      ws.getCell(1, inicioGrupo).fill = { type: "pattern", pattern: "solid", fgColor: { argb: g.cor } };
    }
    const ultimaColuna = col - 1;
    for (const r of [1, 2]) {
      ws.getRow(r).font = { bold: true };
      ws.getRow(r).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      for (let c = 1; c <= ultimaColuna; c++) ws.getCell(r, c).border = borda;
    }
    ws.getRow(2).height = 32;
    ws.getColumn(1).width = 12;
    ws.getColumn(2).width = 15;

    const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const totais = new Map<number, number>();
    for (let dia = 1; dia <= diasNoMes; dia++) {
      const d = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      const linha = ws.getRow(dia + 2);
      linha.getCell(1).value = new Date(`${d}T12:00:00Z`);
      linha.getCell(1).numFmt = "dd/mm/yyyy";
      linha.getCell(2).value = DIAS_SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()].toUpperCase();
      let c = 3;
      for (const g of grupos) {
        for (const coluna of g.colunas) {
          const v = coluna.valor(d);
          const cel = linha.getCell(c);
          if (v !== null) {
            cel.value = v;
            if (coluna.total) totais.set(c, (totais.get(c) ?? 0) + v);
          }
          cel.numFmt = coluna.diferenca ? fmtDiferenca : fmtLitros;
          c++;
        }
      }
      for (let k = 1; k <= ultimaColuna; k++) linha.getCell(k).border = borda;
    }

    const linhaTotal = ws.getRow(diasNoMes + 3);
    linhaTotal.getCell(1).value = "TOTAL";
    ws.mergeCells(diasNoMes + 3, 1, diasNoMes + 3, 2);
    let c = 3;
    for (const g of grupos) {
      for (const coluna of g.colunas) {
        const cel = linhaTotal.getCell(c);
        if (coluna.total && totais.has(c)) cel.value = totais.get(c)!;
        cel.numFmt = coluna.diferenca ? fmtDiferenca : fmtLitros;
        c++;
      }
    }
    linhaTotal.font = { bold: true };
    for (let k = 1; k <= ultimaColuna; k++) linhaTotal.getCell(k).border = borda;

    ws.getCell(diasNoMes + 5, 1).value =
      "Estoque 00:00 = medição lançada pelo escritório no início do dia. Venda calculada = estoque 00:00 do dia + chegadas do dia − estoque 00:00 do dia seguinte. Diferença = venda informada − venda calculada. Células vazias = não informado.";
    ws.getCell(diasNoMes + 5, 1).font = { italic: true, size: 9 };
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
