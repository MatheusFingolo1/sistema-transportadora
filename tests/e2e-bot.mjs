// Teste do bot de WhatsApp (simulador, central e webhook) SEM a IA ligada.
// Roda SOMENTE contra o banco local e o site local, iniciado com
// WHATSAPP_APP_SECRET=segredo-teste WHATSAPP_VERIFY_TOKEN=verifica-teste BOT_ATRASO_MIN=0 BOT_ATRASO_MAX=0 (sem ANTHROPIC_API_KEY).
// Uso: node tests/e2e-bot.mjs
import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
import { createHmac, randomBytes } from "node:crypto";
const { chromium } = createRequire(import.meta.url)("playwright");

const URL_SITE = "http://localhost:3000";
const SECRET = process.env.SUPABASE_SECRET_KEY_LOCAL;
if (!SECRET) throw new Error("Defina SUPABASE_SECRET_KEY_LOCAL.");
const admin = createClient("http://127.0.0.1:54321", SECRET, { auth: { persistSession: false } });

let ok = 0;
const falhas = [];
const confere = (c, m) => (c ? (ok++, console.log("  ✔", m)) : (falhas.push(m), console.log("  ✘", m)));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const sufixo = Date.now().toString(36);

// ------------------------------------------------------------- preparação
const senha = randomBytes(9).toString("base64url");
const { data: u, error: eu } = await admin.auth.admin.createUser({ email: `admin-bot-${sufixo}@teste.local`, password: senha, email_confirm: true });
if (eu) throw eu;
await admin.from("perfis").update({ papel: "admin" }).eq("id", u.user.id);
const { data: daniel } = await admin.from("motoristas").select("id, nome").eq("nome", "Daniel").single();
await admin.from("bot_conversas").delete().eq("telefone", `simulador-${daniel.id}`);
const tel = `55219${String(Date.now()).slice(-8)}`;
const { error: et } = await admin.from("motoristas").update({ telefone: tel, motivo_alteracao: "teste bot" }).eq("id", daniel.id);
confere(!et, `celular gravado no motorista (${et?.message ?? "ok"})`);
const { error: etInv } = await admin.from("motoristas").update({ telefone: "123", motivo_alteracao: "teste bot" }).eq("id", daniel.id);
confere(!!etInv, "banco recusa celular inválido");

const { data: postos } = await admin.from("postos").select("id, nome").order("nome").limit(2);
const { data: base } = await admin.from("bases").select("id").limit(1).single();
let { data: produto } = await admin.from("produtos").select("id, nome").limit(1).maybeSingle();
if (!produto) produto = (await admin.from("produtos").insert({ nome: "Diesel S10 (teste)" }).select("id, nome").single()).data;
const { data: cam } = await admin.from("caminhoes").select("id").limit(1).single();
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const { data: viagem, error: ev } = await admin
  .from("viagens")
  .insert({ data_retirada: hoje, motorista_id: daniel.id, caminhao_id: cam.id, ordem: 9, status: "aprovada", aprovada_por: u.user.id, aprovada_em: new Date().toISOString(), mensagem: "Programação de teste do bot", motivo_alteracao: "teste bot" })
  .select("id")
  .single();
if (ev) throw ev;
const { data: vb } = await admin.from("viagem_bases").insert({ viagem_id: viagem.id, ordem: 1, base_id: base.id }).select("id").single();
const { data: ent, error: ee } = await admin.from("viagem_entregas").insert({ viagem_id: viagem.id, viagem_base_id: vb.id, ordem: 1, posto_nota_id: postos[0].id, posto_destino_id: postos[0].id }).select("id").single();
if (ee) throw ee;
const { data: item } = await admin.from("viagem_itens").insert({ viagem_id: viagem.id, entrega_id: ent.id, ordem: 1, produto_id: produto.id, volume_l: 5000 }).select("id").single();

// ------------------------------------------------------------- navegador
const nav = await chromium.launch();
const page = await (await nav.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
page.on("dialog", (d) => d.accept());
await page.goto(`${URL_SITE}/login`);
await page.locator('input[name="identificacao"]').fill(u.user.email);
await page.locator('input[name="senha"]').fill(senha);
await page.getByRole("button", { name: "Entrar" }).click();
await page.waitForURL(`${URL_SITE}/`);
confere(await page.getByRole("link", { name: "Central WhatsApp" }).first().isVisible(), "menu tem Central WhatsApp");

console.log("Simulador sem IA");
await page.goto(`${URL_SITE}/central/simulador?m=${daniel.id}`);
confere(await page.getByText("A IA ainda não está ligada").isVisible(), "avisa que a IA não está ligada");
await page.locator('textarea[name="texto"]').fill("descarreguei no posto");
await page.getByRole("button", { name: "Enviar" }).click();
await page.getByText("já passei sua mensagem para a central", { exact: false }).waitFor({ timeout: 15000 });
confere(true, "sem IA, o bot passa para a central");
const { data: conv } = await admin.from("bot_conversas").select("*").eq("telefone", `simulador-${daniel.id}`).single();
confere(conv.estado === "central" && !!conv.aguardando_central_desde, "conversa fica aguardando a central");

console.log("Central responde");
await page.goto(`${URL_SITE}/central`);
confere(await page.getByText("Aguardando a central (1)").isVisible(), "lista mostra 1 aguardando");
await page.goto(`${URL_SITE}/central/${conv.id}`);
await page.locator('textarea[name="texto"]').fill("Oi Daniel, aqui é a central.");
await page.getByRole("button", { name: "Enviar" }).click();
await page.getByText("Resposta enviada.").waitFor({ timeout: 10000 });
confere(await page.getByText("Oi Daniel, aqui é a central.").isVisible(), "resposta da central aparece na conversa");
await page.getByRole("button", { name: "Devolver ao bot" }).click();
await page.getByText("O bot está atendendo.", { exact: false }).waitFor({ timeout: 10000 });
confere(true, "conversa devolvida ao bot");

console.log("Confirmação por botão registra a descarga");
const pendente = {
  tipo: "descarga",
  criado_em: new Date().toISOString(),
  observacao: "Teste pelo simulador",
  itens: [{ item_id: item.id, posto_nota_id: postos[0].id, produto_id: produto.id, base_id: base.id, volume_programado: 5000, destinos: [{ posto_id: postos[0].id, volume_l: 4000 }, { posto_id: postos[1].id, volume_l: 1000 }] }],
};
await admin.from("bot_conversas").update({ pendente }).eq("id", conv.id);
await admin.from("bot_mensagens").insert({ conversa_id: conv.id, direcao: "saida", autor: "bot", texto: "Resumo de teste. Está certo?", botoes: [{ id: "confirmar_descarga", titulo: "✅ Sim, está certo" }, { id: "corrigir_descarga", titulo: "✏️ Corrigir" }] });
await page.goto(`${URL_SITE}/central/simulador?m=${daniel.id}`);
await page.getByRole("button", { name: "✅ Sim, está certo" }).click();
await page.getByText("Descarga registrada às", { exact: false }).waitFor({ timeout: 15000 });
confere(true, "bot avisa que registrou");
const { data: desc } = await admin.from("descargas").select("id, registrado_via, exige_manifestacao, descarga_destinos(posto_id, volume_l)").eq("item_id", item.id).single();
confere(desc?.registrado_via === "whatsapp", "descarga marcada como vinda do WhatsApp");
confere(desc?.descarga_destinos?.length === 2 && desc.exige_manifestacao, "dois postos gravados e marcada para conferência");
const { data: conv2 } = await admin.from("bot_conversas").select("pendente").eq("id", conv.id).single();
confere(conv2.pendente === null, "confirmação pendente foi limpa");
await page.getByRole("button", { name: "Apagar conversa" }).click();
await page.waitForTimeout(1500);
const { data: apagada } = await admin.from("bot_conversas").select("id").eq("id", conv.id).maybeSingle();
confere(!apagada, "apagar conversa do simulador funciona");
const { data: aindaDesc } = await admin.from("descargas").select("id").eq("item_id", item.id).maybeSingle();
confere(!!aindaDesc, "apagar conversa não apaga a descarga");

console.log("Webhook do WhatsApp");
let r = await fetch(`${URL_SITE}/api/whatsapp?hub.mode=subscribe&hub.verify_token=verifica-teste&hub.challenge=12345`);
confere(r.status === 200 && (await r.text()) === "12345", "verificação da Meta responde o desafio");
r = await fetch(`${URL_SITE}/api/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1`);
confere(r.status === 403, "token de verificação errado é recusado");
const desconhecido = `55119${String(Date.now()).slice(-8)}`;
const corpo = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: desconhecido, id: `wamid.${sufixo}`, type: "text", text: { body: "oi" } }] } }] }] });
r = await fetch(`${URL_SITE}/api/whatsapp`, { method: "POST", body: corpo, headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" } });
confere(r.status === 401, "aviso com assinatura falsa é recusado");
const assinar = (c) => "sha256=" + createHmac("sha256", "segredo-teste").update(c).digest("hex");
r = await fetch(`${URL_SITE}/api/whatsapp`, { method: "POST", body: corpo, headers: { "content-type": "application/json", "x-hub-signature-256": assinar(corpo) } });
confere(r.status === 200, "aviso assinado é aceito");
await fetch(`${URL_SITE}/api/whatsapp`, { method: "POST", body: corpo, headers: { "content-type": "application/json", "x-hub-signature-256": assinar(corpo) } });
await esperar(3000);
const { data: cw } = await admin.from("bot_conversas").select("id, estado, motorista_id").eq("telefone", desconhecido).eq("canal", "whatsapp").maybeSingle();
confere(cw?.estado === "central" && cw.motorista_id === null, "número não cadastrado vai para a central");
const { count } = await admin.from("bot_mensagens").select("id", { count: "exact", head: true }).eq("conversa_id", cw?.id ?? "00000000-0000-0000-0000-000000000000").eq("autor", "motorista");
confere(count === 1, "mensagem repetida pelo WhatsApp é gravada uma vez só");

const corpoDaniel = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: tel, id: `wamid.d${sufixo}`, type: "audio" }] } }] }] });
await fetch(`${URL_SITE}/api/whatsapp`, { method: "POST", body: corpoDaniel, headers: { "content-type": "application/json", "x-hub-signature-256": assinar(corpoDaniel) } });
await esperar(3000);
const { data: cd } = await admin.from("bot_conversas").select("id, motorista_id").eq("telefone", tel).eq("canal", "whatsapp").maybeSingle();
confere(cd?.motorista_id === daniel.id, "motorista reconhecido pelo celular");
const { data: md } = await admin.from("bot_mensagens").select("texto").eq("conversa_id", cd?.id ?? "00000000-0000-0000-0000-000000000000").eq("autor", "bot");
confere(md?.some((m) => m.texto.includes("ainda não consigo ouvir áudio")), "áudio recebe pedido para escrever");

await nav.close();
console.log(`\n${ok} verificações ok, ${falhas.length} falhas`);
if (falhas.length) process.exit(1);
