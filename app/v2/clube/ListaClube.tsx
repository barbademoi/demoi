'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { reais } from '@/lib/bm2/formato'
import type { SituacaoAssinante } from '@/lib/bm2/fase3Regras'
import { acaoAssinante } from '../acoes3'

export interface LinhaClube {
  id: string
  nome: string
  plano: string | null
  valor: number
  situacao: SituacaoAssinante
  dias: number
  barbeiro: string | null
  whats: string | null
}

const FILTROS: { id: 'atencao' | 'todos' | 'cancelado'; rotulo: string }[] = [
  { id: 'atencao', rotulo: 'Precisam de atenção' },
  { id: 'todos', rotulo: 'Ativos' },
  { id: 'cancelado', rotulo: 'Saíram' },
]

const SELO: Record<SituacaoAssinante, { t: string; c: string }> = {
  em_dia: { t: 'Em dia', c: 'bg-b2-bom/15 text-b2-bom-texto' },
  risco: { t: 'Em risco', c: 'bg-b2-ouro/15 text-b2-ouro-texto' },
  sumido: { t: 'Sumido', c: 'bg-b2-alerta/15 text-b2-alerta-texto' },
  cancelado: { t: 'Saiu', c: 'bg-b2-sup3 text-b2-suave' },
}

export default function ListaClube({ linhas }: { linhas: LinhaClube[] }) {
  const router = useRouter()
  const atencao = linhas.filter((l) => l.situacao === 'risco' || l.situacao === 'sumido')
  const [filtro, setFiltro] = useState<'atencao' | 'todos' | 'cancelado'>(atencao.length > 0 ? 'atencao' : 'todos')
  const [busca, setBusca] = useState('')
  const [pendente, iniciar] = useTransition()

  const mostradas = useMemo(() => {
    const base = filtro === 'atencao' ? atencao.sort((a, b) => b.dias - a.dias)
      : filtro === 'cancelado' ? linhas.filter((l) => l.situacao === 'cancelado')
      : linhas.filter((l) => l.situacao !== 'cancelado')
    const q = busca.trim().toLowerCase()
    return q ? base.filter((l) => l.nome.toLowerCase().includes(q)) : base
  }, [filtro, busca, linhas, atencao])

  function agir(id: string, acao: 'veio' | 'cancelar' | 'reativar' | 'apagar') {
    if (acao === 'cancelar' && !window.confirm('Marcar que este assinante saiu do clube?')) return
    if (acao === 'apagar' && !window.confirm('Apagar este assinante da lista?')) return
    iniciar(async () => { await acaoAssinante(id, acao); router.refresh() })
  }

  if (linhas.length === 0) {
    return <p className="b2-cartao p-4 text-[14px] text-b2-suave">Nenhum assinante cadastrado ainda. Comece pelos que você lembra: nome, telefone e o valor do plano.</p>
  }

  return (
    <section className="b2-cartao p-4" aria-label="Assinantes">
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-b2-sup2 p-1" role="tablist">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}
            className={`min-h-[40px] shrink-0 flex-1 rounded-lg px-3 text-[13px] font-semibold ${filtro === f.id ? 'bg-b2-sup3 text-b2-texto' : 'text-b2-suave'}`}>
            {f.rotulo}{f.id === 'atencao' && atencao.length ? ` (${atencao.length})` : ''}
          </button>
        ))}
      </div>
      {linhas.length > 8 && (
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome" aria-label="Buscar assinante" className="b2-campo mt-3 text-[14px]" />
      )}
      {mostradas.length === 0 ? (
        <p className="mt-3 text-[14px] text-b2-suave">{filtro === 'atencao' ? 'Ninguém sumido. O clube está em dia.' : 'Ninguém aqui.'}</p>
      ) : (
        <ul className="mt-3 divide-y divide-b2-borda">
          {mostradas.map((l) => (
            <li key={l.id} className="py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{l.nome}</p>
                  <p className="text-[12px] text-b2-suave">
                    {l.plano ? `${l.plano} · ` : ''}<span className="b2-num">{reais(l.valor)}</span>/mês{l.barbeiro ? ` · ${l.barbeiro}` : ''}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${SELO[l.situacao].c}`}>{SELO[l.situacao].t}</span>
              </div>
              <p className="mt-0.5 text-[12px] text-b2-fraco">{l.situacao === 'cancelado' ? 'Saiu do clube' : l.dias === 0 ? 'Veio hoje' : `Última visita há ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}`}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {l.situacao !== 'cancelado' ? (
                  <>
                    <button type="button" disabled={pendente} onClick={() => agir(l.id, 'veio')} className="b2-botao-2 min-h-[40px] px-3 text-[13px]"><Icone nome="ok" tamanho={16} />Veio hoje</button>
                    {l.whats && (l.situacao === 'risco' || l.situacao === 'sumido') && (
                      <a href={l.whats} target="_blank" rel="noopener noreferrer" className="b2-botao min-h-[40px] px-3 text-[13px]"><Icone nome="conversa" tamanho={16} />Chamar no WhatsApp</a>
                    )}
                    <button type="button" disabled={pendente} onClick={() => agir(l.id, 'cancelar')} className="min-h-[40px] px-2 text-[13px] text-b2-suave">Saiu</button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={pendente} onClick={() => agir(l.id, 'reativar')} className="b2-botao-2 min-h-[40px] px-3 text-[13px]">Voltou</button>
                    <button type="button" disabled={pendente} onClick={() => agir(l.id, 'apagar')} className="min-h-[40px] px-2 text-[13px] text-b2-alerta-texto">Apagar</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
