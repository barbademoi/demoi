'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { IconeApp } from '@/components/apps/IconeApp'
import { enviarDepoimentoAcao } from '@/lib/depoimentos/acoes'
import {
  APPS_DEPOIMENTO,
  CARGOS,
  EXEMPLOS,
  EXEMPLO_FORTE,
  EXEMPLO_FRACO,
  NOME,
  PERGUNTAS,
  TEMPOS_DE_USO,
  VAGAS,
  avaliarDepoimento,
  lerEstadoPopup,
  opcoesDePremio,
  type AppDepoimento,
  type CampoTexto,
  type EntradaDepoimento,
  type SituacaoApp,
} from '@/lib/depoimentos/regras'

/**
 * DEPOIMENTO PREMIADO · o formulário guiado, igual nos 3 apps (tema do
 * BarberMeta ou do Tarefix/Extrafix). Rascunho salvo no aparelho enquanto a
 * pessoa escreve; o medidor de força mostra o que falta para ficar forte.
 */

export type DadosForm = {
  onde: AppDepoimento
  tema: 'bm' | 'tf'
  situacao: Record<AppDepoimento, SituacaoApp>
  inicial: Partial<EntradaDepoimento>
  status: 'novo' | 'enviado' | 'escolhido' | 'recusado'
  restantes: number
  aberto: boolean
}

const C = {
  bm: {
    cartao: 'card',
    campo: 'input',
    area: 'input min-h-[132px] resize-y leading-relaxed',
    rotulo: 'label',
    botao: 'flex min-h-[54px] w-full items-center justify-center rounded-xl bg-[#F0B429] px-5 text-base font-extrabold text-[#16120D] shadow-[0_12px_30px_rgba(240,180,41,.18)] transition hover:brightness-105 active:scale-[.99] disabled:opacity-50',
    texto: 'text-text',
    suave: 'text-text-muted',
    borda: 'border-border',
    destaque: 'text-[#F0B429]',
    chip: 'border-border bg-surface-2 text-text-muted',
    chipOn: 'border-[#F0B429] bg-[#F0B429]/15 text-text',
    fundo: 'bg-surface-2',
  },
  tf: {
    cartao: 'tf-cartao',
    campo: 'tf-campo',
    area: 'tf-campo min-h-[132px] resize-y py-3 leading-relaxed',
    rotulo: 'tf-rotulo',
    botao: 'tf-botao min-h-[54px] w-full text-base font-extrabold',
    texto: 'text-tf-texto',
    suave: 'text-tf-suave',
    borda: 'border-tf-borda',
    destaque: 'text-tf-marca-texto',
    chip: 'border-tf-borda bg-tf-card text-tf-suave',
    chipOn: 'border-tf-marca bg-tf-marca-clara text-tf-marca-texto',
    fundo: 'bg-tf-marca-clara/60',
  },
}

const RASCUNHO = 'depoimento:rascunho-v1'
const POPUP = 'depoimento:popup-v1'
const COR_NIVEL = { fraco: '#E5484D', bom: '#F5A524', forte: '#30A46C' }
const NOME_NIVEL = { fraco: 'Fraco', bom: 'Bom', forte: 'Forte' }

function lerRascunho(): Partial<EntradaDepoimento> | null {
  try {
    const x = JSON.parse(window.localStorage.getItem(RASCUNHO) ?? 'null')
    return x && typeof x === 'object' ? x : null
  } catch {
    return null
  }
}

export default function FormDepoimento({ onde, tema, situacao, inicial, status, restantes, aberto }: DadosForm) {
  const c = C[tema]
  const travado = status === 'escolhido' || status === 'recusado' || (!aberto && status === 'novo')
  const [d, setD] = useState<Partial<EntradaDepoimento>>(inicial)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviado, setEnviado] = useState<null | 'novo' | 'editado'>(null)
  const [verExemplo, setVerExemplo] = useState(false)
  const carregou = useRef(false)

  // rascunho: só para quem ainda não enviou (quem já enviou edita o que está no banco)
  useEffect(() => {
    if (status === 'novo' && !travado) {
      const r = lerRascunho()
      if (r) setD((atual) => ({ ...atual, ...r }))
    }
    carregou.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!carregou.current || status !== 'novo' || travado || enviado) return
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(RASCUNHO, JSON.stringify(d))
      } catch {}
    }, 500)
    return () => window.clearTimeout(t)
  }, [d, status, travado, enviado])

  const av = useMemo(() => avaliarDepoimento({ antes: d.antes, duvida: d.duvida, como_usa: d.como_usa, resultado: d.resultado, recomenda: d.recomenda }), [d.antes, d.duvida, d.como_usa, d.resultado, d.recomenda])
  const premios = opcoesDePremio(situacao)
  const muda = <K extends keyof EntradaDepoimento>(k: K, v: EntradaDepoimento[K]) => setD((x) => ({ ...x, [k]: v }))
  const sobre = d.sobre ?? []

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setEnviando(true)
    const r = await enviarDepoimentoAcao(d, onde).catch(() => ({ ok: false as const, erro: 'Sem conexão. Confira a internet e tente de novo.' }))
    setEnviando(false)
    if (!r.ok) {
      setErro(r.erro)
      return
    }
    try {
      window.localStorage.removeItem(RASCUNHO)
      window.localStorage.setItem(POPUP, JSON.stringify({ ...lerEstadoPopup(JSON.parse(window.localStorage.getItem(POPUP) ?? 'null')), enviado: true }))
    } catch {}
    setEnviado(r.novo ? 'novo' : 'editado')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (enviado) {
    return (
      <div className={`${c.cartao} mx-auto max-w-2xl p-6 text-center sm:p-10`}>
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#30A46C] text-3xl text-white" aria-hidden>✓</span>
        <h2 className={`mt-5 text-2xl font-extrabold ${c.texto}`}>{enviado === 'novo' ? 'Depoimento recebido!' : 'Alterações salvas!'}</h2>
        <p className={`mx-auto mt-3 max-w-md leading-relaxed ${c.suave}`}>
          Obrigado por contar a sua história. Vamos ler todos e escolher os {VAGAS} melhores. Se o seu for escolhido, avisamos no WhatsApp e o seu prêmio entra na sua conta.
        </p>
        <p className={`mx-auto mt-3 max-w-md text-sm ${c.suave}`}>Até a escolha, você pode voltar aqui e melhorar o texto quando quiser.</p>
        <button type="button" onClick={() => setEnviado(null)} className={`mt-6 text-sm font-bold underline underline-offset-4 ${c.destaque}`}>
          Ver ou melhorar o meu depoimento
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={enviar} className="mx-auto max-w-2xl space-y-5 pb-10">
      {/* abertura */}
      <header className={`${c.cartao} relative overflow-hidden p-5 sm:p-7`}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(240,180,41,.28),transparent_65%)]" aria-hidden />
        <p className={`text-xs font-extrabold uppercase tracking-[0.18em] ${c.destaque}`}>Depoimento premiado · {VAGAS} vagas</p>
        <h1 className={`mt-2 text-[26px] font-extrabold leading-tight tracking-[-0.02em] sm:text-3xl ${c.texto}`}>Ganhe 1 ano de qualquer app</h1>
        <p className={`mt-3 leading-relaxed ${c.suave}`}>
          Conte, com detalhes e números, como o app mudou a sua barbearia. Os {VAGAS} depoimentos mais completos ganham 1 ano de BarberMeta, Tarefix ou Extrafix: você escolhe qual.
        </p>
        <div className="mt-4 flex items-center gap-2">
          {APPS_DEPOIMENTO.map((a) => (
            <IconeApp key={a} app={a} tamanho={34} />
          ))}
          <span className={`ml-2 text-sm font-bold ${c.texto}`}>{aberto ? `${restantes} de ${VAGAS} vagas abertas` : 'Vagas preenchidas'}</span>
        </div>
        <ul className={`mt-5 grid gap-2 text-sm sm:grid-cols-3 ${c.texto}`}>
          {['Números de antes e depois', 'Como você usa no dia a dia', 'Sinceridade, até nas dificuldades'].map((t) => (
            <li key={t} className={`flex items-start gap-2 rounded-xl px-3 py-2 ${c.fundo}`}>
              <span className="mt-0.5 text-[#30A46C]" aria-hidden>✓</span>
              {t}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setVerExemplo((v) => !v)} aria-expanded={verExemplo} className={`mt-4 text-sm font-bold underline underline-offset-4 ${c.destaque}`}>
          {verExemplo ? 'Esconder o exemplo' : 'Ver um depoimento fraco e um forte'}
        </button>
        {verExemplo && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className={`rounded-xl border p-4 ${c.borda}`}>
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#E5484D]">Fraco: não dá para usar</p>
              <p className={`mt-2 text-sm italic ${c.suave}`}>“{EXEMPLO_FRACO}”</p>
              <p className={`mt-2 text-xs ${c.suave}`}>Não diz o que mudou, nem quanto, nem em quanto tempo.</p>
            </div>
            <div className="rounded-xl border border-[#30A46C]/50 p-4">
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#30A46C]">Forte: é isso que buscamos</p>
              <p className={`mt-2 text-sm italic ${c.texto}`}>“{EXEMPLO_FORTE[onde]}”</p>
              <p className={`mt-2 text-xs ${c.suave}`}>Tem o antes, a rotina, números e o prazo.</p>
            </div>
          </div>
        )}
      </header>

      {status === 'enviado' && (
        <p className={`${c.cartao} border-[#30A46C]/50 p-4 text-sm ${c.texto}`}>
          <strong>Seu depoimento já foi recebido.</strong> Você pode melhorar o texto e salvar de novo até a escolha.
        </p>
      )}
      {status === 'escolhido' && (
        <div className={`${c.cartao} border-[#30A46C]/60 p-5`}>
          <p className={`text-lg font-extrabold ${c.texto}`}>🎉 Seu depoimento foi escolhido!</p>
          <p className={`mt-1 ${c.suave}`}>O seu prêmio, 1 ano de {NOME[(d.premio_app as AppDepoimento) ?? onde]}, já está na sua conta. Muito obrigado!</p>
        </div>
      )}
      {status === 'recusado' && (
        <p className={`${c.cartao} p-4 text-sm ${c.suave}`}>Desta vez o seu depoimento não ficou entre os escolhidos. Muito obrigado por participar!</p>
      )}
      {!aberto && status === 'novo' && (
        <p className={`${c.cartao} p-4 text-sm ${c.suave}`}>As {VAGAS} vagas já foram preenchidas. Obrigado pelo interesse!</p>
      )}

      <fieldset disabled={travado || enviando} className="space-y-5">
        {/* quem é */}
        <section className={`${c.cartao} space-y-4 p-5 sm:p-6`}>
          <h2 className={`text-lg font-extrabold ${c.texto}`}>Sobre você</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={c.rotulo}>Seu nome</span>
              <input className={c.campo} value={d.nome ?? ''} onChange={(e) => muda('nome', e.target.value)} maxLength={80} autoComplete="name" required />
            </label>
            <label className="block">
              <span className={c.rotulo}>Barbearia</span>
              <input className={c.campo} value={d.barbearia ?? ''} onChange={(e) => muda('barbearia', e.target.value)} maxLength={80} required />
            </label>
            <label className="block">
              <span className={c.rotulo}>Cidade e estado</span>
              <input className={c.campo} value={d.cidade ?? ''} onChange={(e) => muda('cidade', e.target.value)} maxLength={80} placeholder="Ex.: Goiânia/GO" required />
            </label>
            <label className="block">
              <span className={c.rotulo}>Quantos barbeiros na equipe</span>
              <input className={c.campo} type="number" inputMode="numeric" min={0} max={500} value={d.equipe ?? ''} onChange={(e) => muda('equipe', e.target.value)} placeholder="Ex.: 5" />
            </label>
          </div>
          <div>
            <span className={c.rotulo}>Sua função</span>
            <div className="flex flex-wrap gap-2">
              {CARGOS.map((x) => (
                <button key={x} type="button" onClick={() => muda('cargo', x)} aria-pressed={d.cargo === x} className={`min-h-[44px] rounded-full border px-4 text-sm font-bold transition ${d.cargo === x ? c.chipOn : c.chip}`}>
                  {x}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={c.rotulo}>Há quanto tempo usa</span>
              <select className={c.campo} value={d.tempo_de_uso ?? ''} onChange={(e) => muda('tempo_de_uso', e.target.value)} required>
                <option value="" disabled>Escolha</option>
                {TEMPOS_DE_USO.map((x) => (
                  <option key={x} value={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={c.rotulo}>WhatsApp com DDD</span>
              <input className={c.campo} type="tel" inputMode="tel" value={d.whatsapp ?? ''} onChange={(e) => muda('whatsapp', e.target.value)} maxLength={20} placeholder="(62) 99999-9999" autoComplete="tel" required />
            </label>
          </div>
          <label className="block">
            <span className={c.rotulo}>Instagram da barbearia (opcional)</span>
            <input className={c.campo} value={d.instagram ?? ''} onChange={(e) => muda('instagram', e.target.value)} maxLength={40} placeholder="@suabarbearia" autoCapitalize="none" />
          </label>
          <div>
            <span className={c.rotulo}>Seu depoimento é sobre</span>
            <div className="flex flex-wrap gap-2">
              {APPS_DEPOIMENTO.map((a) => {
                const on = sobre.includes(a)
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={on}
                    onClick={() => muda('sobre', on ? sobre.filter((x) => x !== a) : [...sobre, a])}
                    className={`flex min-h-[44px] items-center gap-2 rounded-full border py-1 pl-1 pr-4 text-sm font-bold transition ${on ? c.chipOn : c.chip}`}
                  >
                    <IconeApp app={a} tamanho={30} />
                    {NOME[a]}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* as 5 perguntas */}
        {PERGUNTAS.map((p) => {
          const t = (d[p.campo] ?? '').replace(/\s+/g, ' ').trim()
          const ok = t.length >= p.minimo
          return (
            <section key={p.campo} className={`${c.cartao} p-5 sm:p-6`}>
              <label htmlFor={`dep-${p.campo}`} className={`block text-lg font-extrabold leading-snug ${c.texto}`}>{p.titulo}</label>
              <p className={`mt-1 text-sm ${c.suave}`}>{p.ajuda}</p>
              <textarea
                id={`dep-${p.campo}`}
                className={`${c.area} mt-3`}
                value={d[p.campo] ?? ''}
                onChange={(e) => muda(p.campo as CampoTexto, e.target.value)}
                maxLength={p.maximo}
                placeholder={`Ex.: ${EXEMPLOS[onde][p.campo]}`}
                rows={5}
                required
              />
              <p className={`mt-1.5 text-xs font-bold ${ok ? 'text-[#30A46C]' : c.suave}`}>
                {ok ? `✓ ${t.length} letras` : `${t.length} de ${p.minimo} letras no mínimo`}
              </p>
            </section>
          )
        })}

        {/* medidor de força */}
        <section className={`${c.cartao} p-5 sm:p-6`} aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className={`text-lg font-extrabold ${c.texto}`}>Força do depoimento</h2>
            <span className="whitespace-nowrap text-2xl font-black tabular-nums" style={{ color: COR_NIVEL[av.nivel] }}>
              {av.pontos}
              <span className={`text-sm font-bold ${c.suave}`}>/100 · {NOME_NIVEL[av.nivel]}</span>
            </span>
          </div>
          <div className={`mt-3 h-2.5 overflow-hidden rounded-full ${c.fundo}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={av.pontos} aria-label="Força do depoimento">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(4, av.pontos)}%`, background: COR_NIVEL[av.nivel] }} />
          </div>
          {av.dicas.length > 0 ? (
            <ul className={`mt-4 space-y-2 text-sm ${c.texto}`}>
              {av.dicas.map((x) => (
                <li key={x} className="flex gap-2">
                  <span aria-hidden>💡</span>
                  {x}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm font-bold text-[#30A46C]">Excelente! Esse é o tipo de depoimento que ganha.</p>
          )}
          <p className={`mt-3 text-xs ${c.suave}`}>Os mais fortes têm mais chance, mas quem escolhe somos nós, lendo um por um.</p>
        </section>

        {/* prêmio */}
        <section className={`${c.cartao} p-5 sm:p-6`}>
          <h2 className={`text-lg font-extrabold ${c.texto}`}>Se você ganhar, qual app quer?</h2>
          <div className="mt-3 grid gap-2">
            {premios.map((o) => {
              const on = d.premio_app === o.app
              return (
                <label
                  key={o.app}
                  className={`flex min-h-[64px] items-center gap-3 rounded-2xl border p-3 transition ${o.pode ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'} ${on ? c.chipOn : c.chip}`}
                >
                  <input type="radio" name="premio" className="sr-only" checked={on} disabled={!o.pode} onChange={() => muda('premio_app', o.app)} />
                  <IconeApp app={o.app} tamanho={40} />
                  <span className="flex-1">
                    <span className={`block font-extrabold ${c.texto}`}>{o.titulo}</span>
                    <span className={`block text-sm ${c.suave}`}>{o.texto}</span>
                  </span>
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${on ? 'border-current' : c.borda}`} aria-hidden>
                    {on && <span className="h-3 w-3 rounded-full bg-current" />}
                  </span>
                </label>
              )
            })}
          </div>
        </section>

        {/* autorização */}
        <section className={`${c.cartao} space-y-3 p-5 sm:p-6`}>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#30A46C]" checked={d.autoriza_uso === true} onChange={(e) => muda('autoriza_uso', e.target.checked)} required />
            <span className={`text-sm leading-relaxed ${c.texto}`}>
              Autorizo a Demôi a usar este depoimento, com o meu nome, a minha barbearia e a cidade, em páginas de venda, anúncios e redes sociais. O texto pode ser resumido, sem mudar o sentido.
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#30A46C]" checked={d.topa_video === true} onChange={(e) => muda('topa_video', e.target.checked)} />
            <span className={`text-sm leading-relaxed ${c.texto}`}>Topo gravar um vídeo curto contando isso, se for escolhido (opcional).</span>
          </label>
        </section>
      </fieldset>

      {!travado && (
        <div className="space-y-3">
          {erro && (
            <p role="alert" className="rounded-xl border border-[#E5484D]/50 bg-[#E5484D]/10 p-3 text-sm font-bold text-[#E5484D]">
              {erro}
            </p>
          )}
          <button type="submit" disabled={enviando} className={c.botao}>
            {enviando ? 'Enviando…' : status === 'enviado' ? 'Salvar alterações' : 'Enviar meu depoimento'}
          </button>
          {status === 'novo' && <p className={`text-center text-xs ${c.suave}`}>O que você escreve fica salvo neste aparelho até enviar.</p>}
        </div>
      )}
    </form>
  )
}
