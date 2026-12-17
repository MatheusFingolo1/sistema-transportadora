// Teste do estoque diário com o exemplo do Via light (segunda = ontem, terça = hoje).
// Roda SOMENTE contra o banco local e o site local. Uso: node tests/e2e-estoque.mjs
import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
const { chromium } = createRequire(import.meta.url)("playwright");

const URL_SITE = "http://localhost:3000";
const SUPA = "http://127.0.0.1:54321";
const admin = createClient(SUPA, process.env.SUPABASE_SECRET_KEY_LOCAL, { auth: { persistSession: false } });
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY_LOCAL;
let ok = 0;
const falhas = [];
const confere = (c, m) => (c ? (ok++, console.log("  ✔", m)) : (falhas.push(m), console.log("  ✘", m)));
const senha = () => randomBytes(9).toString("base64url");
const sufixo = Date.now().toString(36);
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const ontem = new Date(Date.now() - 27 * 3600e3).toISOString().slice(0, 10);
const br = (d) => d.split("-").reverse().join("/");

async function criarUsuario(email, perfil) {
  const s = senha();
  const { data, error } = await admin.auth.admin.createUser({ email, password: s, email_confirm: true });
  if (error) throw error;
  if (perfil) await admin.from("perfis").update(perfil).eq("id", data.user.id);
  return { id: data.user.id, email, senha: s };
}

console.log(`Preparando (segunda = ${ontem}, terça = ${hoje})...`);
const { data: admins } = await admin.from("perfis").select("id").eq("papel", "admin");
const uAdmin = await criarUsuario(`admin-est-${sufixo}@teste.local`, admins?.length ? { papel: "admin" } : null);
const { data: via } = await admin.from("postos").select("id").eq("nome", "Via light").single();
const uEsc = await criarUsuario(`escritorio-via-${sufixo}@teste.local`, { papel: "posto", posto_id: via.id });
const produtos = {};
for (const nome of ["Gasolina comum", "Diesel S-10", "Etanol", "Gasolina aditivada"]) {
  let { data } = await admin.from("produtos").select("id").eq("nome", nome).maybeSingle();
  if (!data) ({ data } = await admin.from("produtos").insert({ nome }).select("id").single());
  produtos[nome] = data.id;
}
// Descarga de segunda: KVR9813, motorista Daniel (GC 10.000 e ET 15.000 no Via light)
const { data: daniel } = await admin.from("motoristas").select("id, numero_acesso").eq("nome", "Daniel").single();
let { data: perfMot } = await admin.from("perfis").select("id, email").eq("motorista_id", daniel.id).maybeSingle();
const senhaMot = senha();
if (!perfMot) {
  const u = await criarUsuario(`motorista-${daniel.id}@motoristas.example.com`, { papel: "motorista", motorista_id: daniel.id });
  perfMot = { id: u.id, email: u.email };
}
await admin.auth.admin.updateUserById(perfMot.id, { password: senhaMot });
const { data: kvr } = await admin.from("caminhoes").select("id").eq("placa", "KVR9813").single();
const { data: base } = await admin.from("bases").select("id").limit(1).single();
const { data: viagem } = await admin
  .from("viagens")
  .insert({ data_retirada: ontem, motorista_id: daniel.id, caminhao_id: kvr.id, ordem: 1, status: "aprovada", aprovada_por: uAdmin.id, aprovada_em: new Date().toISOString() })
  .select("id")
  .single();
const { data: vb } = await admin.from("viagem_bases").insert({ viagem_id: viagem.id, ordem: 1, base_id: base.id, horario_previsto: "07:00" }).select("id").single();
const { data: ent } = await admin.from("viagem_entregas").insert({ viagem_id: viagem.id, viagem_base_id: vb.id, ordem: 1, posto_nota_id: via.id, posto_destino_id: via.id }).select("id").single();
const { data: itens } = await admin
  .from("viagem_itens")
  .insert([
    { viagem_id: viagem.id, entrega_id: ent.id, ordem: 1, produto_id: produtos["Gasolina comum"], volume_l: 10000, numero_pedido: "TESTE-GC" },
    { viagem_id: viagem.id, entrega_id: ent.id, ordem: 2, produto_id: produtos["Etanol"], volume_l: 15000, numero_pedido: "TESTE-ET" },
  ])
  .select("id, volume_l");
const mot = createClient(SUPA, PUB, { auth: { persistSession: false } });
await mot.auth.signInWithPassword({ email: perfMot.email, password: senhaMot });
for (const it of itens) {
  const { error } = await mot.rpc("registrar_descarga", {
    p_dados: { item_id: it.id, posto_nota_id: via.id, parcial: false, data_hora_descarga: `${ontem}T14:00:00-03:00`, destinos: [{ posto_id: via.id, volume_l: it.volume_l }] },
  });
  if (error) throw error;
}

const navegador = await chromium.launch();
async function entrar(u) {
  const page = await (await navegador.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  await page.goto(`${URL_SITE}/login`);
  await page.locator('input[name="identificacao"]').fill(u.email);
  await page.locator('input[name="senha"]').fill(u.senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(`${URL_SITE}/`);
  return page;
}

try {
  console.log("\n1) Administrador cadastra os 6 tanques do Via light");
  const pa = await entrar(uAdmin);
  const tanques = [
    [1, "Gasolina comum"],
    [2, "Diesel S-10"],
    [3, "Etanol"],
    [4, "Etanol"],
    [5, "Gasolina comum"],
    [6, "Gasolina aditivada"],
  ];
  for (const [n, prod] of tanques) {
    await pa.goto(`${URL_SITE}/informacoes/postos/${via.id}`);
    await pa.waitForLoadState("networkidle");
    const det = pa.locator("[data-incluir-tanque]");
    await det.locator('input[name="numero"]').fill(String(n));
    await det.locator('select[name="produto_id"]').selectOption({ label: prod });
    await det.locator('input[name="capacidade_l"]').fill("15.000");
    await det.getByRole("button", { name: "Incluir tanque" }).click();
    await pa.getByText("Tanque incluído.").waitFor();
  }
  await pa.reload();
  confere((await pa.locator("#tanques tbody tr").count()) === 6, "Via light com 6 tanques de 15.000 L");

  console.log("\n2) Administrador lança o estoque de 00:00 pela calculadora de pedido");
  async function calcular(data, valores, extra = {}) {
    await pa.goto(`${URL_SITE}/calculadora/${via.id}?data=${data}`);
    await pa.waitForLoadState("networkidle");
    for (const [i, v] of valores.entries()) await pa.getByLabel(`Tanque ${i + 1}`, { exact: true }).fill(v);
    for (const [rotulo, v] of Object.entries(extra)) await pa.getByLabel(rotulo, { exact: true }).fill(v);
  }
  await calcular(ontem, ["15.001", "9.718", "8.012", "6.533", "9.641", "9.179"]);
  confere((await pa.locator("body").innerText()).includes("Passa da capacidade em 1 L"), "Calculadora avisa na hora quando passa da capacidade");
  await pa.getByRole("button", { name: "Confirmado" }).click();
  await pa.getByText(/passa da capacidade de/).waitFor();
  confere(true, "Volume acima da capacidade do tanque é recusado ao confirmar");
  await calcular(ontem, ["10.776", "9.718", "8.012", "6.533", "9.641", "9.179"], { "Venda média Gasolina comum": "5000", "Chegada Gasolina comum": "10000" });
  const gcCalc = (await pa.locator('tr[data-produto="Gasolina comum"]').innerText()).replace(/\s+/g, " ");
  // GC: T1 10.776 + T5 9.641 = 20.417; cabe 30.000 − 20.417 = 9.583; depois 20.417 − 5.000 + 10.000 = 25.417; cabe depois 4.583
  confere(gcCalc.includes("20.417 L") && gcCalc.includes("9.583 L") && gcCalc.includes("25.417 L") && gcCalc.includes("4.583 L"), `Calculadora: GC estoque 20.417, cabe 9.583, depois 25.417, cabe depois 4.583 (${gcCalc})`);
  await pa.getByRole("button", { name: "Confirmado" }).click();
  await pa.getByText(/Confirmado: estoque das 00:00 de/).waitFor();
  confere(true, "Estoque de segunda confirmado pelo administrador");
  // venda diária fixa do posto
  await pa.goto(`${URL_SITE}/calculadora/${via.id}?data=${hoje}`);
  await pa.waitForLoadState("networkidle");
  await pa.getByLabel("Venda fixa Gasolina comum", { exact: true }).fill("5.000");
  await pa.getByLabel("Venda fixa Etanol", { exact: true }).fill("5200");
  await pa.getByRole("button", { name: "Salvar venda fixa" }).click();
  await pa.getByText(/Venda diária fixa salva/).waitFor();
  await pa.waitForTimeout(800);
  confere((await pa.getByLabel("Venda média Etanol", { exact: true }).inputValue()) === "5200", "Ao salvar a venda fixa, a venda do dia é preenchida na hora (sem recarregar)");
  await pa.goto(`${URL_SITE}/calculadora/${via.id}?data=${ontem}`);
  await pa.waitForLoadState("load");
  const etOntem = await pa.getByLabel("Venda média Etanol", { exact: true }).inputValue();
  const gcOntem = await pa.getByLabel("Venda média Gasolina comum", { exact: true }).inputValue();
  confere(etOntem === "5200" && gcOntem === "5000", `Dia já confirmado sem venda usa a venda fixa; venda digitada é mantida (etanol ${etOntem}, GC ${gcOntem})`);
  await calcular(hoje, ["13.040", "8.590", "11.449", "10.775", "11.452", "8.637"]);
  const vendaPadrao = await pa.getByLabel("Venda média Gasolina comum", { exact: true }).inputValue();
  const vendaEt = await pa.getByLabel("Venda média Etanol", { exact: true }).inputValue();
  confere(vendaPadrao === "5000" && vendaEt === "5200", "Venda diária fixa do posto já vem preenchida na calculadora");
  // relatório "o que cabe amanhã"
  await pa.goto(`${URL_SITE}/calculadora/amanha?data=${ontem}`);
  await pa.waitForLoadState("load");
  const rel = await pa.getByLabel("Relatório cabe amanhã").innerText();
  if (process.env.DEPURAR) console.log(rel);
  const blocoVia = rel.split("\n\n").find((b) => b.startsWith("Via light\n")) ?? "";
  confere(blocoVia.includes("GC: 4.583"), `Cabe amanhã: Via light GC 4.583 (${blocoVia.replace(/\n/g, " | ")})`);
  confere(/^(GA|ET|S-10): /m.test(blocoVia) && !/Diesel|Etanol/.test(blocoVia), "Cabe amanhã usa as siglas dos produtos");
  await pa.goto(`${URL_SITE}/calculadora/${via.id}?data=${hoje}`);
  await pa.waitForLoadState("load");
  // barra de postos na ordem pedida
  const nomesBarra = (await pa.locator("[data-barra-postos] a[href^='/calculadora/']").allInnerTexts()).map((t) => t.trim()).filter((t) => !/[←→]/.test(t));
  const esperado = ["Via light", "Via iguaçu", "Providência", "Cascão", "Dinnei", "Josi", "Nordeste petróleo", "Novo Sonap", "Parada certa", "Netinho", "Fórmula V1", "Queimados", "V1"];
  confere(esperado.every((n, i) => nomesBarra[i] === n), `Postos na ordem pedida (${nomesBarra.join(", ")})`);
  const { data: novo } = await admin.from("postos").insert({ nome: `Posto novo ${sufixo}`, motivo_alteracao: "teste" }).select("ordem").single();
  const { data: maxOrdem } = await admin.from("postos").select("ordem").order("ordem", { ascending: false }).limit(1).single();
  confere(novo.ordem === maxOrdem.ordem, "Posto novo vai para o fim da fila");
  await admin.from("postos").delete().eq("nome", `Posto novo ${sufixo}`);
  const hrefProx = await pa.locator("[data-proximo-posto]").getAttribute("href");
  const { data: iguacu } = await admin.from("postos").select("id").eq("nome", "Via iguaçu").single();
  confere(hrefProx === `/calculadora/${iguacu.id}?data=${hoje}`, "Botão de próximo posto leva ao Via iguaçu mantendo a data");
  await calcular(hoje, ["13.040", "8.590", "11.449", "10.775", "11.452", "8.637"]);
  await pa.getByRole("button", { name: "Confirmado" }).click();
  await pa.getByText(/Confirmado: estoque das 00:00 de/).waitFor();
  confere(true, "Estoque de terça confirmado pelo administrador");
  // alteração exige motivo
  await calcular(hoje, ["13.041", "8.590", "11.449", "10.775", "11.452", "8.637"]);
  await pa.getByRole("button", { name: "Confirmado" }).click();
  await pa.getByText(/Informe o motivo da alteração/).waitFor();
  confere(true, "Alterar estoque já lançado exige motivo");
  // previsão para amanhã (data futura permitida para o admin)
  const amanha = new Date(Date.now() + 21 * 3600e3).toISOString().slice(0, 10);
  await calcular(amanha, ["12.000", "8.000", "10.000", "10.000", "10.000", "8.000"]);
  await pa.getByRole("button", { name: "Confirmado" }).click();
  await pa.getByText(/Confirmado: estoque das 00:00 de/).waitFor();
  confere(true, "Administrador lança o estoque previsto de amanhã");

  console.log("\n2b) Escritório vê o estoque lançado e segue para a venda");
  const pe = await entrar(uEsc);
  await pe.goto(`${URL_SITE}/estoque`);
  await pe.waitForURL(`${URL_SITE}/estoque/${via.id}`);
  confere(true, "Escritório de um posto só vai direto para o estoque do posto");
  const lancado = (await pe.locator("[data-estoque-lancado]").innerText()).replace(/\s+/g, " ");
  confere(lancado.includes("13.040 L") && lancado.includes("8.637 L"), "Escritório vê o estoque de hoje lançado pelo administrador");
  confere((await pe.locator('input[name^="tanque_"]').count()) === 0, "Escritório não tem campos para lançar estoque");
  await pe.getByRole("link", { name: /Informar a venda de/ }).click();
  await pe.waitForURL(new RegExp(`/estoque/${via.id}/${ontem}`));
  await pe.waitForLoadState("networkidle");
  confere(true, "Escritório segue para a venda de ontem");

  const corpo = await pe.locator("body").innerText();
  const linha = async (prod) => (await pe.locator("tr", { hasText: prod }).first().innerText()).replace(/\s+/g, " ");
  const gc = await linha("Gasolina comum");
  confere(gc.includes("20.417 L") && gc.includes("10.000 L") && gc.includes("24.492 L") && gc.includes("5.925 L"), `Gasolina comum: 20.417 + 10.000 − 24.492 = 5.925 (${gc})`);
  const et = await linha("Etanol");
  confere(et.includes("14.545 L") && et.includes("15.000 L") && et.includes("22.224 L") && et.includes("7.321 L"), `Etanol: 14.545 + 15.000 − 22.224 = 7.321 (${et})`);
  const s10 = await linha("Diesel S-10");
  confere(s10.includes("1.128 L"), `Diesel S-10: 9.718 − 8.590 = 1.128 (${s10})`);
  const ga = await linha("Gasolina aditivada");
  confere(ga.includes("542 L"), `Gasolina aditivada: 9.179 − 8.637 = 542 (${ga})`);
  confere(corpo.includes("Conciliar"), "Descargas de segunda aparecem com o link para conciliar");

  console.log("\n3) Escritório informa a venda de segunda");
  await pe.getByLabel("Venda Gasolina comum").fill("5925");
  await pe.getByLabel("Venda Etanol").fill("7300");
  await pe.getByLabel("Venda Diesel S-10").fill("1128");
  await pe.getByLabel("Venda Gasolina aditivada").fill("550");
  await pe.getByRole("button", { name: "Salvar vendas" }).click();
  await pe.getByText("Vendas registradas.").waitFor();
  confere((await linha("Gasolina comum")).includes("Bateu"), "Gasolina comum: venda bateu");
  confere((await linha("Etanol")).includes("Falta de 21 L"), "Etanol: venda informada 7.300 x estimada 7.321 = falta de 21 L");
  confere((await linha("Gasolina aditivada")).includes("Sobra de 8 L"), "Gasolina aditivada: 550 x 542 = sobra de 8 L");
  await pe.getByLabel("Venda Etanol").fill("7321");
  await pe.getByRole("button", { name: "Salvar vendas" }).click();
  await pe.getByText(/informe o motivo/).waitFor();
  confere(true, "Corrigir venda já registrada exige motivo");

  console.log("\n4) Estoque geral estimado e permissões");
  await pe.goto(`${URL_SITE}/estoque/${via.id}`);
  const atual = (await pe.locator("section", { hasText: "Estoque geral estimado" }).innerText()).replace(/\s+/g, " ");
  confere(atual.includes("24.492 L"), "Estoque geral estimado parte da última medição");
  const cli = createClient(SUPA, PUB, { auth: { persistSession: false } });
  await cli.auth.signInWithPassword({ email: uEsc.email, password: uEsc.senha });
  const { data: outros } = await cli.from("estoque_medicoes").select("posto_id").neq("posto_id", via.id);
  confere(!outros?.length, "Escritório só vê as medições do próprio posto");
  const { data: medDia } = await admin.from("estoque_medicoes").select("id").eq("posto_id", via.id).eq("data", hoje).single();
  const { data: mudou } = await cli.from("estoque_medicoes").update({ observacoes: "x" }).eq("id", medDia.id).select("id");
  const { error: eIns } = await cli.from("estoque_medicoes").insert({ posto_id: via.id, data: "2020-01-01" });
  confere(!mudou?.length && !!eIns, "Escritório não lança nem altera o estoque pelo banco");
  const { data: tq } = await cli.from("posto_tanques").update({ capacidade_l: 99999 }).eq("posto_id", via.id).select("id");
  confere(!tq?.length, "Escritório não altera os tanques");
  const { error: eDel } = await cli.from("estoque_vendas").delete().eq("posto_id", via.id);
  confere(!!eDel, "Venda informada não pode ser apagada");

  console.log("\n5) Exportar planilha");
  await pe.goto(`${URL_SITE}/estoque/${via.id}`);
  const ano = hoje.slice(0, 4);
  const [down] = await Promise.all([pe.waitForEvent("download"), pe.getByRole("link", { name: `Baixar planilha ${ano}` }).click()]);
  const caminho = `/tmp/planilha-teste-${sufixo}.xlsx`;
  await down.saveAs(caminho);
  confere(down.suggestedFilename() === `estoque-vendas-via-light-${ano}.xlsx`, `Arquivo baixado: ${down.suggestedFilename()}`);
  const ExcelJS = createRequire(import.meta.url)("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(caminho);
  const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
  const ws = wb.getWorksheet(`${MESES[Number(ontem.slice(5, 7)) - 1]} ${ontem.slice(0, 4)}`);
  confere(!!ws, `Aba do mês: ${wb.worksheets.map((w) => w.name).join(", ")}`);
  const titulos = ws.getRow(2).values;
  const grupos = ws.getRow(1).values;
  const linhaOntem = ws.getRow(Number(ontem.slice(8, 10)) + 2).values;
  // coluna do produto dentro de um grupo
  const col = (grupo, prod) => {
    let g = grupos.findIndex((v) => typeof v === "string" && v.startsWith(grupo));
    for (let c = g; c < titulos.length; c++) if (typeof titulos[c] === "string" && titulos[c].startsWith(prod)) return c;
    return -1;
  };
  const v = (grupo, prod) => linhaOntem[col(grupo, prod)];
  confere(v("VENDA INFORMADA", "GASOLINA COMUM") === 5925 && v("VENDA INFORMADA", "ETANOL") === 7300, "Planilha: venda informada de segunda");
  confere(v("VENDA CALCULADA", "GASOLINA COMUM") === 5925 && v("VENDA CALCULADA", "ETANOL") === 7321, "Planilha: venda calculada pelo estoque");
  confere(v("DIFERENÇA", "ETANOL") === -21 && v("DIFERENÇA", "GASOLINA ADITIVADA") === 8, "Planilha: diferença −21 (etanol) e +8 (aditivada)");
  confere(v("ESTOQUE 00:00 POR PRODUTO", "GASOLINA COMUM") === 20417 && String(titulos[col("ESTOQUE 00:00 POR PRODUTO", "GASOLINA COMUM")]).includes("T1+T5"), "Planilha: estoque 00:00 de gasolina comum (T1+T5) = 20.417");
  confere(v("ESTOQUE 00:00 POR TANQUE", "T1 ") === 10776, "Planilha: estoque do tanque 1 = 10.776");
  confere(v("CHEGADA", "GASOLINA COMUM") === 10000 && v("CHEGADA", "ETANOL") === 15000, "Planilha: chegadas de segunda");
  confere(!titulos.some((t) => typeof t === "string" && /VALOR|R\$|DINHEIRO/.test(t)), "Planilha sem valores em dinheiro");
  const { data: outroPosto } = await admin.from("postos").select("id").neq("id", via.id).limit(1).single();
  const r = await pe.request.get(`${URL_SITE}/estoque/${outroPosto.id}/exportar`);
  confere(r.status() === 404, "Escritório não baixa a planilha de outro posto");

  console.log("\n6) Descarga retroativa lançada pelo administrador");
  // dia antes de ontem: estoque sobe sem descarga -> aviso; depois admin lança descarga
  const anteontem = new Date(Date.now() - 51 * 3600e3).toISOString().slice(0, 10);
  await calcular(anteontem, ["5.000", "9.718", "8.012", "6.533", "5.000", "9.179"]);
  await pa.getByRole("button", { name: "Confirmado" }).click();
  await pa.getByText(/Confirmado: estoque das 00:00 de/).waitFor();
  // GC: 10.000 em anteontem -> 20.417 em ontem = subiu 10.417 sem descarga
  await pa.goto(`${URL_SITE}/estoque/${via.id}/${anteontem}`);
  await pa.waitForLoadState("networkidle");
  const gcAviso = (await pa.locator("tr", { hasText: "Gasolina comum" }).first().innerText()).replace(/\s+/g, " ");
  confere(gcAviso.includes("Descarga não registrada") && gcAviso.includes("10.417 L") && !gcAviso.includes("-10.417"), `Negativo vira aviso de descarga não registrada (${gcAviso})`);
  const desc = pa.locator("[data-lancar-descarga]");
  await desc.getByLabel("Produto da descarga").selectOption({ label: "Gasolina comum" });
  await desc.getByLabel("Volume da descarga").fill("10.500");
  await desc.getByLabel("Horário da descarga").fill("15:30");
  await desc.getByLabel("Nota fiscal").fill("123456");
  await desc.getByRole("button", { name: "Lançar descarga" }).click();
  await pa.getByText(/Descarga lançada\. Ela já entra/).waitFor();
  await pa.reload();
  const gcOk = (await pa.locator("tr", { hasText: "Gasolina comum" }).first().innerText()).replace(/\s+/g, " ");
  // 10.000 + 10.500 − 20.417 = 83
  confere(gcOk.includes("10.500 L") && gcOk.includes("83 L") && !gcOk.includes("Descarga não registrada"), `Com a descarga lançada a conta fecha: 10.000 + 10.500 − 20.417 = 83 (${gcOk})`);
  const { data: man } = await cli.from("descargas_manuais").select("id").eq("posto_id", via.id);
  confere(man?.length === 1, "Escritório vê a descarga lançada pelo administrador");
  const { error: eMan } = await cli.from("descargas_manuais").insert({ posto_id: via.id, produto_id: produtos["Gasolina comum"], volume_l: 1, data_hora_descarga: new Date().toISOString() });
  confere(!!eMan, "Escritório não lança descarga manual");
  // cancelar
  await pa.getByText("Cancelar", { exact: true }).click();
  await pa.getByLabel("Motivo do cancelamento").fill("teste de cancelamento");
  await pa.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await pa.getByText("cancelada", { exact: true }).waitFor();
  await pa.reload();
  const gcCanc = (await pa.locator("tr", { hasText: "Gasolina comum" }).first().innerText()).replace(/\s+/g, " ");
  confere(gcCanc.includes("Descarga não registrada"), "Descarga cancelada sai da conta");
} catch (e) {
  falhas.push(`Erro: ${e.message}`);
  console.error(e);
} finally {
  await navegador.close();
}
console.log(`\n${ok} verificações ok, ${falhas.length} falha(s).`);
if (falhas.length) process.exit(1);
