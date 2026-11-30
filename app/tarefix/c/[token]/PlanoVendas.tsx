'use client'

import type { PlanoTela } from '@/lib/tarefix/planoVendasRegras'

/** Plano de vendas do colaborador: o que oferecer hoje, com check e contador do mês. */
export function PlanoVendas({ plano, ocupada, aoVender, aoDesfazer }: { plano: PlanoTela; ocupada: string | null; aoVender: (id: string) => void; aoDesfazer: (id: string) => void }) {
  const faltam = plano.itens.filter((i) => i.feitas < i.meta).length
  return (
    <section className="mt-4 overflow-hidden rounded-2xl border-2 border-[#D4A017] bg-[#D4A017]/10">
      <div className="px-4 pb-1 pt-4">
        <h2 className="text-lg font-extrabold">💈 Plano de vendas</h2>
        <p className="text-sm text-tf-suave">
          {plano.itens.length === 0
            ? 'Tudo vendido! 🎉'
            : faltam === 0
              ? 'Tudo o que era para hoje já foi vendido. 🎉'
              : `Ofereça para cada cliente. ${faltam === 1 ? 'Falta 1 serviço' : `Faltam ${faltam} serviços`}.`}
          {plano.lembrete?.ativo && ` Lembrete de hora em hora, das ${plano.lembrete.inicio} às ${plano.lembrete.fim}.`}
        </p>
      </div>
      <ul className="space-y-2 p-3">
        {plano.itens.map((i) => {
          const feito = i.feitas >= i.meta
          const ocupado = ocupada === `pv-${i.id}`
          return (
            <li key={i.id} className={`rounded-xl bg-tf-card p-3 ${feito ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className={`font-extrabold leading-snug ${feito ? 'line-through decoration-2' : ''}`}>{i.titulo}</p>
                  {i.dica && !feito && <p className="mt-0.5 text-sm text-tf-suave">“{i.dica}”</p>}
                  {i.tipo === 'mes' && (
                    <div className="mt-2">
                      <div className="flex justify-between text-xs font-bold text-tf-suave">
                        <span>Meta do mês</span>
                        <span>
                          {i.feitas} de {i.meta}
                        </span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-tf-borda">
                        <div className="h-full rounded-full bg-[#D4A017]" style={{ width: `${Math.round((i.feitas / i.meta) * 100)}%` }} />
                      </div>
                    </div>
                  )}
                  {i.tipo === 'dia' && <p className="mt-1 text-xs font-bold text-tf-suave">{feito ? 'Vendido hoje ✓' : 'Para hoje'}</p>}
                </div>
                {!feito && (
                  <button type="button" disabled={ocupado} onClick={() => aoVender(i.id)} className="tf-botao shrink-0 !min-h-[44px] !bg-[#0E7A3B] !px-4 text-sm">
                    {ocupado ? '…' : i.tipo === 'mes' ? '+1 vendi' : 'Vendi ✓'}
                  </button>
                )}
              </div>
              {i.hoje > 0 && (
                <button type="button" disabled={ocupado} onClick={() => aoDesfazer(i.id)} className="mt-1 text-xs font-bold text-tf-suave underline">
                  Desfazer a última de hoje
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {plano.batidasMes.length > 0 && (
        <p className="border-t border-[#D4A017]/30 px-4 py-3 text-sm font-bold">
          🏆 Meta do mês batida: {plano.batidasMes.map((b) => `${b.titulo} (${b.meta})`).join(', ')}
        </p>
      )}
    </section>
  )
}
