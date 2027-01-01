// Servidor falso da API da Anthropic, para testar o fluxo do bot sem gastar créditos.
// Uso: node tests/mock-anthropic.mjs  (porta 4010). Grava cada pedido em /tmp/anthropic-pedidos.jsonl
import { createServer } from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";

writeFileSync("/tmp/anthropic-pedidos.jsonl", "");
let n = 0;
createServer((req, res) => {
  let corpo = "";
  req.on("data", (c) => (corpo += c));
  req.on("end", () => {
    const body = JSON.parse(corpo || "{}");
    appendFileSync("/tmp/anthropic-pedidos.jsonl", JSON.stringify({ url: req.url, beta: req.headers["anthropic-beta"], body }) + "\n");
    const msgs = body.messages ?? [];
    const sistema = msgs.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const ultimoUser = [...msgs].reverse().find((m) => m.role === "user")?.content ?? "";
    const texto = String(ultimoUser).toLowerCase().split("\n").pop();
    const item = sistema.match(/item_id=([0-9a-f-]{36}).*?(\d+) L \| descarregar em .*?\(posto_id=([0-9a-f-]{36})\)/);
    const content = [];
    let stop = "end_turn";
    const ferramenta = (name, input) => {
      content.push({ type: "tool_use", id: `toolu_${++n}`, name, input });
      stop = "tool_use";
    };
    if (texto.includes("descarreguei") && item) {
      const vol = texto.includes("3 mil") ? 3000 : Number(item[2]);
      content.push({ type: "text", text: "Certo! Confere para mim:" });
      ferramenta("propor_descarga", { itens: [{ item_id: item[1], destinos: [{ posto_id: item[3], volume_l: vol }] }], observacao: texto.includes("3 mil") ? "Só coube 3 mil" : "" });
    } else if (texto.includes("descarreguei")) {
      content.push({ type: "text", text: "Não encontrei descarga pendente para você." });
    } else if (texto.includes("programa")) {
      ferramenta("enviar_programacao", {});
    } else if (texto.includes("central")) {
      content.push({ type: "text", text: "Vou chamar a central." });
      ferramenta("chamar_central", { motivo: "Motorista pediu para falar com a central" });
    } else if (texto.includes("inventado")) {
      ferramenta("propor_descarga", { itens: [{ item_id: "00000000-0000-0000-0000-000000000000", destinos: [{ posto_id: "00000000-0000-0000-0000-000000000000", volume_l: 1000 }] }], observacao: "" });
    } else {
      content.push({ type: "text", text: "Olá! Posso ajudar com descarga, programação ou chamar a central." });
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: `msg_${n}`, type: "message", role: "assistant", model: body.model, content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } }));
  });
}).listen(4010, () => console.log("mock na porta 4010"));
