import Link from 'next/link'
import Icone from './Icone'
import { NOME_PARTE, PARTES, porcentagens, totalDe, type Parte, type Partes } from '@/lib/bm2/partesFaturamento'
import { reais } from '@/lib/bm2/formato'

const COR: Record<Parte, string> = {
  assinaturas: 'var(--b2-p-assinaturas)',
  avulso: 'var(--b2-p-avulso)',
  extras: 'var(--b2-p-extras)',
  produtos: 'var(--b2-p-produtos)',
}

/** As partes que aparecem: sem os extras separados, "Serviço avulso" vira "Serviços". */
export function partesVisiveis(comExtras: boolean): Parte[] {
  return comExtras ? [...PARTES] : PARTES.filter((p) => p !== 'extras')
}

export function nomeDaParte(p: Parte, comExtras: boolean): string {
  return !comExtras && p === 'avulso' ? 'Serviços' : NOME_PARTE[p]
}

function texto(partes: Partes, comExtras: boolean): string {
  const pc = porcentagens(partes)
  return partesVisiveis(comExtras).map((p) => `${nomeDaParte(p, comExtras)} ${pc[p]}%`).join(', ')
}

/** Uma barra de 100% dividida nas partes, com 2px de folga entre elas. */
export function BarraPartes({ partes, comExtras, alta = false }: { partes: Partes; comExtras: boolean; alta?: boolean }) {
  const total = totalDe(partes)
  const pc = porcentagens(partes)
  return (
    <div role="img" aria-label={total > 0 ? texto(partes, comExtras) : 'Sem valores'} className={`flex w-full gap-[2px] overflow-hidden rounded-[4px] ${total > 0 ? '' : 'bg-b2-sup2'} ${alta ? 'h-5' : 'h-3'}`}>
      {total > 0 && partesVisiveis(comExtras).filter((p) => partes[p] > 0).map((p) => (
        <span
          key={p}
          title={`${nomeDaParte(p, comExtras)}: ${reais(partes[p])} (${pc[p]}%)`}
          className="h-full first:rounded-l-[4px] last:rounded-r-[4px]"
          style={{ width: `${(partes[p] / total) * 100}%`, minWidth: 3, background: COR[p] }}
        />
      ))}
    </div>
  )
}

/** Legenda curta: cor, nome e % (a identidade nunca fica só na cor). */
export function LegendaPartes({ partes, comExtras }: { partes: Partes; comExtras: boolean }) {
  const pc = porcentagens(partes)
  return (
    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-b2-suave">
      {partesVisiveis(comExtras).map((p) => (
        <li key={p} className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ background: COR[p] }} />
          {nomeDaParte(p, comExtras)} <strong className="b2-num font-semibold text-b2-texto">{pc[p]}%</strong>
        </li>
      ))}
    </ul>
  )
}

/**
 * Cada parte numa linha: nome, R$, % e a barra do tamanho da %. `comparar`
 * mostra a % de referência (mês anterior ou equipe) ao lado.
 */
export function ListaPartes({
  partes,
  comExtras,
  comparar,
}: {
  partes: Partes
  comExtras: boolean
  comparar?: { rotulo: string; partes: Partes } | null
}) {
  const pc = porcentagens(partes)
  const ref = comparar && totalDe(comparar.partes) > 0 ? porcentagens(comparar.partes) : null
  return (
    <ul className="space-y-3">
      {partesVisiveis(comExtras).map((p) => {
        const dif = ref ? pc[p] - ref[p] : null
        return (
          <li key={p}>
            <div className="flex items-baseline justify-between gap-2 text-[14px]">
              <span className="flex min-w-0 items-center gap-2 font-semibold">
                <span aria-hidden className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: COR[p] }} />
                <span className="truncate">{nomeDaParte(p, comExtras)}</span>
              </span>
              <span className="shrink-0 text-b2-suave">
                <span className="b2-num">{reais(partes[p])}</span>
                <strong className="b2-num ml-2 text-[16px] text-b2-texto">{pc[p]}%</strong>
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-[4px] bg-b2-sup2" aria-hidden>
              <div className="h-full rounded-[4px]" style={{ width: `${Math.max(pc[p], partes[p] > 0 ? 1 : 0)}%`, background: COR[p] }} />
            </div>
            {ref && comparar && (
              <p className="mt-1 text-[12px] text-b2-fraco">
                {comparar.rotulo}: <span className="b2-num">{ref[p]}%</span>
                {dif !== null && dif !== 0 && (
                  <span className={`b2-num ml-1.5 font-semibold ${dif > 0 ? 'text-b2-bom-texto' : 'text-b2-suave'}`}>
                    {dif > 0 ? '+' : '−'}{Math.abs(dif)} {Math.abs(dif) === 1 ? 'ponto' : 'pontos'}
                  </span>
                )}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** O botão do Início: a barra do mês e a legenda; abre o detalhe. */
export function CartaoPartes({
  href,
  rotulo,
  partes,
  comExtras,
  className = '',
}: {
  href: string
  /** "Novembro", "Seu novembro"... */
  rotulo: string
  partes: Partes
  comExtras: boolean
  className?: string
}) {
  return (
    <Link href={href} className={`b2-cartao block p-4 ${className}`} aria-label={`De onde vem o faturamento: ${texto(partes, comExtras)}. Ver detalhes`}>
      <span className="flex items-center gap-2">
        <Icone nome="grafico" tamanho={18} className="shrink-0 text-b2-ouro-texto" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold leading-tight">De onde vem o faturamento</span>
          <span className="block text-[12px] text-b2-fraco first-letter:uppercase">{rotulo} · toque para ver</span>
        </span>
        <Icone nome="seta" tamanho={16} className="shrink-0 text-b2-fraco" />
      </span>
      <span className="mt-3 block"><BarraPartes partes={partes} comExtras={comExtras} alta /></span>
      <LegendaPartes partes={partes} comExtras={comExtras} />
    </Link>
  )
}
