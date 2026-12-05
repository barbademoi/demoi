'use client'

import { useState } from 'react'
import { Erro, Interruptor, useAcao } from '@/components/tarefix/ui'
import { MAX_PCT_BONUS, type NivelBonusVendas } from '@/lib/tarefix/planoVendasRegras'
import { salvarBonusVendas } from './acoes'

type Linha = { percentual: string; premio: string }
const SUGESTAO: Linha[] = [
  { percentual: '80', premio: 'R$ 30' },
  { percentual: '100', premio: 'R$ 50' },
  { percentual: '120', premio: 'R$ 100' },
]

/** Bônus da meta do plano de vendas (vale para toda a equipe). */
export function BonusVendas({ ativo: a0, niveis: n0 }: { ativo: boolean; niveis: NivelBonusVendas[] }) {
  const [ativo, setAtivo] = useState(a0)
  const [linhas, setLinhas] = useState<Linha[]>(n0.length ? n0.map((n) => ({ percentual: String(n.percentual), premio: n.premio })) : SUGESTAO)
  const [salvo, setSalvo] = useState(false)
  const acao = useAcao()
  const mudar = (i: number, campo: keyof Linha, valor: string) => {
    setSalvo(false)
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: campo === 'percentual' ? valor.replace(/\D/g, '').slice(0, 3) : valor } : l)))
  }
  return (
    <section className="tf-cartao space-y-4 p-4">
      <div>
        <h2 className="text-lg font-extrabold">🎁 Bônus da meta de vendas</h2>
        <p className="text-sm text-tf-suave">Vale para toda a equipe. Quem chegar no % da meta do plano dele no mês ganha o prêmio. Ele vê na tela quanto falta, e o prêmio em R$ entra somado no fechamento.</p>
      </div>
      <Interruptor
        rotulo="Bônus ligado"
        descricao={ativo ? 'Aparece na tela dos barbeiros e no fechamento do mês.' : 'Desligado: ninguém vê bônus de vendas.'}
        ligado={ativo}
        aoMudar={(v) => {
          setSalvo(false)
          setAtivo(v)
        }}
      />
      {ativo && (
        <div className="space-y-2">
          <span className="tf-rotulo">Níveis (% da meta do plano → prêmio)</span>
          {linhas.map((l, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="relative w-24 shrink-0">
                <input className="tf-campo !pl-3 !pr-9 text-right" inputMode="numeric" value={l.percentual} onChange={(e) => mudar(i, 'percentual', e.target.value)} aria-label={`% da meta do nível ${i + 1}`} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-bold text-tf-suave">%</span>
              </div>
              <span className="text-tf-suave">→</span>
              <input className="tf-campo" value={l.premio} onChange={(e) => mudar(i, 'premio', e.target.value)} placeholder="Ex.: R$ 50" aria-label={`Prêmio do nível ${i + 1}`} />
              <button
                type="button"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl text-tf-suave hover:bg-tf-marca-clara disabled:opacity-30"
                onClick={() => {
                  setSalvo(false)
                  setLinhas((ls) => ls.filter((_, j) => j !== i))
                }}
                disabled={linhas.length === 1}
                aria-label={`Remover nível ${i + 1}`}
              >
                ×
              </button>
            </div>
          ))}
          {linhas.length < 5 && (
            <button type="button" className="min-h-[44px] text-sm font-bold text-tf-marca-texto" onClick={() => setLinhas((ls) => [...ls, { percentual: '', premio: '' }])}>
              + Adicionar nível
            </button>
          )}
          <p className="rounded-xl bg-tf-marca-clara px-3 py-2 text-xs text-tf-marca-texto">
            Dica: 80% como incentivo, 100% para quem bate a meta e 120% como super meta. Comece com prêmios pequenos (até 1/3 da comissão do plano) e aumente se a equipe bater fácil. Até {MAX_PCT_BONUS}%.
          </p>
        </div>
      )}
      <Erro texto={acao.erro} />
      <button
        type="button"
        className="tf-botao2 w-full"
        disabled={acao.pendente}
        onClick={() => acao.rodar(() => salvarBonusVendas({ ativo, niveis: linhas.map((l) => ({ percentual: Number(l.percentual), premio: l.premio })) }), () => setSalvo(true))}
      >
        {acao.pendente ? 'Salvando…' : salvo ? 'Bônus salvo ✓' : 'Salvar bônus'}
      </button>
    </section>
  )
}
