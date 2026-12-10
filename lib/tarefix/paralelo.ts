/**
 * Roda `fn` em cada item com no máximo `limite` ao mesmo tempo.
 *
 * Usado pelo envio dos lembretes: uma barbearia (ou um barbeiro) por vez
 * passava de 60 s na virada da hora e a rodada era cortada no meio. Com
 * algumas ao mesmo tempo, o tempo total fica perto do da mais lenta.
 *
 * O erro de um item vai para o log e não para os outros.
 */
export async function emParalelo<T>(itens: readonly T[], limite: number, fn: (item: T) => Promise<void>, rotulo = '[paralelo]'): Promise<void> {
  let proximo = 0
  const trabalhador = async () => {
    while (proximo < itens.length) {
      const item = itens[proximo++]
      try {
        await fn(item)
      } catch (e) {
        console.error(rotulo, e)
      }
    }
  }
  const n = Math.max(1, Math.min(limite, itens.length))
  await Promise.all(Array.from({ length: n }, trabalhador))
}
