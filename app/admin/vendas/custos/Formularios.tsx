'use client'

import { useState, useTransition } from 'react'
import { CATEGORIAS_CUSTO, ROTULO_CATEGORIA, ROTULO_TAXA, type Custo, type Taxas } from '@/lib/centralVendas/lucro'
import { reais } from '@/lib/centralVendas/regras'
import { excluirCusto, salvarCusto, salvarTaxas } from '../acoes'

const rotuloCampo = 'text-[11px] font-semibold uppercase tracking-[0.12em] text-fire-suave'

/** Lançar um custo (avulso ou todo mês). */
export function NovoCusto({ hoje }: { hoje: string }) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [recorrente, setRecorrente] = useState(false)
  const [chave, setChave] = useState(0)

  const enviar = (fd: FormData) => {
    setErro(null)
    setOk(false)
    iniciar(async () => {
      const r = await salvarCusto({
        descricao: String(fd.get('descricao') ?? ''),
        valor: String(fd.get('valor') ?? ''),
        categoria: String(fd.get('categoria') ?? ''),
        data: String(fd.get('data') ?? ''),
        recorrente,
        fim: String(fd.get('fim') ?? ''),
      })
      if (!r.ok) { setErro(r.erro); return }
      setOk(true)
      setRecorrente(false)
      setChave((k) => k + 1)
      setTimeout(() => setOk(false), 3500)
    })
  }

  return (
    <form key={chave} action={enviar} className="fire-painel space-y-3 p-4">
      <h2 className="text-sm font-bold text-fire-texto">Lançar custo</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="block">
          <span className={rotuloCampo}>O que é</span>
          <input name="descricao" required maxLength={120} placeholder="Ex.: Anúncios do Extrafix, Canva, editor de vídeo" className="input mt-1" />
        </label>
        <label className="block">
          <span className={rotuloCampo}>Valor</span>
          <input name="valor" required inputMode="decimal" placeholder="R$ 0,00" className="input mt-1" />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={rotuloCampo}>Categoria</span>
          <select name="categoria" defaultValue="trafego" className="input mt-1">
            {CATEGORIAS_CUSTO.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={rotuloCampo}>{recorrente ? 'Começa em' : 'Data'}</span>
          <input name="data" type="date" defaultValue={hoje} className="input mt-1" />
        </label>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-fire-texto">
        <input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--fire-marca))]" />
        Repete todo mês (assinatura, salário, mensalidade)
      </label>
      {recorrente && (
        <label className="block">
          <span className={rotuloCampo}>Até quando (opcional)</span>
          <input name="fim" type="date" className="input mt-1" />
          <span className="mt-1 block text-xs text-fire-suave">Sem data, conta todo mês até você encerrar.</span>
        </label>
      )}
      {erro && <p className="text-xs text-fire-vermelho">{erro}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pendente} className="btn-primary !px-4 !py-2 text-sm">{pendente ? 'Salvando…' : 'Lançar'}</button>
        {ok && <span className="text-xs text-fire-verde">Custo lançado.</span>}
      </div>
    </form>
  )
}

function descreverRepeticao(c: Custo): string {
  const dia = Number(c.data.slice(8, 10))
  const fim = c.fim ? ` até ${c.fim.split('-').reverse().join('/')}` : ''
  return `todo dia ${dia} · desde ${c.data.split('-').reverse().join('/')}${fim}`
}

/** Os custos lançados: avulsos e os que repetem. */
export function ListaCustos({ custos, hoje }: { custos: Custo[]; hoje: string }) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [mostrar, setMostrar] = useState(15)
  const ativosRecorrentes = custos.filter((c) => c.recorrente && (!c.fim || c.fim >= hoje))
  const outros = custos.filter((c) => !ativosRecorrentes.includes(c))
  const mexer = (c: Custo, modo: 'apagar' | 'encerrar') => {
    const pergunta = modo === 'encerrar'
      ? `Encerrar "${c.descricao}"? Os meses que já passaram continuam contando.`
      : `Apagar "${c.descricao}" (${reais(c.valorCentavos)})?`
    if (!confirm(pergunta)) return
    setErro(null)
    iniciar(async () => {
      const r = await excluirCusto(c.id, modo)
      if (!r.ok) setErro(r.erro)
    })
  }
  const Linha = ({ c }: { c: Custo }) => {
    const ativo = c.recorrente && (!c.fim || c.fim >= hoje)
    return (
      <li className="flex items-start justify-between gap-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-fire-texto">{c.descricao}</p>
          <p className="text-xs text-fire-suave">
            {ROTULO_CATEGORIA[c.categoria]} · {c.recorrente ? descreverRepeticao(c) : c.data.split('-').reverse().join('/')}
            {c.origem === 'meta_ads' ? ' · do Gerenciador' : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-sm font-bold tabular-nums text-fire-texto">{reais(c.valorCentavos)}{c.recorrente ? <span className="text-xs font-normal text-fire-suave">/mês</span> : null}</span>
          <div className="flex gap-2">
            {ativo && <button type="button" disabled={pendente} onClick={() => mexer(c, 'encerrar')} className="text-[11px] font-semibold text-fire-suave underline hover:text-fire-texto disabled:opacity-50">encerrar</button>}
            <button type="button" disabled={pendente} onClick={() => mexer(c, 'apagar')} className="text-[11px] font-semibold text-fire-vermelho/90 underline hover:text-fire-vermelho disabled:opacity-50">apagar</button>
          </div>
        </div>
      </li>
    )
  }
  return (
    <div className="fire-painel p-4">
      <h2 className="text-sm font-bold text-fire-texto">Custos lançados</h2>
      {erro && <p className="mt-2 text-xs text-fire-vermelho">{erro}</p>}
      {custos.length === 0 ? (
        <p className="mt-3 text-sm text-fire-suave">Nenhum custo ainda. Lance o tráfego, as ferramentas e a equipe para ver o lucro de verdade.</p>
      ) : (
        <>
          {ativosRecorrentes.length > 0 && (
            <>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-fire-suave">
                Todo mês · {reais(ativosRecorrentes.reduce((s, c) => s + c.valorCentavos, 0))}
              </p>
              <ul className="divide-y divide-fire-borda/70">{ativosRecorrentes.map((c) => <Linha key={c.id} c={c} />)}</ul>
            </>
          )}
          {outros.length > 0 && (
            <>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-fire-suave">Avulsos e encerrados</p>
              <ul className="divide-y divide-fire-borda/70">{outros.slice(0, mostrar).map((c) => <Linha key={c.id} c={c} />)}</ul>
              {outros.length > mostrar && (
                <button type="button" onClick={() => setMostrar((m) => m + 15)} className="mt-2 w-full rounded-xl border border-fire-borda py-2 text-sm font-semibold text-fire-suave hover:text-fire-texto">
                  Mostrar mais ({outros.length - mostrar})
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}

const AJUDA: Record<keyof Taxas, string> = {
  pix: 'InfinitePay: Pix sai de graça.',
  cartao: 'InfinitePay (link/checkout): a partir de 4,20% no crédito à vista.',
  parcelado: 'Os juros do parcelamento são do cliente; aqui vai o que sai do seu bolso.',
  manual: 'Vendas que você registra à mão (Pix direto costuma ser 0%).',
  hotmart: 'Só para vendas da Hotmart sem o líquido gravado (a planilha e o webhook já trazem).',
}

/** As taxas de cada forma de pagamento, em %. */
export function FormTaxas({ taxas }: { taxas: Taxas }) {
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const chaves = Object.keys(ROTULO_TAXA) as (keyof Taxas)[]
  const enviar = (fd: FormData) => {
    setMsg(null)
    iniciar(async () => {
      const dados = Object.fromEntries(chaves.map((k) => [k, String(fd.get(k) ?? '')])) as Record<keyof Taxas, string>
      const r = await salvarTaxas(dados)
      setMsg(r.ok ? { ok: true, texto: 'Taxas salvas. O lucro já foi recalculado.' } : { ok: false, texto: r.erro })
    })
  }
  return (
    <form action={enviar} className="fire-painel p-4">
      <h2 className="text-sm font-bold text-fire-texto">Taxas de pagamento</h2>
      <p className="mt-1 text-xs leading-relaxed text-fire-suave">O que a plataforma fica de cada venda. Mudou o plano da maquininha? Ajuste aqui e o lucro de todo o histórico se refaz.</p>
      <ul className="mt-3 divide-y divide-fire-borda/70">
        {chaves.map((k) => (
          <li key={k} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-fire-texto">{ROTULO_TAXA[k]}</p>
              <p className="text-xs text-fire-suave">{AJUDA[k]}</p>
            </div>
            <label className="flex shrink-0 items-center gap-1.5">
              <input name={k} defaultValue={String(taxas[k]).replace('.', ',')} inputMode="decimal" aria-label={`${ROTULO_TAXA[k]} em %`} className="input h-9 w-20 px-2 py-1 text-right tabular-nums" />
              <span className="text-sm text-fire-suave">%</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <button type="submit" disabled={pendente} className="btn-primary !px-4 !py-2 text-sm">{pendente ? 'Salvando…' : 'Salvar taxas'}</button>
        {msg && <span className={`text-xs ${msg.ok ? 'text-fire-verde' : 'text-fire-vermelho'}`}>{msg.texto}</span>}
      </div>
    </form>
  )
}
