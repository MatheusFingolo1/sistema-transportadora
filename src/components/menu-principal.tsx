"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Menu do topo, destacando a seção aberta. */
export function MenuPrincipal({ links }: { links: { href: string; texto: string }[] }) {
  const caminho = usePathname();
  const ativo = (href: string) => (href === "/" ? caminho === "/" : caminho === href || caminho.startsWith(`${href}/`));
  return (
    <nav className="flex flex-wrap gap-1 text-sm">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={ativo(l.href) ? "page" : undefined}
          className={`rounded-md px-3 py-1.5 transition-colors ${ativo(l.href) ? "bg-white/15 font-semibold text-white shadow-[inset_0_-2px_0_#F59E0B]" : "text-slate-200 hover:bg-white/10 hover:text-white"}`}
        >
          {l.texto}
        </Link>
      ))}
    </nav>
  );
}
