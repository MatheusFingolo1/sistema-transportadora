import Link from "next/link";

export default function SemPermissao() {
  return (
    <main className="mx-auto max-w-lg p-8 text-center">
      <h1 className="mb-2 text-xl font-semibold">Sem permissão</h1>
      <p className="mb-4 text-slate-600">Seu perfil não tem acesso a esta área. Se precisar, peça ao administrador.</p>
      <Link href="/" className="text-blue-700 underline">Voltar ao início</Link>
    </main>
  );
}
