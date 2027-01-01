import "server-only";
import ExcelJS from "exceljs";
import { data as fData } from "./formato";
import { NOME_SITUACAO, porCaminhao, quadrosPostos, somar, type DadosFretes, type Filtro } from "./fretes";

const VERDE = "FFDAF2D0";
const AZUL = "FFC0E6F5";
const DINHEIRO = '"R$" #,##0.00';
const LITROS = "#,##0";
const COLUNAS: [string, number][] = [
  ["DATA", 12], ["CAMINHÃO", 12], ["MOTORISTA", 14], ["BASE", 18], ["VOLUME", 10], ["VOLUME REAL", 13], ["PRODUTO", 20], ["POSTO NOTA", 18],
  ["POSTO DESCARGA", 18], ["Nº DO PEDIDO", 15], ["CONCILIAÇÃO", 30], ["VALOR DO LITRO", 15], ["FRETE", 14], ["VIAGEM PARCIAL", 15],
];

/** Planilha dos fretes a receber, no formato da planilha de descargas da transportadora. */
export async function gerarPlanilhaFretes(f: DadosFretes, filtro: Filtro) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Rota do Sudeste";
  wb.created = new Date();
  const ws = wb.addWorksheet("FRETES A RECEBER", { views: [{ state: "frozen", ySplit: 2 }] });
  const borda: Partial<ExcelJS.Borders> = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
  const escrever = (linha: number, col: number, valor: ExcelJS.CellValue, op: { cor?: string; fmt?: string; negrito?: boolean } = {}) => {
    const cel = ws.getCell(linha, col);
    cel.value = valor;
    cel.border = borda;
    cel.alignment = { horizontal: "center", vertical: "middle" };
    if (op.cor) cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: op.cor } };
    if (op.fmt) cel.numFmt = op.fmt;
    if (op.negrito || op.cor) cel.font = { bold: true };
  };

  const alvo = filtro.posto ? f.nomes.postos[filtro.posto] : filtro.caminhao ? f.nomes.caminhoes[filtro.caminhao] : "TODOS OS POSTOS";
  escrever(1, 1, `FRETES A RECEBER · ${(alvo ?? "").toUpperCase()} · ${fData(filtro.inicio)} A ${fData(filtro.fim)}`, { cor: VERDE });
  ws.mergeCells(1, 1, 1, COLUNAS.length);
  COLUNAS.forEach(([titulo, largura], i) => {
    escrever(2, i + 1, titulo, { cor: AZUL });
    ws.getColumn(i + 1).width = largura;
  });
  let n = 3;
  for (const l of f.linhas) {
    const valores: [ExcelJS.CellValue, string?][] = [
      [new Date(`${l.data}T12:00:00Z`), "dd/mm/yyyy"],
      [f.nomes.caminhoes[l.caminhao_id] ?? ""],
      [(l.motorista_id && f.nomes.motoristas[l.motorista_id]) || ""],
      [(l.base_id && f.nomes.bases[l.base_id]) || ""],
      [l.volume_frete_l, LITROS],
      [l.volume_l, LITROS],
      [f.nomes.produtos[l.produto_id] ?? ""],
      [f.nomes.postos[l.posto_nota_id] ?? ""],
      [f.nomes.postos[l.posto_id] ?? ""],
      [l.numero_pedido ?? ""],
      [NOME_SITUACAO[l.situacao]],
      [l.tarifa, '"R$" 0.00##'],
      [l.frete, DINHEIRO],
      [l.parcial ? "SIM" : ""],
    ];
    valores.forEach(([v, fmt], i) => escrever(n, i + 1, v, { fmt }));
    n++;
  }
  const total = somar(f.linhas);
  COLUNAS.forEach((_, i) => escrever(n, i + 1, i === 0 ? "TOTAL" : i === 4 ? total.litros : i === 12 ? total.frete : "", { cor: AZUL, fmt: i === 4 ? LITROS : i === 12 ? DINHEIRO : undefined }));

  // Quadros ao lado, como na planilha de exemplo
  const c0 = COLUNAS.length + 2;
  [20, 18, 14, 14].forEach((w, i) => (ws.getColumn(c0 + i).width = w));
  let q = 2;
  const quadro = (titulos: string[], linhas: ExcelJS.CellValue[][], fmts: (string | undefined)[]) => {
    titulos.forEach((t, i) => escrever(q, c0 + i, t, { cor: VERDE }));
    q++;
    linhas.forEach((linha, k) => {
      linha.forEach((v, i) => escrever(q, c0 + i, v, { fmt: fmts[i], cor: k === linhas.length - 1 ? AZUL : undefined }));
      q++;
    });
    q++;
  };
  if (!filtro.posto) {
    for (const postos of quadrosPostos(f.linhas, f.postos)) {
      if (!postos.length) continue;
      quadro(
        ["POSTOS", "FRETES A RECEBER", "LITROS"],
        [
          ...postos.map((p) => [p.posto.nome.toUpperCase(), p.frete, p.litros]),
          ["TOTAL", postos.reduce((s, p) => s + p.frete, 0), postos.reduce((s, p) => s + p.litros, 0)],
        ],
        [undefined, DINHEIRO, LITROS],
      );
    }
  }
  const cams = porCaminhao(f.linhas, f.caminhoes);
  quadro(
    ["CAMINHÃO", "FRETE ACUMULADO", "LITROS PUXADOS", "VIAGENS DADAS"],
    [...cams.map((c) => [c.caminhao.placa, c.frete, c.litros, c.viagens]), ["TOTAL", total.frete, total.litros, cams.reduce((s, c) => s + c.viagens, 0)]],
    [undefined, DINHEIRO, LITROS, "0.00"],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
