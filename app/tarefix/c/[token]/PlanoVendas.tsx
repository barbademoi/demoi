'use client'

import { nivelPorId, type PlanoTela } from '@/lib/tarefix/planoVendasRegras'
import { fraseDaVez, frasesDoServico } from '@/lib/tarefix/frasesVenda'

const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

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
      {plano.dinheiro && <Dinheiro d={plano.dinheiro} />}
      <ul className="space-y-2 p-3">
        {plano.itens.map((i) => {
          const feito = i.feitas >= i.meta
          const ocupado = ocupada === `pv-${i.id}`
          return (
            <li key={i.id} className={`rounded-xl bg-tf-card p-3 ${feito ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className={`font-extrabold leading-snug ${feito ? 'line-through decoration-2' : ''}`}>{i.titulo}</p>
                  {!feito && fraseDaVez(frasesDoServico(i.titulo, i.dica), new Date().getDate()) && (
                    <p className="mt-0.5 text-sm text-tf-suave">💬 {fraseDaVez(frasesDoServico(i.titulo, i.dica), new Date().getDate())}</p>
                  )}
                  {!!i.valor && !feito && <p className="mt-0.5 text-xs font-bold text-[#0E7A3B]">≈ {i.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no seu bolso por venda</p>}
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

/** Quanto ele já ganhou em extras no mês (aproximado) e quanto falta para a meta. */
function Dinheiro({ d }: { d: NonNullable<PlanoTela['dinheiro']> }) {
  const nivel = nivelPorId(d.nivel)
  const pct = d.meta ? Math.min(100, Math.round((d.ganho / d.meta) * 100)) : 0
  const porDia = d.diasRestantes ? d.faltamVendas / d.diasRestantes : 0
  return (
    <div className="mx-3 mt-2 rounded-xl bg-tf-card p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-tf-suave">Seus extras este mês</p>
      <p className="mt-0.5 text-2xl font-black text-[#0E7A3B]">≈ {real(d.ganho)}</p>
      <p className="text-sm text-tf-suave">
        de ≈ {real(d.meta)} da sua meta{nivel ? ` ${nivel.emoji} ${nivel.rotulo}` : ''}
      </p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-tf-borda">
        <div className="h-full rounded-full bg-[#0E7A3B]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-sm font-bold">
        {d.faltamVendas === 0
          ? '🏆 Meta do mês batida! Tudo o que vender agora é lucro a mais.'
          : `Faltam ${d.faltamVendas} venda${d.faltamVendas > 1 ? 's' : ''}${porDia ? `: cerca de ${porDia < 1 ? '1 a cada ' + Math.max(2, Math.round(1 / porDia)) + ' dias' : (Math.ceil(porDia * 10) / 10).toLocaleString('pt-BR') + ' por dia'}` : ''}.`}
      </p>
      <p className="mt-1 text-[11px] text-tf-suave">Valores aproximados (assinantes pagam com desconto).</p>
    </div>
  )
}
