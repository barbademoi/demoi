import type { PontosSoCampanha } from '@/lib/bm2/turboServidor'

/**
 * Pontos da campanha que não são venda (marketing, cliente novo, assinatura
 * vendida): o barbeiro marca na tela dele e o relatório do sistema não mexe.
 * Só aparece com o Turbo ligado ao BarberMeta 2.0.
 */
export function PontosCampanha({ p, periodo }: { p: PontosSoCampanha; periodo: string }) {
  const total = (id: string) => p.barbeiros.reduce((t, b) => t + (b.itens[id] ?? 0), 0)
  const colunas = `minmax(0, 1.6fr) repeat(${p.servicos.length}, minmax(0, 1fr)) minmax(0, 0.9fr)`
  return (
    <section className="tf-cartao p-5" aria-labelledby="pontos-campanha">
      <h2 id="pontos-campanha" className="font-extrabold">Pontos da campanha {periodo}</h2>
      <p className="mt-1 text-sm text-tf-suave">
        O que pontua e não é venda: os barbeiros marcam na tela deles. O relatório do sistema não mexe nesses números.
      </p>
      <div className="mt-4 text-sm" role="table" aria-label={`Pontos da campanha ${periodo}`}>
        <div role="row" className="grid items-end gap-2 border-b border-tf-borda pb-2 text-[11px] font-bold text-tf-suave" style={{ gridTemplateColumns: colunas }}>
          <span role="columnheader">Barbeiro</span>
          {p.servicos.map((s) => (
            <span key={s.id} role="columnheader" className="text-right leading-tight">
              {s.nome}
              <span className="block font-normal">{s.pontos} pts</span>
            </span>
          ))}
          <span role="columnheader" className="text-right">Pontos</span>
        </div>
        {p.barbeiros.map((b) => (
          <div key={b.colaboradorId} role="row" className="grid items-center gap-2 border-b border-tf-borda/60 py-2" style={{ gridTemplateColumns: colunas }}>
            <span role="cell" className="truncate font-bold">{b.nome}</span>
            {p.servicos.map((s) => {
              const q = b.itens[s.id] ?? 0
              return (
                <span key={s.id} role="cell" className={`text-right tabular-nums ${q > 0 ? 'font-bold' : 'text-tf-suave'}`}>
                  {q}
                </span>
              )
            })}
            <span role="cell" className="text-right font-black tabular-nums">{b.pontos}</span>
          </div>
        ))}
        <div role="row" className="grid items-center gap-2 pt-2 text-tf-suave" style={{ gridTemplateColumns: colunas }}>
          <span role="cell" className="font-bold">Total</span>
          {p.servicos.map((s) => (
            <span key={s.id} role="cell" className="text-right font-bold tabular-nums">{total(s.id)}</span>
          ))}
          <span role="cell" className="text-right font-bold tabular-nums">{p.barbeiros.reduce((t, b) => t + b.pontos, 0)}</span>
        </div>
      </div>
    </section>
  )
}
