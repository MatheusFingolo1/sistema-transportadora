// Teste dos fretes a receber com os dados da planilha de exemplo (RIT9C17, dezembro/2026).
// Roda SOMENTE contra o banco local recém-criado e o site local. Uso: node tests/e2e-fretes.mjs
import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
const { chromium } = createRequire(import.meta.url)("playwright");

const SITE = "http://localhost:3000";
const SUPA = "http://127.0.0.1:54321";
const admin = createClient(SUPA, process.env.SUPABASE_SECRET_KEY_LOCAL, { auth: { persistSession: false } });
let ok = 0;
const falhas = [];
const confere = (c, m) => (c ? (ok++, console.log("  ✔", m)) : (falhas.push(m), console.log("  ✘", m)));
const certo = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};
const sufixo = Date.now().toString(36);
async function usuario(nome, perfil) {
  const senha = randomBytes(9).toString("base64url");
  const email = `${nome}-${sufixo}@teste.local`;
  const { user } = certo(await admin.auth.admin.createUser({ email, password: senha, email_confirm: true }));
  certo(await admin.from("perfis").update(perfil).eq("id", user.id));
  return { id: user.id, email, senha };
}
const mapa = async (tabela, campo) => Object.fromEntries(certo(await admin.from(tabela).select(`id, ${campo}`)).map((x) => [x[campo], x.id]));

const uAdmin = await usuario("admin-fretes", { papel: "admin" });
const [postos, caminhoes, motoristas, bases] = await Promise.all([mapa("postos", "nome"), mapa("caminhoes", "placa"), mapa("motoristas", "nome"), mapa("bases", "nome")]);
const uPosto = await usuario("posto-fretes", { papel: "posto", posto_id: postos["Via light"] });
let produtos = await mapa("produtos", "nome");
for (const nome of ["Gasolina comum", "Diesel S-10", "Etanol", "Gasolina aditivada"]) if (!produtos[nome]) certo(await admin.from("produtos").insert({ nome }));
produtos = await mapa("produtos", "nome");
const P = { GC: produtos["Gasolina comum"], S10: produtos["Diesel S-10"], ET: produtos["Etanol"], GA: produtos["Gasolina aditivada"] };

/** itens: [volume, produto, posto, destinos?] */
async function viagem(placa, motorista, dia, ordem, itens, estado = "concluida") {
  const v = certo(await admin.from("viagens").insert({ data_retirada: dia, motorista_id: motoristas[motorista], caminhao_id: caminhoes[placa], ordem, status: "aprovada", aprovada_por: uAdmin.id, aprovada_em: new Date().toISOString() }).select("id").single());
  const b = certo(await admin.from("viagem_bases").insert({ viagem_id: v.id, ordem: 1, base_id: bases["Bcax - shell"] }).select("id").single());
  for (const [i, [volume, produto, posto, destinos]] of itens.entries()) {
    const e = certo(await admin.from("viagem_entregas").insert({ viagem_id: v.id, viagem_base_id: b.id, ordem: i + 1, posto_nota_id: postos[posto], posto_destino_id: postos[posto] }).select("id").single());
    const it = certo(await admin.from("viagem_itens").insert({ viagem_id: v.id, entrega_id: e.id, ordem: 1, produto_id: P[produto], volume_l: volume, numero_pedido: `PED-${placa}-${dia.slice(8)}-${ordem}-${i + 1}` }).select("id").single());
    const d = certo(
      await admin.rpc("registrar_descarga_como", {
        p_motorista: motoristas[motorista],
        p_dados: { item_id: it.id, posto_nota_id: postos[posto], parcial: !!destinos, data_hora_descarga: `${dia}T23:30:00-03:00`, destinos: (destinos ?? [[posto, volume]]).map(([p, l]) => ({ posto_id: postos[p], volume_l: l })) },
      }),
    );
    if (destinos) certo(await admin.from("conciliacoes").update({ manifestacao_em: new Date().toISOString(), manif_destino_saldo: "baixa" }).eq("descarga_id", d).eq("exige_manifestacao", true));
    certo(await admin.from("conciliacoes").update({ estoque_inicial_l: 10000, estoque_descarga_l: volume, estoque_final_l: 10000, estoque_informado_em: new Date().toISOString() }).eq("descarga_id", d).neq("papel", "nota"));
    if (estado === "concluida") certo(await admin.from("conciliacoes").update({ estado }).eq("descarga_id", d));
  }
  return v.id;
}
const [VL, VI, N, V1] = ["Via light", "Via iguaçu", "Netinho", "Fórmula V1"];
const R = (dia, ordem, itens) => viagem("RIT9C17", "Daniel", `2026-12-${dia}`, ordem, itens);
await R("02", 1, [[20000, "GC", VL], [7000, "S10", VL], [10000, "ET", VL]]);
await R("02", 2, [[20000, "GC", N], [7000, "GA", N], [5000, "GC", V1]]);
await R("04", 1, [[5000, "S10", V1], [10000, "S10", N], [10000, "GC", N], [7000, "ET", N]]);
await R("05", 1, [[7000, "ET", N], [15000, "GC", N], [10000, "GC", N], [5000, "S10", N]]);
await R("05", 2, [[7000, "GA", N], [5000, "ET", N]]);
await R("09", 1, [[15000, "ET", V1], [22000, "ET", N]]);
await R("10", 1, [[10000, "GC", N], [15000, "GC", VI], [12000, "ET", VI]]);
await R("10", 2, [[5000, "GA", N], [12000, "GC", N], [5000, "S10", N], [5000, "ET", N]]);
// LRO: descarga dividida com baixa (2.500 + 2.479 = 4.979 → 5.000) e outra viagem ainda não conciliada
const especial = await viagem("LRO6G11", "Rafael", "2026-12-11", 1, [[5000, "GC", "Josi", [["Josi", 2500], ["Dinnei", 2479]]], [20000, "ET", "Josi"]]);
const pendente = await viagem("LRO6G11", "Rafael", "2026-12-12", 1, [[25000, "ET", "Cascão"]], "pendente");

const nav = await chromium.launch();
try {
  const entrar = async (u) => {
    const page = await (await nav.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    await page.goto(`${SITE}/login`);
    await page.locator('input[name="identificacao"]').fill(u.email);
    await page.locator('input[name="senha"]').fill(u.senha);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(`${SITE}/`);
    return page;
  };
  const pg = await entrar(uAdmin);
  const limpo = async (l) => (await l.innerText()).replace(/[\s\u00a0]+/g, " ");
  const base = `${SITE}/fretes?de=2026-12-01&ate=2026-12-31`;
  confere((await pg.getByRole("link", { name: "Fretes a receber" }).count()) >= 2 && !(await pg.getByText("Fretes a pagar").count()), "Menu e início dizem Fretes a receber");

  await pg.goto(`${SITE}/fretes`);
  const form = pg.getByRole("form", { name: "Ver por caminhão" });
  await form.locator("select").selectOption({ label: "RIT9C17" });
  await form.locator('[name="de"]').fill("2026-12-01");
  await form.locator('[name="ate"]').fill("2026-12-31");
  await form.getByRole("button", { name: "Ver" }).click();
  await pg.waitForURL(/caminhao=[0-9a-f-]{36}/);
  let t = await limpo(pg.getByLabel("Caminhões", { exact: true }));
  confere(t.includes("RIT9C17 251.000 6,78 R$ 12.550,00"), "RIT9C17 igual à planilha: 251.000 L, 6,78 viagens, R$ 12.550,00");
  t = (await limpo(pg.getByLabel("Postos 1"))) + (await limpo(pg.getByLabel("Postos 2")));
  confere(["Netinho R$ 8.100,00 162.000", "Fórmula V1 R$ 1.250,00 25.000", "TOTAL R$ 9.350,00 187.000", "Via light R$ 1.850,00 37.000", "Via iguaçu R$ 1.350,00 27.000", "TOTAL R$ 3.200,00 64.000"].every((x) => t.includes(x)), "Quadros dos postos iguais à planilha");
  const parciais = [];
  for (const d of ["02", "04", "05", "09", "10"]) if (/viagem parcial/.test(await pg.locator(`[data-dia="2026-12-${d}"]`).innerText())) parciais.push(d);
  confere(parciais.join() === "02,04,05,10", `Dias com viagem parcial marcados (${parciais}), dia 09 com carga cheia não`);
  if (process.env.FOTO) await pg.screenshot({ path: `${process.env.FOTO}-caminhao.png`, fullPage: true });

  await pg.goto(`${base}&posto=${postos["Via light"]}`);
  t = await limpo(pg.getByLabel("Planilha de descargas"));
  confere((await pg.locator("[data-linha]").count()) === 3 && /02\/12\/2026 RIT9C17 Daniel Bcax - shell 20\.000 Gasolina comum Via light Via light PED-\S+ Conciliado sem intercorrências R\$ 1\.000,00/.test(t), "Via light: todas as colunas pedidas, só as descargas dele");
  await pg.goto(`${base}&de=2026-12-04&posto=${postos[N]}`.replace("de=2026-12-01&", ""));
  const datas = await pg.locator("[data-linha] td:first-child").allInnerTexts();
  confere(datas[0] === "04/12/2026" && datas.join() === [...datas].sort().join(), "Netinho a partir de 04/12, em ordem de data");

  // Conciliação: pendente fica fora; baixa e divisão entre postos
  await pg.goto(`${base}&caminhao=${caminhoes["LRO6G11"]}`);
  t = await limpo(pg.locator("main"));
  confere(/Aguardando conciliação dos postos: 25\.000 L \(R\$ 1\.250,00\)/.test(t) && !(await pg.locator("[data-dia='2026-12-12']").count()), "Descarga não conciliada fica fora dos totais, com aviso");
  confere(/Dado baixa/.test(t) && /LRO6G11 25\.000 1 R\$ 1\.250,00/.test(t), "4.979 L divididos entre dois postos viram 5.000 L, sem cobrar duas vezes, e mostram a baixa");
  await admin.from("conciliacoes").update({ estado: "avancado_baixa" }).in("descarga_id", certo(await admin.from("descargas").select("id").eq("viagem_id", pendente)).map((d) => d.id));
  await pg.reload();
  confere(!(await pg.locator("[data-dia='2026-12-12']").count()), "Estado intermediário da conciliação ainda não entra");
  await admin.from("conciliacoes").update({ estado: "concluida" }).in("descarga_id", certo(await admin.from("descargas").select("id").eq("viagem_id", pendente)).map((d) => d.id));
  await pg.reload();
  confere((await pg.locator("[data-dia='2026-12-12']").count()) === 1, "Depois de conciliada, entra no frete");

  // Valor especial da viagem
  await pg.locator('select[name="viagem_id"]').selectOption(especial);
  await pg.locator('input[name="valor_litro"]').nth(1).fill("0,08");
  await pg.getByRole("button", { name: "Salvar valor especial" }).click();
  await pg.getByText("Valor especial salvo").waitFor();
  await pg.reload();
  confere(/LRO6G11 50\.000 2 R\$ 3\.250,00/.test(await limpo(pg.getByLabel("Caminhões", { exact: true }))), "Valor especial de R$ 0,08 só naquela viagem");
  if (process.env.FOTO) await pg.screenshot({ path: `${process.env.FOTO}-especial.png`, fullPage: true });
  await pg.getByRole("button", { name: "voltar ao valor geral" }).click();
  await pg.getByLabel("Viagens com valor especial").waitFor({ state: "detached" });
  confere(/LRO6G11 50\.000 2 R\$ 2\.500,00/.test(await limpo(pg.getByLabel("Caminhões", { exact: true }))), "Voltar ao valor geral");

  // Valor geral com data
  await pg.locator('input[name="valor_litro"]').first().fill("0,06");
  await pg.locator('input[name="vigente_desde"]').fill("2026-12-12");
  await pg.getByRole("button", { name: "Salvar valor geral" }).click();
  await pg.getByText("0,06").first().waitFor();
  await pg.reload();
  confere(/LRO6G11 50\.000 2 R\$ 2\.750,00/.test(await limpo(pg.getByLabel("Caminhões", { exact: true }))), "Novo valor geral vale só a partir da data escolhida");

  // Planilha
  const [baixa] = await Promise.all([pg.waitForEvent("download"), pg.getByRole("link", { name: "Baixar planilha" }).click()]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await baixa.path());
  const ws = wb.worksheets[0];
  confere(/^fretes-a-receber-lro6g11-2026-12-01/.test(baixa.suggestedFilename()) && ws.getCell(7, 1).value === "TOTAL" && ws.getCell(7, 5).value === 50000 && ws.getCell(7, 13).value === 2750, "Planilha baixada com as mesmas linhas e total");
  if (process.env.FOTO) {
    await pg.goto(base);
    await pg.screenshot({ path: `${process.env.FOTO}-geral.png`, fullPage: true });
  }

  // Permissões
  const pp = await entrar(uPosto);
  await pp.goto(`${SITE}/fretes`);
  confere(pp.url().includes("sem-permissao") && (await pp.request.get(`${SITE}/fretes/exportar`)).status() === 403, "Escritório de posto não abre a tela nem a planilha");
  const cli = createClient(SUPA, process.env.SUPABASE_PUBLISHABLE_KEY_LOCAL, { auth: { persistSession: false } });
  await cli.auth.signInWithPassword({ email: uPosto.email, password: uPosto.senha });
  const [a, b, c] = await Promise.all([cli.from("frete_tarifas").select("id"), cli.from("frete_especiais").select("id"), cli.rpc("fretes_linhas", { p_inicio: "2026-12-01", p_fim: "2026-12-31" })]);
  confere([a, b, c].every((r) => !r.data?.length), "No banco, o posto não lê valores nem fretes");
} catch (e) {
  falhas.push(`Erro: ${e.message}`);
  console.error(e);
} finally {
  await nav.close();
}
console.log(`\n${ok} verificações ok, ${falhas.length} falha(s).`);
if (falhas.length) {
  console.log(falhas.join("\n"));
  process.exit(1);
}
