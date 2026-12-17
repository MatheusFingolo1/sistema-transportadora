/** Logo da Rota do Sudeste: estrada em curva rumo ao horizonte, com o sol (sudeste). */
export function LogoRota({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="11" fill="#0B2545" />
      <circle cx="33" cy="15" r="6" fill="#F59E0B" />
      <path d="M6 40 C 18 36, 22 28, 30 22" stroke="#F8FAFC" strokeWidth="7" strokeLinecap="round" fill="none" />
      <path d="M6 40 C 18 36, 22 28, 30 22" stroke="#0B2545" strokeWidth="1.6" strokeDasharray="3 3" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Marca({ claro = true, tamanho = "normal" }: { claro?: boolean; tamanho?: "normal" | "grande" }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoRota className={tamanho === "grande" ? "h-12 w-12" : "h-9 w-9"} />
      <span className="leading-tight">
        <span className={`block font-bold tracking-tight ${tamanho === "grande" ? "text-2xl" : "text-base"} ${claro ? "text-white" : "text-[#0B2545]"}`}>
          Rota do Sudeste
        </span>
        <span className={`block text-[11px] font-medium uppercase tracking-[0.14em] ${claro ? "text-amber-300" : "text-amber-600"}`}>Transporte de combustíveis</span>
      </span>
    </span>
  );
}
