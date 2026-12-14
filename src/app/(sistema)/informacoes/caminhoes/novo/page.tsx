import { exigirAdmin } from "@/lib/auth";
import { FormCaminhao } from "@/components/form-caminhao";
import { Secao, Titulo } from "@/components/ui";

export default async function NovoCaminhao() {
  await exigirAdmin();
  return (
    <div>
      <Titulo>Novo caminhão</Titulo>
      <Secao titulo="Dados do caminhão">
        <FormCaminhao id={null} />
      </Secao>
    </div>
  );
}
