import { exigirAdmin } from "@/lib/auth";
import { ModuloPendente } from "@/components/modulo-pendente";

export default async function Fretes() {
  await exigirAdmin();
  return (
    <ModuloPendente
      titulo="Fretes a pagar"
      descricao="O relatório mensal de fretes por posto e caminhão será construído na próxima etapa. Para não apresentar valores com regras presumidas, nenhum frete é calculado até as regras abaixo serem confirmadas."
      perguntas={[
        "A tarifa por litro varia por posto, produto, caminhão, rota ou período?",
        "Arredondamento ao múltiplo de 1.000 L: como tratar exatamente o ponto médio (ex.: 5.500 L)?",
        "Como calcular o frete em descargas parciais, sem cobrar duas vezes o mesmo volume?",
        "Quando o volume carregado difere do descarregado, qual volume vale para o frete?",
      ]}
    />
  );
}
