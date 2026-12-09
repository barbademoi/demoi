import Icone from './Icone'
import { NOMES_NIVEL, type ResumoNivel, type Missao, type Nivel, type Medalha } from '@/lib/bm2/conquistas'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'

const COR_FAIXA: Record<NomeFaixa, string> = {
  bronze: 'rgb(var(--b2-bronze))',
  prata: 'rgb(var(--b2-prata))',
  ouro: 'rgb(var(--b2-ouro-faixa))',
}

const DEGRAUS: Nivel[] = ['junior', 'pleno', 'senior']

/** Selo curto do nível (usado na lista da equipe). */
export function SeloNivel({ nivel }: { nivel: Nivel }) {
  const forte = nivel === 'senior'
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${forte ? 'bg-b2-ouro/15 text-b2-ouro-texto' : nivel === 'novo' ? 'bg-b2-sup3 text-b2-suave' : 'bg-b2-sup3 text-b2-texto'}`}>
      <Icone nome="nivel" tamanho={12} />{NOMES_NIVEL[nivel]}
    </span>
  )
}

/** Cartão do nível: degraus, marcas dos últimos meses e o que falta. */
export function CartaoNivel({ n, titulo = 'Seu nível' }: { n: ResumoNivel; titulo?: string }) {
  const idx = DEGRAUS.indexOf(n.nivel)
  return (
    <section className="b2-cartao p-4" aria-label={titulo}>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="nivel" tamanho={22} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-b2-suave">{titulo}</p>
          <p className="b2-titulo text-[20px] font-bold leading-tight">{NOMES_NIVEL[n.nivel]}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden>
        {DEGRAUS.map((d, i) => (
          <div key={d} className="text-center">
            <div className={`h-1.5 rounded-full ${idx >= i ? 'bg-b2-ouro' : 'bg-b2-sup3'}`} />
            <p className={`mt-1 text-[11px] ${idx === i ? 'font-semibold text-b2-texto' : 'text-b2-fraco'}`}>{NOMES_NIVEL[d]}</p>
          </div>
        ))}
      </div>
      {n.marcas.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[12px] text-b2-suave">Últimos {n.marcas.length} meses com meta</p>
          <div className="flex gap-1.5">
            {n.marcas.map((m, i) => (
              <span key={i} title={m ? NOMES_FAIXA[m] : 'Não bateu'}
                className="grid h-7 flex-1 place-items-center rounded-md text-[10px] font-bold"
                style={m ? { background: COR_FAIXA[m], color: 'rgb(var(--b2-sobre-ouro))' } : { background: 'rgb(var(--b2-sup3))', color: 'rgb(var(--b2-fraco))' }}>
                {m ? NOMES_FAIXA[m][0] : '–'}
              </span>
            ))}
          </div>
        </div>
      )}
      {n.proximo && <p className="mt-3 text-[13px] leading-snug text-b2-suave">{n.proximo}</p>}
    </section>
  )
}

/** Missões do mês, com barra de progresso. */
export function CartaoMissoes({ missoes, titulo = 'Missões do mês' }: { missoes: Missao[]; titulo?: string }) {
  if (missoes.length === 0) return null
  const feitas = missoes.filter((m) => m.feita).length
  return (
    <section className="b2-cartao p-4" aria-label={titulo}>
      <div className="mb-3 flex items-center gap-2">
        <Icone nome="missao" tamanho={20} className="text-b2-ouro-texto" />
        <h2 className="flex-1 font-semibold">{titulo}</h2>
        <span className="b2-num text-[13px] text-b2-suave">{feitas}/{missoes.length}</span>
      </div>
      <ul className="space-y-3">
        {missoes.map((m) => (
          <li key={m.id} className="flex gap-3">
            <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${m.feita ? 'bg-b2-bom text-white' : 'bg-b2-sup3 text-b2-fraco'}`}>
              {m.feita ? <Icone nome="ok" tamanho={14} /> : <span className="h-2 w-2 rounded-full bg-current" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-[14px] font-semibold ${m.feita ? 'text-b2-bom-texto' : ''}`}>{m.titulo}</p>
              <p className="text-[12px] text-b2-suave">{m.detalhe}</p>
              {!m.feita && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-b2-sup3">
                  <div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${Math.round(m.progresso * 100)}%` }} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Medalhas: as ganhas acesas, as que faltam apagadas (com o que falta). */
export function CartaoMedalhas({ medalhas, titulo = 'Medalhas' }: { medalhas: Medalha[]; titulo?: string }) {
  const ganhas = medalhas.filter((m) => m.ganhou).length
  return (
    <section className="b2-cartao p-4" aria-label={titulo}>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-semibold">{titulo}</h2>
        <span className="b2-num text-[13px] text-b2-suave">{ganhas} de {medalhas.length}</span>
      </div>
      <ul className="grid grid-cols-3 gap-2">
        {medalhas.map((m) => (
          <li key={m.id} className={`flex flex-col items-center rounded-xl px-1 py-3 text-center ${m.ganhou ? 'bg-b2-ouro/10' : 'bg-b2-sup2'}`}>
            <span className={`mb-1.5 grid h-11 w-11 place-items-center rounded-full ${m.ganhou ? 'bg-b2-ouro text-[rgb(var(--b2-sobre-ouro))]' : 'bg-b2-sup3 text-b2-fraco'}`}>
              <Icone nome={m.icone} tamanho={20} />
            </span>
            <p className={`text-[12px] font-semibold leading-tight ${m.ganhou ? 'text-b2-texto' : 'text-b2-suave'}`}>{m.titulo}</p>
            <p className="mt-0.5 text-[11px] leading-tight text-b2-fraco">{m.detalhe}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
