/**
 * Peças da Retrospectiva: barras do dia a dia, barras dos meses e o pódio.
 * Sem estado (rodam no servidor). Uma série só, em ouro escuro; a barra em
 * destaque fica no ouro claro e tem o valor escrito. Cada barra tem a dica
 * com o valor (passar o mouse ou segurar o dedo).
 */
import Avatar from './Avatar'
import { reais, reaisCurto, primeiroNome, dataCurta } from '@/lib/bm2/formato'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'

const MESES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const mes3 = (m: number) => MESES3[(m - 1 + 12) % 12]

export const COR_FAIXA_TEXTO: Record<NomeFaixa, string> = {
  ouro: 'text-b2-ouro-faixa',
  prata: 'text-b2-prata',
  bronze: 'text-b2-bronze',
}
const COR_FAIXA_FUNDO: Record<NomeFaixa, string> = {
  ouro: 'bg-b2-ouro-faixa/20',
  prata: 'bg-b2-prata/20',
  bronze: 'bg-b2-bronze/20',
}

export function SeloFaixa({ faixa }: { faixa: NomeFaixa }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${COR_FAIXA_FUNDO[faixa]} ${COR_FAIXA_TEXTO[faixa]}`}>{NOMES_FAIXA[faixa]}</span>
}

/** Ganho de cada dia do mês. O melhor dia em destaque. */
export function BarrasDias({ dias, rotulo = 'Ganho de cada dia' }: { dias: { iso: string; valor: number }[]; rotulo?: string }) {
  if (dias.length === 0) return null
  const max = Math.max(1, ...dias.map((d) => d.valor))
  const melhor = dias.reduce((m, d, i) => (d.valor > (dias[m]?.valor ?? 0) ? i : m), 0)
  const marcas = [0, Math.floor((dias.length - 1) / 2), dias.length - 1]
  return (
    <figure>
      <div className="flex h-36 items-end gap-[2px]" role="img" aria-label={`${rotulo}. Melhor dia: ${dataCurta(dias[melhor].iso)}, ${reais(dias[melhor].valor)}`}>
        {dias.map((d, i) => (
          <div key={d.iso} className="group relative flex h-full flex-1 items-end" title={`${dataCurta(d.iso)}: ${reais(d.valor)}`}>
            <div
              className={`w-full rounded-t-[3px] ${i === melhor && d.valor > 0 ? 'bg-b2-ouro' : d.valor > 0 ? 'bg-b2-ouro-dado/75' : 'bg-b2-sup3'}`}
              style={{ height: d.valor > 0 ? `${Math.max(3, (d.valor / max) * 100)}%` : '2px' }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-b2-fraco">
        {marcas.map((i) => <span key={i}>{dataCurta(dias[i].iso)}</span>)}
      </div>
    </figure>
  )
}

/** Barras de alguns meses, com o valor em cima. O mês atual em destaque. */
export function BarrasMeses({ meses, altura = 'h-40' }: { meses: { mes: number; ano?: number; valor: number; atual?: boolean }[]; altura?: string }) {
  const max = Math.max(1, ...meses.map((m) => m.valor))
  // Com o ano inteiro (12 barras) só o mês atual e o maior levam o valor em cima, para caber no celular.
  const muitos = meses.length > 8
  return (
    <div className={`flex ${altura} items-end ${muitos ? 'gap-1' : 'gap-2'}`} role="img" aria-label={meses.map((m) => `${mes3(m.mes)}: ${reais(m.valor)}`).join(', ')}>
      {meses.map((m) => {
        const comValor = m.valor > 0 && (!muitos || m.atual || m.valor === max)
        return (
          <div key={`${m.ano ?? ''}-${m.mes}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${mes3(m.mes)}${m.ano ? `/${m.ano}` : ''}: ${reais(m.valor)}`}>
            <span className={`b2-num whitespace-nowrap ${muitos ? 'text-[9px]' : 'text-[10px]'} ${m.atual ? 'font-bold text-b2-texto' : 'text-b2-suave'}`}>{comValor ? reaisCurto(m.valor).replace('R$ ', '') : m.valor > 0 ? '\u00a0' : '—'}</span>
            <div className={`w-full rounded-t-[4px] ${m.atual ? 'bg-b2-ouro' : 'bg-b2-ouro-dado/70'}`} style={{ height: m.valor > 0 ? `${Math.max(4, (m.valor / max) * 78)}%` : '2px' }} />
            <span className={`${muitos ? 'text-[10px]' : 'text-[11px]'} ${m.atual ? 'font-semibold text-b2-texto' : 'text-b2-fraco'}`}>{mes3(m.mes)}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Pódio: 2º, 1º e 3º lado a lado. */
export function Podio({ itens, semValores = false }: { itens: { id: string; nome: string; foto: string | null; valor: number; faixa?: NomeFaixa | null }[]; semValores?: boolean }) {
  if (itens.length === 0) return null
  const ordem = [itens[1], itens[0], itens[2]]
  const alturas = ['h-20', 'h-28', 'h-14']
  return (
    <div className="grid grid-cols-3 items-end gap-2">
      {ordem.map((x, i) => {
        if (!x) return <div key={i} />
        const pos = i === 1 ? 1 : i === 0 ? 2 : 3
        return (
          <div key={x.id} className="flex flex-col items-center gap-1.5 text-center">
            <div className={`rounded-full ${pos === 1 ? 'ring-2 ring-b2-ouro' : ''}`}><Avatar nome={x.nome} foto={x.foto} tamanho={pos === 1 ? 64 : 52} /></div>
            <p className="w-full truncate text-[14px] font-semibold">{primeiroNome(x.nome)}</p>
            {!semValores && <p className="b2-num text-[12px] text-b2-suave">{reaisCurto(x.valor)}</p>}
            {x.faixa ? <SeloFaixa faixa={x.faixa} /> : <span className="h-[18px]" />}
            <div className={`flex w-full items-start justify-center rounded-t-xl pt-2 ${alturas[i]} ${pos === 1 ? 'bg-b2-ouro/25' : 'bg-b2-sup3'}`}>
              <span className={`b2-num text-[20px] font-extrabold ${pos === 1 ? 'text-b2-ouro-texto' : 'text-b2-suave'}`}>{pos}º</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Número pequeno com rótulo (grade de 2 colunas). */
export function Mini({ rotulo, valor, sub }: { rotulo: string; valor: string; sub?: string | null }) {
  return (
    <div className="rounded-xl bg-b2-sup2 px-3 py-2.5">
      <p className="text-[12px] text-b2-suave">{rotulo}</p>
      <p className="b2-num text-[18px] font-bold leading-tight">{valor}</p>
      {sub && <p className="b2-num text-[12px] text-b2-suave">{sub}</p>}
    </div>
  )
}

/** Barra de progresso fininha (meta). */
export function BarraMeta({ pct, faixa }: { pct: number; faixa: NomeFaixa | null }) {
  const cor = faixa === 'ouro' ? 'bg-b2-ouro-faixa' : faixa === 'prata' ? 'bg-b2-prata' : faixa === 'bronze' ? 'bg-b2-bronze' : 'bg-b2-ouro-dado'
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-b2-sup3">
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}
