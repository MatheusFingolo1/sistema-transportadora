import { FormLogin } from "./form-login";

export const metadata = { title: "Entrar · Sistema da transportadora" };

export default function PaginaLogin() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-8 shadow">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Sistema da transportadora</h1>
        <p className="mb-6 text-sm text-slate-600">Entre com seus dados de acesso.</p>
        <FormLogin />
      </div>
    </main>
  );
}
