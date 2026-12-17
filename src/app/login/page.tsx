import { FormLogin } from "./form-login";
import { Marca } from "@/components/marca";

export const metadata = { title: "Entrar" };

export default function PaginaLogin() {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-[#0B2545] via-[#12345e] to-[#154a87] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Marca tamanho="grande" />
        <div className="relative z-10 max-w-md">
          <h2 className="text-3xl font-bold leading-tight">Do pedido à descarga, tudo no mesmo caminho.</h2>
          <p className="mt-3 text-slate-200">Programação de viagens, relatório do motorista, estoque dos postos e conciliação.</p>
        </div>
        <p className="relative z-10 text-xs text-slate-300">Rota do Sudeste · transporte de combustíveis</p>
        <svg viewBox="0 0 400 300" className="pointer-events-none absolute -bottom-6 -right-10 w-[120%] opacity-25" aria-hidden="true">
          <circle cx="300" cy="80" r="46" fill="#F59E0B" />
          <path d="M0 300 C 120 260, 180 180, 280 120" stroke="#F8FAFC" strokeWidth="46" strokeLinecap="round" fill="none" />
          <path d="M0 300 C 120 260, 180 180, 280 120" stroke="#0B2545" strokeWidth="5" strokeDasharray="18 16" fill="none" />
        </svg>
      </section>
      <section className="flex items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md rounded-xl border-t-4 border-amber-500 bg-white p-8 shadow-lg">
          <div className="mb-6 lg:hidden">
            <Marca claro={false} />
          </div>
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Entrar</h1>
          <p className="mb-6 text-sm text-slate-600">Entre com seus dados de acesso.</p>
          <FormLogin />
        </div>
      </section>
    </main>
  );
}
