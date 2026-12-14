import { redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";

export default async function Informacoes() {
  const usuario = await obterUsuario();
  redirect(usuario.papel === "posto" ? "/informacoes/postos" : "/informacoes/caminhoes");
}
