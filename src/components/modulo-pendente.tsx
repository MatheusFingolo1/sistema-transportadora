import { Etiqueta, Secao, Titulo } from "./ui";

export function ModuloPendente({ titulo, descricao, perguntas }: { titulo: string; descricao: string; perguntas: string[] }) {
  return (
    <div>
      <Titulo>
        {titulo} <Etiqueta tipo="pendente">aguardando definição das regras</Etiqueta>
      </Titulo>
      <Secao titulo="Por que ainda não há valores aqui">
        <p className="mb-4 text-sm text-slate-700">{descricao}</p>
        <p className="mb-2 text-sm font-medium text-slate-800">Perguntas que precisam de resposta antes de calcular:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {perguntas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Secao>
    </div>
  );
}
