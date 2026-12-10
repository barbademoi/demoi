'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { APPS, NOME_APP, linkWhats, mensagemDeAcesso, type App, type Validade } from '@/lib/centralVendas/pessoas'
import { concederAcao, type ResultadoConceder } from './acoes'

const DESCRICAO: Record<App, string> = { barbermeta: 'metas e financeiro', tarefix: 'tarefas da equipe', extrafix: 'plano de vendas' }

/** Dar acesso a qualquer pessoa (mentorado, cortesia, parceiro): um login para os apps escolhidos. */
export default function ConcederAcesso() {
  const [aberto, setAberto] = useState(false)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<Extract<ResultadoConceder, { ok: true }> | null>(null)
  const [apps, setApps] = useState<App[]>(['barbermeta', 'tarefix', 'extrafix'])
  const [validade, setValidade] = useState<Validade>('sem-prazo')
  const [mentorado, setMentorado] = useState(true)
  const [whats, setWhats] = useState('')
  const router = useRouter()

  const precisaNegocio = apps.includes('tarefix') || apps.includes('extrafix')
  const trocar = (a: App) => setApps((v) => (v.includes(a) ? v.filter((x) => x !== a) : [...v, a]))

  function abrir() {
    setErro(null)
    setFeito(null)
    setApps(['barbermeta', 'tarefix', 'extrafix'])
    setValidade('sem-prazo')
    setMentorado(true)
    setWhats('')
    setAberto(true)
  }

  function enviar(fd: FormData) {
    setErro(null)
    iniciar(async () => {
      const r = await concederAcao({
        nome: String(fd.get('nome') ?? ''),
        email: String(fd.get('email') ?? ''),
        negocio: String(fd.get('negocio') ?? ''),
        apps,
        validade,
        mentorado,
      })
      if (!r.ok) setErro(r.erro)
      else {
        setFeito(r)
        router.refresh()
      }
    })
  }

  const msg = feito ? mensagemDeAcesso({ nome: feito.nome, email: feito.email, senha: feito.senha, apps: feito.apps, origem: window.location.origin }) : ''

  return (
    <>
      <button type="button" onClick={abrir} className="btn-primary !px-4 !py-2 text-sm">
        + Conceder acesso
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={() => !pendente && setAberto(false)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-fire-borda bg-fire-painel p-5 sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-fire-texto">{feito ? 'Acesso liberado' : 'Conceder acesso'}</h2>
                {!feito && <p className="mt-1 text-xs text-fire-suave">Um login só para os apps que você marcar. Se o e-mail já tem conta, ele entra com a senha de sempre.</p>}
              </div>
              <button type="button" onClick={() => setAberto(false)} className="text-sm text-fire-suave hover:text-fire-texto" aria-label="Fechar">
                ✕
              </button>
            </div>

            {feito ? (
              <div className="mt-4 space-y-4">
                <p className="text-sm text-fire-texto">
                  <b>{feito.nome}</b> já pode usar: {feito.apps.map((a) => NOME_APP[a]).join(', ')}.
                </p>
                <div className="space-y-1 rounded-xl border border-fire-borda bg-fire-fundo p-4 text-sm">
                  <p>
                    <span className="text-fire-suave">E-mail:</span> <b className="text-fire-texto">{feito.email}</b>
                  </p>
                  {feito.senha ? (
                    <p>
                      <span className="text-fire-suave">Senha provisória:</span> <b className="font-mono text-base text-fire-texto">{feito.senha}</b>
                    </p>
                  ) : (
                    <p className="text-fire-suave">Esse e-mail já tinha conta: a senha é a mesma de sempre.</p>
                  )}
                </div>
                {feito.senha && <p className="text-xs text-fire-suave">Anote ou envie agora: a senha provisória não aparece de novo.</p>}
                {feito.avisos.map((a) => (
                  <p key={a} className="text-xs text-fire-suave">
                    {a}
                  </p>
                ))}
                <label className="block">
                  <span className="text-xs font-semibold text-fire-suave">WhatsApp (opcional, para abrir a conversa direto)</span>
                  <input value={whats} onChange={(e) => setWhats(e.target.value)} inputMode="tel" placeholder="(11) 99999-9999" className="input mt-1 w-full" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <a className="btn-primary text-center text-sm" href={linkWhats(whats || null, msg)} target="_blank" rel="noopener noreferrer">
                    Enviar no WhatsApp
                  </a>
                  <button type="button" className="rounded-xl border border-fire-borda px-3 py-2 text-sm font-semibold text-fire-texto hover:border-fire-marca/50" onClick={() => navigator.clipboard?.writeText(msg).catch(() => prompt('Copie:', msg))}>
                    Copiar mensagem
                  </button>
                </div>
                <button type="button" className="w-full rounded-xl border border-fire-borda px-3 py-2 text-sm text-fire-suave hover:text-fire-texto" onClick={abrir}>
                  Liberar para outra pessoa
                </button>
              </div>
            ) : (
              <form action={enviar} className="mt-4 space-y-4">
                <fieldset>
                  <legend className="text-xs font-semibold text-fire-suave">Apps</legend>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {APPS.map((a) => {
                      const on = apps.includes(a)
                      return (
                        <label key={a} className={`min-w-0 cursor-pointer rounded-xl border px-2.5 py-2.5 transition ${on ? 'border-fire-marca/60 bg-fire-marca/10' : 'border-fire-borda hover:border-fire-suave/40'}`}>
                          <input type="checkbox" className="sr-only" checked={on} onChange={() => trocar(a)} />
                          <span className="flex items-center gap-1.5 text-[13px] font-bold text-fire-texto sm:text-sm">
                            <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] ${on ? 'border-fire-marca bg-fire-marca text-fire-fundo' : 'border-fire-borda'}`}>{on ? '✓' : ''}</span>
                            {NOME_APP[a]}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-fire-suave">{DESCRICAO[a]}</span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
                <label className="block">
                  <span className="text-xs font-semibold text-fire-suave">Nome</span>
                  <input name="nome" required autoFocus className="input mt-1 w-full" placeholder="Ex.: João Silva" />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-fire-suave">E-mail (o login)</span>
                  <input name="email" type="email" required className="input mt-1 w-full" autoComplete="off" />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-fire-suave">Barbearia{precisaNegocio ? '' : ' (opcional)'}</span>
                  <input name="negocio" required={precisaNegocio} className="input mt-1 w-full" placeholder="Ex.: Barbearia do João" />
                </label>
                <fieldset>
                  <legend className="text-xs font-semibold text-fire-suave">Validade</legend>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {(
                      [
                        ['sem-prazo', 'Sem prazo', 'até você tirar'],
                        ['1-ano', '1 ano', 'vence em 12 meses'],
                      ] as const
                    ).map(([v, t, d]) => (
                      <label key={v} className={`cursor-pointer rounded-xl border px-3 py-2.5 transition ${validade === v ? 'border-fire-marca/60 bg-fire-marca/10' : 'border-fire-borda hover:border-fire-suave/40'}`}>
                        <input type="radio" name="validade" className="sr-only" checked={validade === v} onChange={() => setValidade(v)} />
                        <span className="block text-sm font-bold text-fire-texto">{t}</span>
                        <span className="block text-[11px] text-fire-suave">{d}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-fire-borda px-3 py-2.5">
                  <input type="checkbox" checked={mentorado} onChange={(e) => setMentorado(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--fire-marca))]" />
                  <span>
                    <span className="block text-sm font-bold text-fire-texto">É mentorado</span>
                    <span className="block text-[11px] text-fire-suave">Aparece no filtro Mentorados</span>
                  </span>
                </label>
                {erro && <p className="rounded-lg border border-fire-vermelho/30 bg-fire-vermelho/[0.08] px-3 py-2 text-sm text-red-200">{erro}</p>}
                <button type="submit" className="btn-primary w-full text-sm" disabled={pendente || !apps.length}>
                  {pendente ? 'Liberando…' : 'Liberar acesso'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  )
}
