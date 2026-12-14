import { Etiqueta } from "./ui";

export function EtiquetaCapacidade({ situacao, diferenca }: { situacao: string; diferenca: number }) {
  if (situacao === "conferido") return <Etiqueta tipo="real">compartimentos conferem</Etiqueta>;
  if (situacao === "sem_compartimentos") return <Etiqueta tipo="pendente">sem compartimentos</Etiqueta>;
  return <Etiqueta tipo="alerta">revisar: diferença de {Math.abs(diferenca).toLocaleString("pt-BR")} L</Etiqueta>;
}
