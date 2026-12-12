import Link from 'next/link'
import Icone from './Icone'
import BotaoCopiar from './BotaoCopiar'
import type { Bloco, AcaoMensagem } from '@/lib/bm2/gerente'

export interface DadosCartao {
  id: string
  tipo: string
  titulo: string
  corpo: string
  blocos: Bloco[]
  acoes: AcaoMensagem[]
  criada_em: string
  lida_em: string | null
  resolvida_em?: string | null
  resultado?: string | null
}

function hora(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
}

function BlocoView({ b }: { b: Bloco }) {
  switch (b.t) {
    case 'texto':
      return <p className="whitespace-pre-line text-[15px] leading-relaxed">{b.v}</p>
    case 'numeros':
      return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {b.itens.map((n) => (
            <div key={n.rotulo} className="rounded-xl bg-b2-sup2 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-b2-fraco">{n.rotulo}</p>
              <p className={`b2-num text-[17px] font-bold ${n.tom === 'bom' ? 'text-b2-bom-texto' : n.tom === 'ruim' ? 'text-b2-alerta-texto' : ''}`}>{n.valor}</p>
            </div>
          ))}
        </div>
      )
    case 'lista':
      return (
        <div>
          {b.titulo && <p className="mb-1 text-[13px] font-semibold text-b2-ouro-texto">{b.titulo}</p>}
          <ul className="space-y-1 text-[14px] leading-snug">
            {b.itens.map((x, i) => (
              <li key={i} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-b2-ouro" aria-hidden />{x}</li>
            ))}
          </ul>
        </div>
      )
    case 'barra': {
      const v = Math.max(0, Math.min(100, b.pct))
      return (
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
            <span className="font-semibold">{b.rotulo}</span>
            {b.detalhe && <span className="text-b2-suave">{b.detalhe}</span>}
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-b2-sup2" role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={b.rotulo}>
            <div className="b2-metal-fundo h-full rounded-full" style={{ width: `${v}%` }} />
          </div>
        </div>
      )
    }
    case 'copiar':
      return (
        <div className="rounded-xl border border-b2-borda bg-b2-sup2 p-3">
          <p className="mb-1.5 text-[13px] font-semibold">{b.titulo}</p>
          <p className="whitespace-pre-line text-[14px] leading-relaxed text-b2-suave">{b.v}</p>
          <BotaoCopiar texto={b.v} rotulo="Copiar texto" className="mt-2 !min-h-[38px] !text-[13px]" />
        </div>
      )
    default:
      return null
  }
}

/** Uma mensagem do gerente: título, blocos e botões. */
export default function CartaoMensagem({
  m,
  nova = false,
  renderAcao,
}: {
  m: DadosCartao
  nova?: boolean
  /** Botão de ação no servidor (ex.: aprovar o plano). Sem isso, só os links aparecem. */
  renderAcao?: (a: AcaoMensagem, m: DadosCartao) => React.ReactNode
}) {
  return (
    <article className={`b2-cartao p-4 ${nova ? 'ring-1 ring-b2-ouro/60' : ''}`}>
      <header className="mb-3 flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="brilho" tamanho={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="b2-titulo text-[16px] font-bold leading-snug">{m.titulo}</h3>
          <p className="text-[12px] text-b2-fraco">Gerente · {hora(m.criada_em)}{nova ? ' · nova' : ''}</p>
        </div>
      </header>
      <div className="space-y-3">
        {m.blocos.map((b, i) => <BlocoView key={i} b={b} />)}
        {m.blocos.length === 0 && m.corpo && <p className="whitespace-pre-line text-[15px] leading-relaxed">{m.corpo}</p>}
      </div>
      {m.resultado && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-b2-bom/15 px-3 py-2 text-[14px] font-semibold text-b2-bom-texto">
          <Icone nome="ok" tamanho={16} />{m.resultado}
        </p>
      )}
      {m.acoes.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {m.acoes.map((a) => {
            if (a.acao) return renderAcao && !m.resolvida_em ? <span key={a.rotulo}>{renderAcao(a, m)}</span> : null
            if (!a.href) return null
            const classe = `${a.principal ? 'b2-botao' : 'b2-botao-2'} !min-h-[42px] !text-[14px]`
            // Link de fora (WhatsApp, por exemplo) abre em outra aba.
            if (/^https?:\/\//.test(a.href)) {
              return (
                <a key={a.rotulo} href={a.href} target="_blank" rel="noopener noreferrer" className={classe}>
                  {a.rotulo}
                </a>
              )
            }
            return (
              <Link key={a.rotulo} href={a.href} className={classe}>
                {a.rotulo}
              </Link>
            )
          })}
        </div>
      )}
    </article>
  )
}
