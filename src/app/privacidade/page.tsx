import { Marca } from "@/components/marca";

export const metadata = { title: "Política de privacidade" };

/** Página pública exigida pela Meta para o app do WhatsApp. */
export default function Privacidade() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-10 text-slate-800">
      <Marca claro={false} />
      <h1 className="mt-6 text-2xl font-bold">Política de privacidade</h1>
      <p className="mt-1 text-sm text-slate-500">Sistema Rota do Sudeste e bot de WhatsApp para motoristas</p>

      <div className="mt-6 space-y-5 text-sm leading-relaxed">
        <section>
          <h2 className="font-semibold">Quem somos</h2>
          <p>O sistema Rota do Sudeste é usado pela transportadora para organizar viagens de transporte de combustíveis. O bot de WhatsApp atende apenas os motoristas que trabalham com a transportadora.</p>
        </section>
        <section>
          <h2 className="font-semibold">Quais dados usamos</h2>
          <ul className="list-disc pl-5">
            <li>Nome e número de celular do motorista, cadastrados pela transportadora.</li>
            <li>As mensagens trocadas com o bot e com a central.</li>
            <li>Informações das viagens e descargas (postos, produtos, volumes, datas e observações).</li>
          </ul>
        </section>
        <section>
          <h2 className="font-semibold">Para que usamos</h2>
          <p>Somente para informar as viagens ao motorista, registrar as descargas e as ocorrências e permitir que a central responda. Não vendemos dados e não usamos para publicidade.</p>
        </section>
        <section>
          <h2 className="font-semibold">Com quem compartilhamos</h2>
          <p>As mensagens passam pelo WhatsApp (Meta) e são lidas por um assistente de inteligência artificial (Anthropic) para entender o que o motorista escreveu. Os dados ficam guardados em um banco de dados seguro (Supabase) e o site é hospedado na Vercel. Esses serviços atuam apenas para fazer o sistema funcionar.</p>
        </section>
        <section>
          <h2 className="font-semibold">Por quanto tempo guardamos</h2>
          <p>Enquanto forem necessários para a operação e para obrigações legais da transportadora.</p>
        </section>
        <section>
          <h2 className="font-semibold">Seus direitos</h2>
          <p>O motorista pode pedir para ver, corrigir ou apagar seus dados falando com a administração da transportadora, inclusive pelo próprio WhatsApp do bot, pedindo para falar com a central.</p>
        </section>
      </div>
    </main>
  );
}
