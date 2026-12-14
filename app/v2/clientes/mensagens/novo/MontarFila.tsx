'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { textoFinal, type Alvo, type Publico } from '@/lib/bm2/disparos'
import { telefoneBonito } from '@/lib/bm2/contatos'
import { montarFila } from '../acoes'

const MAX_FILA = 200

const VARIAVEIS: Record<Publico, { k: string; r: string }[]> = {
  sumidos: [{ k: 'nome', r: 'nome' }, { k: 'barbeiro', r: 'barbeiro' }, { k: 'tempo', r: 'tempo sem vir' }, { k: 'barbearia', r: 'barbearia' }],
  novos: [{ k: 'nome', r: 'nome' }, { k: 'barbeiro', r: 'barbeiro' }, { k: 'barbearia', r: 'barbearia' }],
  clube: [{ k: 'nome', r: 'nome' }, { k: 'vezes', r: 'vezes no mês' }, { k: 'gasto', r: 'gasto no mês' }, { k: 'preco', r: 'preço do plano' }, { k: 'barbearia', r: 'barbearia' }],
  campanha: [{ k: 'nome', r: 'nome' }, { k: 'barbeiro', r: 'barbeiro' }, { k: 'barbearia', r: 'barbearia' }],
}

const dataCurta = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'sem data')

export default function MontarFila(p: {
  publico: Publico
  filtro: 'todos' | 'clube' | 'avulsos'
  titulo: string
  sub: string
  modeloPadrao: string
  ideias: { titulo: string; texto: string }[]
  alvos: Alvo[]
  semTelefone: number
  recentes: number
  sairam: number
  temHistorico: boolean
  coberturaCurta: boolean
  semContatos: boolean
}) {
  const router = useRouter()
  const campo = useRef<HTMLTextAreaElement>(null)
  const [modelo, setModelo] = useState(p.modeloPadrao)
  const [comSair, setComSair] = useState(true)
  // Nome repetido na lista do sistema: começa desmarcado até o dono escolher o telefone.
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(p.alvos.filter((a) => a.telefones.length === 1).slice(0, 50).map((a) => a.chave)))
  const [tel, setTel] = useState<Record<string, string>>(() => Object.fromEntries(p.alvos.map((a) => [a.chave, a.telefones[0].telefone])))
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  const exemplo = p.alvos[0]
  const previa = useMemo(() => (exemplo ? textoFinal(modelo, exemplo.vars, comSair) : ''), [modelo, comSair, exemplo])
  const n = marcados.size

  function inserir(k: string) {
    const el = campo.current
    const ins = `{${k}}`
    if (!el) { setModelo((m) => m + ins); return }
    const a = el.selectionStart ?? modelo.length
    const b = el.selectionEnd ?? modelo.length
    const novo = modelo.slice(0, a) + ins + modelo.slice(b)
    setModelo(novo)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + ins.length, a + ins.length) })
  }

  function alternar(chave: string) {
    setMarcados((s) => {
      const novo = new Set(s)
      if (novo.has(chave)) novo.delete(chave)
      else if (novo.size < MAX_FILA) novo.add(chave)
      return novo
    })
  }

  function todos(sim: boolean) {
    setMarcados(sim ? new Set(p.alvos.slice(0, MAX_FILA).map((a) => a.chave)) : new Set())
  }

  function comecar() {
    setErro(null)
    const escolhidos = p.alvos.filter((a) => marcados.has(a.chave)).map((a) => ({ chave: a.chave, telefone: tel[a.chave] }))
    iniciar(async () => {
      const r = await montarFila({ publico: p.publico, filtro: p.filtro, modelo, comSair, escolhidos })
      if (!r.ok) setErro(r.erro)
      else router.push(`/v2/clientes/mensagens/${r.id}`)
    })
  }

  return (
    <main className="b2-entra">
      <Cabecalho titulo={p.titulo} subtitulo="Escolha os clientes e a mensagem" voltar="/v2/clientes/mensagens" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao p-4">
          <p className="text-[14px] text-b2-suave">{p.sub}</p>
          {p.publico === 'campanha' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {(['todos', 'clube', 'avulsos'] as const).map((f) => (
                <Link
                  key={f}
                  href={`/v2/clientes/mensagens/novo?publico=campanha&filtro=${f}`}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 ${p.filtro === f ? 'bg-b2-ouro/15 text-b2-ouro-texto ring-b2-ouro/40' : 'text-b2-suave ring-b2-borda'}`}
                >
                  {f === 'todos' ? 'Todos' : f === 'clube' ? 'Só clube' : 'Só avulsos'}
                </Link>
              ))}
            </div>
          )}
          <p className="mt-3 text-[13px] text-b2-fraco">
            <strong className="b2-num text-b2-texto">{p.alvos.length}</strong> prontos para receber
            {p.semTelefone > 0 && ` · ${p.semTelefone} sem telefone`}
            {p.recentes > 0 && ` · ${p.recentes} receberam há menos de 14 dias`}
            {p.sairam > 0 && ` · ${p.sairam} pediram para sair`}
          </p>
          {p.semContatos && (
            <p className="mt-2 flex items-start gap-2 text-[13px] text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
              <span>Ainda não tem telefone de nenhum cliente. <Link href="/v2/clientes/mensagens" className="font-semibold underline">Suba a lista de clientes do sistema</Link>.</span>
            </p>
          )}
          {p.publico !== 'campanha' && !p.temHistorico && (
            <p className="mt-2 flex items-start gap-2 text-[13px] text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
              <span>Para achar esses clientes, suba os relatórios com o nome dos clientes em <Link href="/v2/clientes" className="font-semibold underline">Clientes</Link>.</span>
            </p>
          )}
          {p.publico === 'sumidos' && p.temHistorico && p.coberturaCurta && (
            <p className="mt-2 text-[13px] text-b2-alerta-texto">Os relatórios cobrem menos de 4 semanas. Suba pelo menos 1 mês (o ideal são 3) para saber quem sumiu.</p>
          )}
        </section>

        <section className="b2-cartao p-4">
          <h2 className="b2-titulo text-[17px] font-bold">Mensagem</h2>
          {p.ideias.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {p.ideias.map((i) => (
                <button key={i.titulo} type="button" onClick={() => setModelo(i.texto)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-b2-suave ring-1 ring-b2-borda hover:text-b2-texto">
                  {i.titulo}
                </button>
              ))}
            </div>
          )}
          <textarea
            ref={campo}
            value={modelo}
            onChange={(e) => setModelo(e.target.value.slice(0, 1500))}
            rows={5}
            className="b2-campo mt-3 !min-h-[130px] py-3 !text-[15px] leading-snug"
            aria-label="Mensagem"
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-b2-fraco">Inserir:</span>
            {VARIAVEIS[p.publico].map((v) => (
              <button key={v.k} type="button" onClick={() => inserir(v.k)} className="rounded-lg bg-b2-sup2 px-2 py-1 text-[12px] font-semibold text-b2-ouro-texto ring-1 ring-b2-borda">
                {v.r}
              </button>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={comSair} onChange={(e) => setComSair(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--b2-ouro))]" />
            Terminar com &quot;responda SAIR para não receber mais&quot;
          </label>
          {exemplo && (
            <div className="mt-4">
              <p className="text-[12px] font-semibold text-b2-suave">Como chega para {exemplo.vars.nome}:</p>
              <p className="mt-1.5 whitespace-pre-line rounded-2xl rounded-tl-sm bg-b2-sup2 p-3 text-[14px] leading-snug ring-1 ring-b2-borda">{previa}</p>
            </div>
          )}
        </section>

        {p.alvos.length > 0 && (
          <section className="b2-cartao p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="b2-titulo text-[17px] font-bold">Clientes</h2>
              <span className="flex gap-3 text-[13px] font-semibold">
                <button type="button" className="text-b2-ouro-texto" onClick={() => todos(true)}>Marcar {p.alvos.length > MAX_FILA ? MAX_FILA : 'todos'}</button>
                <button type="button" className="text-b2-suave" onClick={() => todos(false)}>Limpar</button>
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-b2-fraco">Os 50 primeiros já vêm marcados. Uma fila vai até {MAX_FILA} clientes.</p>
            <ul className="mt-2 divide-y divide-b2-borda">
              {p.alvos.map((a) => {
                const on = marcados.has(a.chave)
                return (
                  <li key={a.chave} className="py-2.5">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="checkbox" checked={on} onChange={() => alternar(a.chave)} className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--b2-ouro))]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{a.nome}{a.clube ? ' · clube' : ''}</span>
                        <span className="block truncate text-[12px] text-b2-suave">{a.detalhe}</span>
                        {a.telefones.length === 1 ? (
                          <span className="b2-num block text-[12px] text-b2-fraco">{telefoneBonito(a.telefones[0].telefone)}</span>
                        ) : (
                          <span className="mt-1 block">
                            <span className="block text-[12px] text-b2-alerta-texto">{a.telefones.length} clientes com esse nome no sistema. Escolha o telefone:</span>
                            <select
                              value={tel[a.chave]}
                              onChange={(e) => setTel((t) => ({ ...t, [a.chave]: e.target.value }))}
                              onClick={(e) => e.stopPropagation()}
                              className="mt-1 rounded-lg bg-b2-sup2 px-2 py-1 text-[13px] ring-1 ring-b2-borda"
                            >
                              {a.telefones.map((t) => (
                                <option key={t.telefone} value={t.telefone}>{telefoneBonito(t.telefone)} · último agendamento {dataCurta(t.ultimo)}</option>
                              ))}
                            </select>
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>

      {/* Fica preso embaixo (acima da barra do celular) enquanto a lista rola. */}
      <div className="sticky bottom-[calc(80px+env(safe-area-inset-bottom,0px))] z-30 mt-4 px-4 lg:bottom-4">
        <div className="mx-auto max-w-[560px] rounded-2xl bg-b2-fundo/95 p-2 shadow-lg ring-1 ring-b2-borda backdrop-blur">
          {erro && <p className="mb-2 px-1 text-[13px] text-b2-alerta-texto">{erro}</p>}
          <button type="button" className="b2-botao w-full" disabled={pendente || n === 0 || modelo.trim().length < 10} onClick={comecar}>
            <Icone nome="enviar" tamanho={18} />
            {pendente ? 'Montando…' : n === 0 ? 'Escolha os clientes' : `Montar a fila com ${n} ${n === 1 ? 'cliente' : 'clientes'}`}
          </button>
        </div>
      </div>
    </main>
  )
}
