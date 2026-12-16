const formatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

/** Los montos viajan en centavos enteros; solo se convierten al mostrarlos. */
export function formatCop(cents: number): string {
  return formatter.format(cents / 100)
}
