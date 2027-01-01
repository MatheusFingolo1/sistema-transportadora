// Teste do fluxo do bot COM a IA, usando o servidor falso (tests/mock-anthropic.mjs).
// Site local iniciado com ANTHROPIC_API_KEY=teste ANTHROPIC_BASE_URL=http://127.0.0.1:4010 BOT_ATRASO_MIN=0 BOT_ATRASO_MAX=0
import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const URL_SITE = "http://localhost:3000";
const admin = createClient("http://127.0.0.1:54321", process.env.SUPABASE_SECRET_KEY_LOCAL, { auth: { persistSession: false } });
let ok = 0;
const falhas = [];
const confere = (c, m) => (c ? (ok++, console.log("  ✔", m)) : (falhas.push(m), console.log("  ✘", m)));
const sufixo = Date.now().toString(36);

const senha = randomBytes(9).toString("base64url");
const { data: u } = await admin.auth.admin.createUser({ email: `admin-ia-${sufixo}@teste.local`, password: senha, email_confirm: true });
await admin.from("perfis").update({ papel: "admin" }).eq("id", u.user.id);
const { data: mot } = await admin.from("motoristas").select("id, nome").eq("nome", "Daniel").single();
await admin.from("bot_conversas").delete().eq("telefone", `simulador-${mot.id}`);
const { data: postos } = await admin.from("postos").select("id, nome").order("nome").limit(2);
const { data: base } = await admin.from("bases").select("id").limit(1).single();
let { data: produtos } = await admin.from("produtos").select("id, nome").limit(2);
if ((produtos ?? []).length < 2) {
  await admin.from("produtos").insert([{ nome: "Etanol (teste)" }, { nome: "Diesel S10 (teste)" }]);
  produtos = (await admin.from("produtos").select("id, nome").limit(2)).data;
}
const { data: cam } = await admin.from("caminhoes").select("id").limit(1).single();
const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const { data: viagem, error: ev } = await admin
  .from("viagens")
  .insert({ data_retirada: hoje, motorista_id: mot.id, caminhao_id: cam.id, ordem: 7, status: "aprovada", aprovada_por: u.user.id, aprovada_em: new Date().toISOString(), mensagem: `Programação teste IA ${sufixo}`, motivo_alteracao: "teste" })
  .select("id")
  .single();
if (ev) throw ev;
const { data: vb } = await admin.from("viagem_bases").insert({ viagem_id: viagem.id, ordem: 1, base_id: base.id }).select("id").single();
const { data: e1 } = await admin.from("viagem_entregas").insert({ viagem_id: viagem.id, viagem_base_id: vb.id, ordem: 1, posto_nota_id: postos[0].id, posto_destino_id: postos[0].id }).select("id").single();
const { data: e2 } = await admin.from("viagem_entregas").insert({ viagem_id: viagem.id, viagem_base_id: vb.id, ordem: 2, posto_nota_id: postos[1].id, posto_destino_id: postos[1].id }).select("id").single();
const { data: i1 } = await admin.from("viagem_itens").insert({ viagem_id: viagem.id, entrega_id: e1.id, ordem: 1, produto_id: produtos[0].id, volume_l: 5000 }).select("id").single();
const { data: i2 } = await admin.from("viagem_itens").insert({ viagem_id: viagem.id, entrega_id: e2.id, ordem: 1, produto_id: produtos[1].id, volume_l: 4000 }).select("id").single();

const nav = await chromium.launch();
const page = await (await nav.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
await page.goto(`${URL_SITE}/login`);
await page.locator('input[name="identificacao"]').fill(u.user.email);
await page.locator('input[name="senha"]').fill(senha);
await page.getByRole("button", { name: "Entrar" }).click();
await page.waitForURL(`${URL_SITE}/`);
await page.goto(`${URL_SITE}/central/simulador?m=${mot.id}`);
confere(!(await page.getByText("A IA ainda não está ligada").isVisible()), "simulador reconhece a IA ligada");

async function enviar(texto, esperar) {
  await page.locator('textarea[name="texto"]').fill(texto);
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByText(esperar, { exact: false }).last().waitFor({ timeout: 20000 });
}

console.log("Cumprimento");
await enviar("bom dia", "Posso ajudar com descarga");
confere(true, "bot responde o cumprimento");

console.log("Descarga completa");
await enviar("descarreguei no primeiro posto", "Está certo?");
const txt = await page.locator("p.whitespace-pre-wrap").last().innerText();
confere(txt.includes(postos[0].nome) && txt.includes("5.000 L"), `resumo mostra posto e volume (${txt.replace(/\n/g, " / ")})`);
await page.getByRole("button", { name: "✅ Sim, está certo" }).click();
await page.getByText("Descarga registrada às", { exact: false }).waitFor({ timeout: 20000 });
const { data: d1 } = await admin.from("descargas").select("parcial, registrado_via, descarga_destinos(volume_l)").eq("item_id", i1.id).single();
confere(d1?.registrado_via === "whatsapp" && !d1.parcial && d1.descarga_destinos[0].volume_l === 5000, "descarga completa gravada");

console.log("Descarga com diferença, primeiro corrigindo");
await enviar("descarreguei no segundo", "Está certo?");
await page.getByRole("button", { name: "✏️ Corrigir" }).click();
await page.getByText("Me escreve o que foi diferente", { exact: false }).waitFor({ timeout: 20000 });
const { count: nada } = await admin.from("descargas").select("id", { count: "exact", head: true }).eq("item_id", i2.id);
confere(nada === 0, "Corrigir não grava nada");
await enviar("descarreguei só 3 mil", "Está certo?");
await page.getByRole("button", { name: "✅ Sim, está certo" }).click();
await page.getByText("Descarga registrada às", { exact: false }).last().waitFor({ timeout: 20000 });
await page.waitForTimeout(1000);
const { data: d2 } = await admin.from("descargas").select("parcial, ocorrencias, exige_manifestacao, descarga_destinos(volume_l)").eq("item_id", i2.id).single();
confere(d2?.parcial && d2.exige_manifestacao && d2.descarga_destinos[0].volume_l === 3000 && d2.ocorrencias === "Só coube 3 mil", "descarga parcial gravada com observação");

console.log("Sem pendências, programação e proposta inválida");
await enviar("descarreguei de novo", "Não encontrei descarga pendente");
confere(true, "sem pendências o bot avisa");
await enviar("manda a programação", `Programação teste IA ${sufixo}`);
confere(true, "programação enviada");
await enviar("item inventado", "Não consegui montar essa descarga");
confere(true, "proposta com item inventado é recusada");

console.log("Central");
await enviar("quero falar com a central", "Vou chamar a central");
const { data: conv } = await admin.from("bot_conversas").select("estado, aguardando_central_desde").eq("telefone", `simulador-${mot.id}`).single();
confere(conv.estado === "central" && conv.aguardando_central_desde, "conversa passa para a central");

console.log("Formato do pedido à IA");
const pedidos = readFileSync("/tmp/anthropic-pedidos.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const p = pedidos[pedidos.length - 1];
confere(p.body.model === "claude-opus-5-6", "modelo claude-opus-5-6");
confere(String(p.beta).includes("server-side-fallback-2026-07-01") && p.body.fallbacks === "default", "reserva automática ligada");
const ms = p.body.messages;
confere(ms[0].role === "user" && ms[ms.length - 1].role === "system" && ms[ms.length - 2].role === "user", "ordem das mensagens válida (usuário primeiro, dados no fim)");
confere(ms.every((m, i) => i === 0 || m.role === "system" || m.role !== ms[i - 1].role), "papéis alternam");
confere(p.body.tools.every((t) => t.strict === true) && p.body.system[0].cache_control, "ferramentas estritas e instruções em cache");

console.log("Celular no cadastro do motorista");
async function salvarCelular(valor) {
  await page.goto(`${URL_SITE}/informacoes/motoristas/${mot.id}`);
  await page.locator("summary", { hasText: "Editar dados" }).click();
  await page.locator('input[name="telefone"]').fill(valor);
  await page.locator('input[name="motivo_alteracao"]').fill("teste celular");
  await page.getByRole("button", { name: "Salvar" }).first().click();
  await page.waitForTimeout(2500);
}
await salvarCelular("123");
confere(await page.getByText("Celular inválido").isVisible(), "celular inválido mostra aviso");
await salvarCelular("(21) 98888-7777");
const { data: mt } = await admin.from("motoristas").select("telefone").eq("id", mot.id).single();
confere(mt.telefone === "5521988887777", `celular salvo só com números e DDI (${mt.telefone})`);

await nav.close();
console.log(`\n${ok} verificações ok, ${falhas.length} falhas`);
if (falhas.length) process.exit(1);
