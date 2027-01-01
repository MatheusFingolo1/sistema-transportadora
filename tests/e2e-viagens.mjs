// Teste de ponta a ponta da programação de viagens, relatório do motorista e conciliação.
// Roda SOMENTE contra o banco local (npx supabase start) e o site local (http://localhost:3000).
// Uso: node tests/e2e-viagens.mjs
import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const URL_SITE = "http://localhost:3000";
const SUPA = "http://127.0.0.1:54321";
const SECRET = process.env.SUPABASE_SECRET_KEY_LOCAL;
if (!SECRET) throw new Error("Defina SUPABASE_SECRET_KEY_LOCAL com a chave secreta do Supabase LOCAL.");
const admin = createClient(SUPA, SECRET, { auth: { persistSession: false } });

let ok = 0;
const falhas = [];
function confere(cond, msg) {
  if (cond) {
    ok++;
    console.log("  ✔", msg);
  } else {
    falhas.push(msg);
    console.log("  ✘", msg);
  }
}

const senha = () => randomBytes(9).toString("base64url");
const sufixo = Date.now().toString(36);

async function criarUsuario(email, perfil) {
  const s = senha();
  const { data, error } = await admin.auth.admin.createUser({ email, password: s, email_confirm: true });
  if (error) throw error;
  if (perfil) {
    const { error: e2 } = await admin.from("perfis").update(perfil).eq("id", data.user.id);
    if (e2) throw e2;
  }
  return { id: data.user.id, email, senha: s };
}

async function informarEstoque(pg, inicial, descarga, final) {
  await pg.locator('input[name="estoque_inicial_l"]').fill(String(inicial));
  await pg.locator('input[name="estoque_descarga_l"]').fill(String(descarga));
  await pg.locator('input[name="estoque_final_l"]').fill(String(final));
  await pg.getByRole("button", { name: "Salvar estoque" }).click();
  await pg.getByText("Estoque registrado.").waitFor({ state: "attached" });
}

// ---------------------------------------------------------------- preparação
console.log("Preparando dados de teste no banco LOCAL...");
const { data: admins } = await admin.from("perfis").select("id").eq("papel", "admin");
const usuarioAdmin = await criarUsuario(`admin-${sufixo}@teste.local`, admins?.length ? { papel: "admin" } : null);
const { data: motoristaDaniel } = await admin.from("motoristas").select("id, numero_acesso").eq("nome", "Daniel").single();
const numero = motoristaDaniel.numero_acesso ?? "00123";
if (!motoristaDaniel.numero_acesso) await admin.from("motoristas").update({ numero_acesso: numero }).eq("id", motoristaDaniel.id);
const { data: perfMot } = await admin.from("perfis").select("id, email").eq("motorista_id", motoristaDaniel.id);
let usuarioMotorista;
if (perfMot?.length) {
  usuarioMotorista = { id: perfMot[0].id, email: perfMot[0].email, senha: senha() };
  await admin.auth.admin.updateUserById(perfMot[0].id, { password: usuarioMotorista.senha });
} else {
  usuarioMotorista = await criarUsuario(`motorista-${motoristaDaniel.id}@motoristas.example.com`, { papel: "motorista", motorista_id: motoristaDaniel.id });
}
const { data: postos } = await admin.from("postos").select("id, nome").order("nome").limit(3);
const [postoA, postoB, postoC] = postos;
const escA = await criarUsuario(`escritorio-a-${sufixo}@teste.local`, { papel: "posto", posto_id: postoA.id });
const escC = await criarUsuario(`escritorio-c-${sufixo}@teste.local`, { papel: "posto", posto_id: postoC.id });
for (const nome of ["Gasolina comum (teste)", "Diesel S10 (teste)"]) {
  const { data } = await admin.from("produtos").select("id").eq("nome", nome);
  if (!data?.length) await admin.from("produtos").insert({ nome });
}
const { data: base } = await admin.from("bases").select("id, nome").order("nome").limit(1).single();
const { data: kvr } = await admin.from("caminhoes").select("id").eq("placa", "KVR9813").single();
console.log(`Postos: A=${postoA.nome}, B=${postoB.nome}, C=${postoC.nome}; base ${base.nome}`);

const navegador = await chromium.launch();
async function entrar(email, s, motorista = false) {
  const ctx = await navegador.newContext({ viewport: { width: 1300, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: URL_SITE });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(`${URL_SITE}/login`);
  if (motorista) await page.getByRole("button", { name: "Motorista" }).click();
  await page.locator('input[name="identificacao"]').fill(email);
  await page.locator('input[name="senha"]').fill(s);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(`${URL_SITE}/`);
  return page;
}

try {
  // ------------------------------------------------------------ administrador
  console.log("\n1) Administrador programa a viagem");
  const pa = await entrar(usuarioAdmin.email, usuarioAdmin.senha);
  await pa.goto(`${URL_SITE}/viagens/nova`);
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  await pa.locator('input[type="date"]').first().fill(hoje);
  await pa.getByLabel("Motorista", { exact: true }).selectOption({ label: "Daniel" });
  await pa.getByLabel("Caminhão e placa").selectOption(kvr.id);

  // Quantidade de bases: aumenta e diminui sem perder dados
  await pa.getByRole("button", { name: "Aumentar bases" }).click();
  confere((await pa.locator("[data-bloco-base]").count()) === 2, "Quantidade de bases = 2 cria dois blocos");
  await pa.getByRole("button", { name: "Diminuir bases" }).click();
  confere((await pa.locator("[data-bloco-base]").count()) === 1, "Diminuir bases remove o bloco vazio");

  await pa.getByLabel("Base de retirada 1").selectOption(base.id);
  await pa.getByLabel("Horário previsto 1").fill("07:00");
  await pa.getByLabel("Posto da nota 1.1").selectOption(postoA.id);
  await pa.getByLabel("Produto 1.1.1").selectOption({ label: "Gasolina comum (teste)" });
  await pa.getByLabel("Volume 1.1.1").fill("12000");
  await pa.getByLabel("Pedido 1.1.1").fill("PED-A-1");
  await pa.getByRole("button", { name: "+ adicionar posto nesta base" }).click();
  await pa.getByLabel("Posto da nota 1.2").selectOption(postoB.id);
  await pa.locator('[data-entrega="1.2"]').getByLabel("Não").check();
  await pa.getByLabel("Posto que recebe 1.2").selectOption(postoC.id);
  await pa.getByLabel("Tratamento 1.2").selectOption("devolucao");
  await pa.getByLabel("Posto da devolução 1.2").selectOption(postoB.id);
  await pa.getByLabel("Pedido original 1.2").fill("ORIG-9");
  await pa.getByLabel("Produto 1.2.1").selectOption({ label: "Gasolina comum (teste)" });
  await pa.getByLabel("Volume 1.2.1").fill("14000");
  await pa.getByLabel("Pedido 1.2.1").fill("PED-B-7");

  const conferencia = pa.getByLabel("Conferência");
  confere(/ultrapassa a capacidade do caminhão/.test(await conferencia.innerText()), "26.000 L no KVR9813 mostra erro de capacidade");
  confere(await pa.getByRole("button", { name: "Aprovar programação" }).isDisabled(), "Aprovar fica bloqueado com erro de capacidade");

  await pa.getByLabel("Volume 1.2.1").fill("13000");
  await pa.getByRole("button", { name: "Sugerir distribuição" }).click();
  confere(/Sugestão aplicada/.test(await pa.locator("body").innerText()), "Sugestão de distribuição 12.000 + 13.000 encontrada");
  confere(/Tudo certo/.test(await conferencia.innerText()), "Conferência sem erros após a distribuição");

  // Conflito de produto num compartimento
  await pa.getByRole("button", { name: "+ adicionar produto" }).nth(1).click();
  await pa.getByLabel("Produto 1.2.2").selectOption({ label: "Diesel S10 (teste)" });
  await pa.getByLabel("Volume 1.2.2").fill("1000");
  await pa.getByLabel("Pedido 1.2.2").fill("PED-B-7");
  const comp1 = pa.locator('[data-compartimento="1"]');
  await comp1.getByRole("button", { name: "+ colocar produto neste compartimento" }).click();
  await comp1.getByLabel("Produto do compartimento 1").last().selectOption({ index: 3 });
  await comp1.getByLabel("Volume no compartimento 1").last().fill("1000");
  const txt = await conferencia.innerText();
  if (process.env.DEPURAR) console.log(txt);
  confere(/produtos diferentes no mesmo compartimento/.test(txt), "Produto diferente no mesmo compartimento gera erro");
  confere(/passa 1\.000 L da capacidade/.test(txt), "Compartimento acima da capacidade gera erro");
  // remove a linha de diesel
  await pa.locator('[data-entrega="1.2"] button[title="Remover produto"]').last().click();
  confere(/Tudo certo/.test(await conferencia.innerText()), "Ao remover a linha, a distribuição volta a ficar válida");

  const previa = await pa.getByLabel("Prévia da mensagem").innerText();
  confere(previa.includes("PED-A-1") && previa.includes("PED-B-7"), "Mensagem traz os números de pedido separados");
  if (process.env.DEPURAR) console.log(previa);
  confere(previa.includes(`Nota do ${postoB.nome} vai cair no ${postoC.nome}`), "Mensagem mostra a troca de nota entre postos");
  confere(/^Motorista .+ retira /m.test(previa) && /^Viagem \d/m.test(previa), "Mensagem curta: motorista, placa e viagem");
  confere(/^07:00 na base /m.test(previa) && !previa.includes("COMPARTIMENTOS"), "Mensagem mostra o horário na base, sem compartimentos");
  await pa.getByRole("button", { name: "Copiar mensagem" }).click();
  const copiado = await pa.evaluate(() => navigator.clipboard.readText());
  confere(copiado === previa.trim() || copiado.includes("PED-A-1"), "Botão Copiar mensagem copia o texto");

  await pa.getByRole("button", { name: "Aprovar programação" }).click();
  await pa.waitForURL(/\/viagens\/[0-9a-f-]{36}$/);
  const idViagem = pa.url().split("/").pop();
  confere(/Aprovada/.test(await pa.locator("h1").innerText()), "Programação aprovada");
  confere(/Distribuição aprovada pelos compartimentos/.test(await pa.locator("body").innerText()), "Distribuição aprovada fica guardada");

  // Alteração após aprovação exige motivo
  await pa.goto(`${URL_SITE}/viagens/${idViagem}/editar`);
  await pa.getByRole("button", { name: /Salvar alterações/ }).click();
  await pa.getByText("Informe o motivo da alteração").waitFor();
  confere(true, "Alterar viagem aprovada sem motivo é recusado");
  await pa.locator("textarea").first().fill("Chegar cedo");
  await pa.getByLabel("Motivo da alteração").fill("Pedido do posto");
  await pa.getByRole("button", { name: /Salvar alterações/ }).click();
  await pa.waitForURL(`${URL_SITE}/viagens/${idViagem}`);
  const corpo = await pa.locator("body").innerText();
  confere(/Alterada após aprovação/.test(corpo) && /Pedido do posto/.test(corpo), "Versão anterior guardada com autor e motivo");

  // ---------------------------------------------------------------- motorista
  console.log("\n2) Motorista registra a descarga parcial / em outro posto");
  const pm = await entrar(numero, usuarioMotorista.senha, true);
  await pm.goto(`${URL_SITE}/viagens`);
  confere((await pm.locator(`a[href="/viagens/${idViagem}"]`).count()) === 1, "Motorista vê a viagem aprovada");
  await pm.goto(`${URL_SITE}/viagens/${idViagem}`);
  await pm.getByRole("link", { name: /Registrar descarga/ }).first().click();
  await pm.waitForURL(/descarga\//);
  await pm.getByLabel("Parcial").check();
  await pm.getByLabel("Posto que recebeu 1").selectOption(postoA.id);
  await pm.getByLabel("Litros descarregados 1").fill("5000");
  await pm.getByRole("button", { name: "+ descarreguei também em outro posto" }).click();
  await pm.getByLabel("Posto que recebeu 2").selectOption(postoC.id);
  await pm.getByLabel("Litros descarregados 2").fill("7000");
  confere(/manifestar antes da conciliação/.test(await pm.locator("body").innerText()), "Aviso de manifestação obrigatória aparece");
  await pm.getByRole("button", { name: "Agora" }).click();
  await pm.locator("textarea").fill("Tanque do posto A cheio; restante descarregado no posto C.");
  await pm.getByRole("button", { name: "Enviar relatório" }).click();
  await pm.waitForURL(/\/descargas\//);
  const idDescarga = pm.url().split("/").pop().split("?")[0];
  confere(/Foto da nota fiscal pendente/.test(await pm.locator("body").innerText()), "Foto da nota aparece como pendente");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  writeFileSync("/tmp/nota-teste.png", png);
  await pm.getByLabel("Foto da nota fiscal").setInputFiles("/tmp/nota-teste.png");
  await pm.getByRole("button", { name: "Enviar foto" }).click();
  await pm.getByText("nota-teste.png").waitFor();
  confere(true, "Motorista anexou a foto da nota");
  confere(/Diferenças encontradas/.test(await pm.locator("body").innerText()), "Relatório destaca as diferenças com a programação");

  // --------------------------------------------------------------- escritórios
  console.log("\n3) Escritórios conciliam");
  const pc = await entrar(escC.email, escC.senha);
  await pc.goto(`${URL_SITE}/conciliacao`);
  confere((await pc.locator("tbody tr").count()) >= 1, "Escritório do posto C (que recebeu) vê a solicitação");
  await pc.locator("tbody tr a").first().click();
  await pc.waitForURL(/\/conciliacao\/[0-9a-f-]{36}$/);
  await pc.waitForLoadState("networkidle");
  await pc.locator('select[name="estado"]').selectOption("concluida");
  await pc.locator('textarea[name="comentario"]').first().fill("Recebemos 7.000 L.");
  await pc.getByRole("button", { name: "Atualizar estado" }).click();
  await pc.getByText(/manifestação do escritório do posto indicado na nota/i).first().waitFor();
  confere(/Pendente de recebimento/.test(await pc.locator("h1").innerText()), "Sem a manifestação do posto da nota, não conclui");

  const pA = await entrar(escA.email, escA.senha);
  await pA.goto(`${URL_SITE}/viagens/${idViagem}`);
  const textoA = await pA.locator("body").innerText();
  confere(!textoA.includes("PED-B-7"), "Escritório A não vê a entrega do posto B");
  await pA.goto(`${URL_SITE}/conciliacao`);
  await pA.locator("tbody tr a").first().click();
  await pA.waitForURL(/\/conciliacao\/[0-9a-f-]{36}$/);
  await pA.waitForLoadState("networkidle");
  confere(/Manifestação pendente/.test(await pA.locator("body").innerText()), "Escritório da nota vê a manifestação pendente");
  await pA.locator('select[name="manif_posto_descarga_id"]').selectOption(postoC.id);
  await pA.locator('input[name="manif_volume_recebido_l"]').fill("5000");
  await pA.locator('input[name="manif_volume_outro_posto_l"]').fill("7000");
  await pA.locator('select[name="manif_destino_saldo"]').selectOption("baixa");
  await pA.locator('select[name="manif_posto_envolvido_id"]').selectOption(postoC.id);
  await pA.locator('textarea[name="manif_justificativa"]').fill("Tanque cheio. Será dada baixa no posto C.");
  await pA.getByRole("button", { name: "Registrar manifestação" }).click();
  await pA.getByText("Registrada em").waitFor();
  confere(true, "Manifestação registrada pelo escritório da nota");
  await informarEstoque(pA, 9000, 5000, 8000);
  await pA.locator('select[name="estado"]').selectOption("avancado_baixa");
  await pA.locator('textarea[name="comentario"]').first().fill("Baixa registrada.");
  await pA.getByRole("button", { name: "Atualizar estado" }).click();
  await pA.getByText("Estado atualizado.").waitFor();
  confere(/avançado ou dado baixa/.test(await pA.locator("h1").innerText()), "Estado roxo com nome em texto");
  await pA.locator('select[name="estado"]').selectOption("concluida");
  await pA.locator('textarea[name="comentario"]').first().fill("Conciliado.");
  await pA.getByRole("button", { name: "Atualizar estado" }).click();
  await pA.locator("h1", { hasText: "Conciliação executada" }).waitFor();
  confere(/Conciliação executada/.test(await pA.locator("h1").innerText()), "Estado verde: conciliação executada");
  const linha = await pA.locator("body").innerText();
  confere(/Mudança de estado/.test(linha) && /Manifestação do escritório/.test(linha), "Linha do tempo registra estado e manifestação");

  await pc.reload();
  await pc.waitForLoadState("networkidle");
  await pc.locator('select[name="estado"]').selectOption("concluida");
  await pc.locator('textarea[name="comentario"]').first().fill("Recebemos 7.000 L.");
  await pc.getByRole("button", { name: "Atualizar estado" }).click();
  await pc.getByText("Informe o estoque inicial, a descarga e o estoque final do produto antes de concluir a conciliação.").waitFor();
  confere(/Pendente de recebimento/.test(await pc.locator("h1").innerText()), "Sem estoque inicial, descarga e estoque final, não conclui");
  await pc.goto(`${URL_SITE}/conciliacao`);
  confere(/Informar estoque inicial, descarga e estoque final/.test(await pc.locator("tbody").innerText()), "A lista avisa que falta informar o estoque");
  await pc.goBack();
  await pc.waitForLoadState("networkidle");
  await informarEstoque(pc, 10000, 6900, 20000);
  let est = await pc.locator("[data-estoque-conciliacao]").innerText();
  confere(/diferente da informada pelo motorista \(7\.000 L\)/.test(est) && /não fecha/.test(est), "Descarga diferente da do motorista e conta que não fecha são destacadas");
  await pc.reload();
  await pc.waitForLoadState("networkidle");
  await pc.getByText("Corrigir estoque").click();
  await pc.locator('input[name="motivo_alteracao"]').fill("Erro de digitação");
  await informarEstoque(pc, 10000, 7000, 12000);
  await pc.reload();
  await pc.waitForLoadState("networkidle");
  est = await pc.locator("[data-estoque-conciliacao]").innerText();
  confere(/Venda calculada do dia\s*5\.000 L/i.test(est) && !/diferente/.test(est), "Correção com motivo recalcula a venda do dia (5.000 L)");
  confere(/Antes: inicial 10\.000 L, descarga 6\.900 L, final 20\.000 L/.test(await pc.locator("body").textContent()), "Linha do tempo guarda os valores anteriores");
  await pc.locator('select[name="estado"]').selectOption("concluida");
  await pc.locator('textarea[name="comentario"]').first().fill("Recebemos 7.000 L.");
  await pc.getByRole("button", { name: "Atualizar estado" }).click();
  await pc.getByText("Estado atualizado.").waitFor();
  confere(true, "Depois da manifestação, o posto que recebeu conclui");

  // Permissões diretas no banco
  console.log("\n4) Permissões no banco");
  const cli = createClient(SUPA, process.env.SUPABASE_PUBLISHABLE_KEY_LOCAL, { auth: { persistSession: false } });
  await cli.auth.signInWithPassword({ email: escC.email, password: escC.senha });
  const { data: vs } = await cli.from("viagem_versoes").select("id");
  confere(!vs?.length, "Escritório não lê as versões da programação");
  const { error: eIns } = await cli.from("descargas").insert({ viagem_id: idViagem, item_id: idViagem, posto_nota_id: postoA.id, produto_id: postoA.id, parcial: false, data_hora_descarga: new Date().toISOString() });
  confere(!!eIns, "Escritório não grava descarga diretamente");
  const { data: upd } = await cli.from("viagens").update({ observacoes: "x" }).eq("id", idViagem).select("id");
  confere(!upd?.length, "Escritório não altera a viagem");
  const { error: eDel } = await cli.from("conciliacao_eventos").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  confere(!!eDel, "Ninguém apaga a linha do tempo da conciliação");
  await cli.auth.signOut();
  await cli.auth.signInWithPassword({ email: usuarioMotorista.email, password: usuarioMotorista.senha });
  const { data: rasc } = await cli.from("viagens").select("id").eq("status", "rascunho");
  confere(!rasc?.length, "Motorista não vê rascunhos");
} catch (e) {
  falhas.push(`Erro: ${e.message}`);
  console.error(e);
} finally {
  await navegador.close();
}
console.log(`\n${ok} verificações ok, ${falhas.length} falha(s).`);
if (falhas.length) {
  console.log(falhas.join("\n"));
  process.exit(1);
}
