const fmt = new Intl.NumberFormat("pt-BR");

/**
 * Venda estimada do dia. Negativa significa que o estoque subiu sem descarga
 * registrada: mostra um aviso no lugar de um número sem sentido.
 */
export function VendaEstimada({ valor, vazio = "—" }: { valor: number | null; vazio?: React.ReactNode }) {
  if (valor === null) return <>{vazio}</>;
  if (valor < 0)
    return (
      <span className="block text-sm font-medium text-red-700" data-descarga-faltando>
        Descarga não registrada
        <span className="block text-xs font-normal">o estoque subiu {fmt.format(-valor)} L sem descarga no dia</span>
      </span>
    );
  return <>{`${fmt.format(valor)} L`}</>;
}
