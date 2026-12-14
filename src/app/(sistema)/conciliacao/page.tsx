import { exigirAdmin } from "@/lib/auth";
import { ModuloPendente } from "@/components/modulo-pendente";

export default async function Conciliacao() {
  await exigirAdmin();
  return (
    <ModuloPendente
      titulo="Conciliação com o estoque diário"
      descricao="A conciliação das descargas com os relatórios diários de estoque dos postos será construída depois que as regras abaixo forem confirmadas. Estoque final calculado = estoque inicial às 00:00 + descargas recebidas − vendas até 23:59:59, sempre com volumes reais."
      perguntas={[
        "Como tratar descargas parciais?",
        "Descargas que atravessam a meia-noite entram em qual dia?",
        "O que fazer com relatórios de estoque enviados com atraso?",
        "Qual diferença de volume é aceitável (tolerância) antes de virar divergência?",
        "Como tratar notas fiscais que abrangem mais de um produto ou posto?",
      ]}
    />
  );
}
