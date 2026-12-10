'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { NOME_APP, linkWhats, mensagemDeAcesso, type AcessoApp, type App, type Pessoa } from '@/lib/centralVendas/pessoas'
import { mentoradoAcao, mudarAppAcao, notaAcao, novaSenhaAcao, plusAcao, type AcaoApp } from './acoes'

const SIGLA: Record<App, string> = { barbermeta: 'BM', tarefix: 'TF', extrafix: 'XF' }

/** Cor do estado: laranja = ligado, âmbar = vencendo, vermelho = vencido/suspenso, apagado = sem. Sempre com o texto junto. */
const PONTO: Record<AcessoApp['estado'], string> = {
  ativo: 'bg-fire-marca shadow-[0_0_8px_rgb(var(--fire-marca)/0.8)]',
  vence: 'bg-amber-300',
  vencido: 'bg-fire-vermelho',
  suspenso: 'bg-fire-vermelho',
  sem: 'bg-fire-borda',
}

export function Selo({ app, a }: { app: App; a: AcessoApp }) {
  const on = a.estado !== 'sem'
  return (
    <span
      title={`${NOME_APP[app]}: ${a.rotulo}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${on ? 'border-fire-borda bg-fire-painel2 text-fire-texto' : 'border-fire-borda/60 text-fire-suave/60'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${PONTO[a.estado]}`} />
      {SIGLA[app]}
    </span>
  )
}

function quando(iso: string | null, agora: number): string {
  if (!iso) return 'nunca entrou'
  const min = Math.round((agora - new Date(iso).getTime()) / 60_000)
  if (min < 2) return 'usando agora'
  if (min < 60) return `usou há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `usou há ${h} h`
  const d = Math.round(h / 24)
  if (d < 31) return `usou há ${d} dia${d > 1 ? 's' : ''}`
  const m = Math.round(d / 30)
  return m < 12 ? `usou há ${m} ${m > 1 ? 'meses' : 'mês'}` : `usou há ${Math.round(m / 12)} ano${m >= 24 ? 's' : ''}`
}

const dataBR = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))

const BOTAO = 'rounded-lg border border-fire-borda bg-fire-painel2 px-2.5 py-1.5 text-xs font-semibold text-fire-texto transition hover:border-fire-marca/50 disabled:opacity-50'
const BOTAO_MARCA = 'rounded-lg border border-fire-marca/50 bg-fire-marca/15 px-2.5 py-1.5 text-xs font-semibold text-fire-texto transition hover:bg-fire-marca/25 disabled:opacity-50'
const BOTAO_PERIGO = 'rounded-lg px-2 py-1.5 text-xs font-semibold text-fire-vermelho/90 transition hover:bg-fire-vermelho/10 hover:text-fire-vermelho disabled:opacity-50'

export default function PessoaCartao({ p, agora, euId }: { p: Pessoa; agora: number; euId: string }) {
  const [aberto, setAberto] = useState(false)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [nota, setNota] = useState(p.nota ?? '')
  const [senha, setSenha] = useState<string | null>(null)
  const router = useRouter()
  const eu = p.id === euId

  function rodar(fn: () => Promise<{ ok: true; aviso?: string } | { ok: false; erro: string }>, ok?: string) {
    setErro(null)
    setAviso(null)
    iniciar(async () => {
      const r = await fn()
      if (!r.ok) setErro(r.erro)
      else {
        setAviso(r.aviso ?? ok ?? 'Feito.')
        router.refresh()
      }
    })
  }

  function app(a: App, acao: AcaoApp) {
    const nome = NOME_APP[a]
    if (acao === 'tirar' && !confirm(`Tirar o ${nome} de ${p.nome}?\n\n${a === 'barbermeta' ? 'O login no BarberMeta para na hora. Os dados da barbearia ficam guardados.' : 'O app para na hora. Os dados ficam guardados.'}\n\nDá para liberar de novo quando quiser.`)) return
    let negocio = p.negocio ?? ''
    if (a !== 'barbermeta' && !p.empresa && acao !== 'tirar') {
      const r = prompt(`Nome da barbearia para o ${nome}:`, negocio)
      if (r === null) return
      negocio = r
    }
    const texto = acao === 'tirar' ? `${nome} tirado.` : acao === 'sem-prazo' ? `${nome} liberado sem prazo.` : `${nome}: +1 ano.`
    rodar(() => mudarAppAcao(p.id, a, acao, negocio), texto)
  }

  function gerarSenha() {
    if (!confirm(`Gerar uma senha nova para ${p.nome}?\n\nA senha atual para de funcionar. Você manda a nova pelo WhatsApp.`)) return
    setErro(null)
    iniciar(async () => {
      const r = await novaSenhaAcao(p.id)
      if (!r.ok) setErro(r.erro)
      else setSenha(r.senha)
    })
  }

  const appsLigados = (['barbermeta', 'tarefix', 'extrafix'] as App[]).filter((a) => p[a].estado === 'ativo' || p[a].estado === 'vence')
  const msgSenha = senha ? mensagemDeAcesso({ nome: p.nome, email: p.email, senha, apps: appsLigados.length ? appsLigados : ['barbermeta'], origem: typeof window === 'undefined' ? '' : window.location.origin }) : ''

  return (
    <li className={`fire-painel overflow-hidden transition ${aberto ? 'border-fire-marca/35' : ''}`}>
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-fire-borda bg-fire-painel2 text-sm font-bold uppercase text-fire-marca-clara">
          {p.nome.slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-fire-texto">{p.nome}</span>
            {p.mentorado && <span className="shrink-0 rounded-full border border-fire-marca/40 bg-fire-marca/10 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-fire-marca-clara">mentorado</span>}
            {eu && <span className="shrink-0 rounded-full border border-fire-borda px-1.5 py-px text-[10px] font-bold uppercase text-fire-suave">você</span>}
          </span>
          <span className="block truncate text-xs text-fire-suave">
            {p.negocio ? `${p.negocio} · ` : ''}
            {quando(p.ultimoUso, agora)}
          </span>
        </span>
        <span className="flex shrink-0 gap-1">
          <Selo app="barbermeta" a={p.barbermeta} />
          <Selo app="tarefix" a={p.tarefix} />
          <Selo app="extrafix" a={p.extrafix} />
        </span>
      </button>

      {aberto && (
        <div className="space-y-3 border-t border-fire-borda px-4 pb-4 pt-3">
          <p className="break-all text-xs text-fire-suave">
            {p.email}
            {p.whatsapp && <> · {p.whatsapp}</>} · conta desde {dataBR(p.criadoEm)}
            {p.ultimoUso && <> · último uso {dataBR(p.ultimoUso)}</>}
          </p>

          <div className="grid gap-2 sm:grid-cols-3">
            {(['barbermeta', 'tarefix', 'extrafix'] as App[]).map((a) => {
              const s = p[a]
              const on = s.estado === 'ativo' || s.estado === 'vence'
              const vitalicio = a === 'barbermeta' && p.barbermeta.tipo === 'vitalicio' && on
              return (
                <div key={a} className="rounded-xl border border-fire-borda bg-fire-fundo/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-fire-texto">{NOME_APP[a]}</p>
                    <span className="flex items-center gap-1.5 text-xs text-fire-suave">
                      <span className={`h-1.5 w-1.5 rounded-full ${PONTO[s.estado]}`} />
                      {s.rotulo}
                    </span>
                  </div>
                  {a === 'barbermeta' && p.barbermeta.temConta && (
                    <p className="mt-1 text-[11px] text-fire-suave">
                      Plus {p.barbermeta.plus ? 'ligado' : 'desligado'}
                      {p.barbermeta.origem ? ` · origem ${p.barbermeta.origem}` : ''}
                    </p>
                  )}
                  {a !== 'barbermeta' && p.empresa && !p.empresa.ativo && <p className="mt-1 text-[11px] text-fire-vermelho">Conta suspensa no Tarefix</p>}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {!on ? (
                      <>
                        <button type="button" className={BOTAO_MARCA} disabled={pendente} onClick={() => app(a, 'sem-prazo')}>
                          {a === 'barbermeta' ? 'Liberar vitalício' : 'Liberar sem prazo'}
                        </button>
                        <button type="button" className={BOTAO} disabled={pendente} onClick={() => app(a, 'mais-um-ano')}>
                          Liberar 1 ano
                        </button>
                      </>
                    ) : (
                      <>
                        {!vitalicio && (
                          <button type="button" className={BOTAO} disabled={pendente} onClick={() => app(a, 'mais-um-ano')}>
                            +1 ano
                          </button>
                        )}
                        {s.ate !== null && (
                          <button type="button" className={BOTAO} disabled={pendente} onClick={() => app(a, 'sem-prazo')}>
                            {a === 'barbermeta' ? 'Tornar vitalício' : 'Sem prazo'}
                          </button>
                        )}
                        {a === 'barbermeta' && (
                          <button type="button" className={BOTAO} disabled={pendente} onClick={() => rodar(() => plusAcao(p.id, !p.barbermeta.plus), p.barbermeta.plus ? 'Plus desligado.' : 'Plus ligado.')}>
                            {p.barbermeta.plus ? 'Tirar Plus' : 'Ligar Plus'}
                          </button>
                        )}
                        {!eu && (
                          <button type="button" className={BOTAO_PERIGO} disabled={pendente} onClick={() => app(a, 'tirar')}>
                            Tirar
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className={p.mentorado ? BOTAO_MARCA : BOTAO}
              disabled={pendente}
              onClick={() => rodar(() => mentoradoAcao(p.id, !p.mentorado), p.mentorado ? 'Não é mais mentorado.' : 'Marcado como mentorado.')}
            >
              {p.mentorado ? '★ Mentorado' : '☆ Marcar mentorado'}
            </button>
            {!eu && (
              <button type="button" className={BOTAO} disabled={pendente} onClick={gerarSenha}>
                Gerar senha nova
              </button>
            )}
            {p.whatsapp && (
              <a className={BOTAO} href={linkWhats(p.whatsapp, `Oi, ${p.nome.split(' ')[0]}! Aqui é o Carlos.`)} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            )}
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              rodar(() => notaAcao(p.id, nota), 'Anotação salva.')
            }}
          >
            <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} placeholder="Anotação (só você vê)" className="input h-9 min-w-0 flex-1 px-3 py-1 text-sm" />
            <button type="submit" className={BOTAO} disabled={pendente || nota === (p.nota ?? '')}>
              Salvar
            </button>
          </form>

          {senha && (
            <div className="rounded-xl border border-fire-marca/40 bg-fire-marca/[0.07] p-3 text-sm">
              <p className="text-fire-suave">
                Senha nova: <b className="font-mono text-base text-fire-texto">{senha}</b>
              </p>
              <p className="mt-1 text-xs text-fire-suave">Ela não aparece de novo. No BarberMeta, o app pede para trocar no primeiro acesso.</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <a className={BOTAO_MARCA} href={linkWhats(p.whatsapp, msgSenha)} target="_blank" rel="noopener noreferrer">
                  Mandar no WhatsApp
                </a>
                <button type="button" className={BOTAO} onClick={() => navigator.clipboard?.writeText(msgSenha).then(() => setAviso('Mensagem copiada.'), () => prompt('Copie:', msgSenha))}>
                  Copiar mensagem
                </button>
              </div>
            </div>
          )}

          {(erro || aviso) && (
            <p role="status" className={`text-xs ${erro ? 'text-fire-vermelho' : 'text-fire-suave'}`}>
              {pendente ? 'Salvando…' : erro ?? aviso}
            </p>
          )}
          {pendente && !erro && !aviso && <p className="text-xs text-fire-suave">Salvando…</p>}
        </div>
      )}
    </li>
  )
}
