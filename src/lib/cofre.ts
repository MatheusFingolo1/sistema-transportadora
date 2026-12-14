import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Criptografia das senhas guardadas no cofre do administrador (AES-256-GCM).
 * A chave fica só na variável SENHAS_CHAVE (Vercel), nunca no banco:
 * quem tiver acesso apenas ao banco não consegue ler as senhas.
 */
function chave() {
  const segredo = process.env.SENHAS_CHAVE;
  if (!segredo || segredo.length < 32) throw new Error("SENHAS_CHAVE não configurada (mínimo de 32 caracteres).");
  return createHash("sha256").update(segredo).digest();
}

export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), dados].map((b) => b.toString("base64")).join(".");
}

export function decifrar(cifrado: string) {
  const [iv, tag, dados] = cifrado.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", chave(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(dados), d.final()]).toString("utf8");
}
