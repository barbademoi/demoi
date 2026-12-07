'use client'

import { useEffect, useState, useTransition } from 'react'
import type { EmpresaAcesso, ResultadoConcessao } from '@/lib/tarefix/acessos'
import { Erro, Interruptor, Modal, Vazio, useAcao, useAviso } from '@/components/tarefix/ui'
import { concederAcessoAcao, definirAcessoAtivo, definirExtrafix, definirTarefix, renovarExtrafix, renovarTarefixAdmin, tarefixSemVencer } from './acoes'

const dataBR = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))

export function GerenciarAcessos({ lista }: { lista: EmpresaAcesso[] }) {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const [aberto, setAberto] = useState(false)
  const [form, setForm] = useState<{ nome: string; email: string; empresa: string; produto: 'tarefix' | 'extrafix' }>({ nome: '', email: '', empresa: '', produto: 'tarefix' })
  const [resultado, setResultado] = useState<Extract<ResultadoConcessao, { ok: true }> | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const [origem, setOrigem] = useState('')
  const status = useAcao()
  const aviso = useAviso()
  useEffect(() => setOrigem(window.location.origin), [])

  const xf = form.produto === 'extrafix'
  const linkEntrar = `${origem}${xf ? '/extrafix/entrar' : '/tarefix/entrar'}`
  const textoWhats = resultado
    ? `Oi! Liberei o seu acesso ao ${xf ? 'Extrafix (plano de vendas de extras)' : 'Tarefix (checklist diário da equipe)'}.\n\nEntre em: ${linkEntrar}\nE-mail: ${resultado.email}\n${
        resultado.senha ? `Senha provisória: ${resultado.senha}\n\nDepois de entrar, troque a senha em Ajustes → Conta.` : 'Senha: a mesma que você já usa no BarberMeta.'
      }`
    : ''

  function abrir() {
    setForm({ nome: '', email: '', empresa: '', produto: 'tarefix' })
    setResultado(null)
    setErro(null)
    setAberto(true)
  }

  async function copiar(t: string) {
    try {
      await navigator.clipboard.writeText(t)
      aviso.mostrar('Copiado')
    } catch {
      prompt('Copie:', t)
    }
  }

  return (
    <div className="space-y-5">
      <button type="button" className="tf-botao w-full sm:w-auto" onClick={abrir}>
        + Conceder acesso
      </button>

      {lista.length === 0 ? (
        <Vazio titulo="Nenhuma empresa ainda" />
      ) : (
        <ul className="tf-cartao divide-y divide-tf-borda">
          {lista.map((e) => (
            <li key={e.id} className={`px-5 py-4 ${e.ativo ? '' : 'opacity-60'} ${e.matriz ? 'pl-9' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-extrabold">
                    {e.nome}
                    {e.minha && <span className="ml-2 rounded-full bg-tf-marca-clara px-2 py-0.5 text-xs font-bold text-tf-marca-texto">sua</span>}
                    {!e.ativo && <span className="ml-2 rounded-full bg-tf-texto px-2 py-0.5 text-xs font-bold text-tf-fundo">suspensa</span>}
                    {!e.tarefix && <span className="ml-2 rounded-full bg-[#0E7A3B] px-2 py-0.5 text-xs font-bold text-white">só Extrafix</span>}
                  </p>
                  {e.matriz && <p className="text-sm font-bold text-tf-marca-texto">↳ unidade de {e.matriz.nome}</p>}
                  <p className="truncate text-sm text-tf-suave">
                    {e.dono ? `${e.dono.nome} · ${e.dono.email}` : 'sem dono'}
                  </p>
                  <p className="text-xs text-tf-suave">
                    desde {dataBR(e.criado_em)} · {e.colaboradores} colaborador{e.colaboradores === 1 ? '' : 'es'}
                  </p>
                </div>
              </div>
              {e.matriz ? (
                <p className="mt-2 rounded-xl bg-tf-marca-clara/60 px-3 py-2 text-sm text-tf-suave">
                  Produtos e acesso seguem a <b className="text-tf-texto">{e.matriz.nome}</b>: mude por lá.
                </p>
              ) : (
              <>
              <div className="mt-2 rounded-xl border border-[#0E7A3B]/30 bg-[#0E7A3B]/5 px-3">
                <Interruptor
                  rotulo={e.extrafix ? '💈 EXTRAFIX liberado' : '🔒 EXTRAFIX bloqueado'}
                  descricao={
                    e.extrafix
                      ? e.extrafix_ate
                        ? `Assinatura ${e.extrafix_ate < hoje ? 'venceu em' : 'vale até'} ${e.extrafix_ate.split('-').reverse().join('/')}.`
                        : 'Plano de vendas ligado para esta empresa, sem vencimento.'
                      : 'Ligar libera o plano de vendas (metas, lembretes e avisos de venda).'
                  }
                  ligado={e.extrafix}
                  desabilitado={status.pendente}
                  aoMudar={(v) => status.rodar(() => definirExtrafix(e.id, v), () => aviso.mostrar(v ? `EXTRAFIX liberado para ${e.nome}` : `EXTRAFIX bloqueado para ${e.nome}`))}
                />
                {e.extrafix && e.extrafix_ate && (
                  <button type="button" className="mb-3 text-sm font-bold text-[#0E7A3B] underline" disabled={status.pendente} onClick={() => status.rodar(() => renovarExtrafix(e.id), () => aviso.mostrar(`EXTRAFIX de ${e.nome} renovado por mais 1 ano`))}>
                    + 1 ano de Extrafix
                  </button>
                )}
              </div>
              {(!e.tarefix || !e.minha) && (
                <div className="mt-2">
                  <Interruptor
                    rotulo={e.tarefix ? '📋 Tarefix (tarefas) liberado' : '📋 Tarefix (tarefas) desligado'}
                    descricao={
                      e.tarefix
                        ? e.tarefix_ate
                          ? `Tarefix ${e.tarefix_ate < hoje ? 'venceu em' : 'vale até'} ${e.tarefix_ate.split('-').reverse().join('/')}.`
                          : 'A empresa usa as tarefas da equipe, sem vencimento.'
                        : 'Conta só Extrafix. Ligar mostra também as tarefas no painel.'
                    }
                    ligado={e.tarefix}
                    desabilitado={status.pendente}
                    aoMudar={(v) => {
                      if (!v && !confirm(`Desligar as tarefas de ${e.nome}? O painel fica só com o Extrafix.`)) return
                      status.rodar(() => definirTarefix(e.id, v), () => aviso.mostrar(v ? 'Tarefix ligado' : 'Tarefix desligado'))
                    }}
                  />
                  {e.tarefix && (
                    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
                      <button type="button" className="text-sm font-bold text-tf-marca-texto underline" disabled={status.pendente} onClick={() => status.rodar(() => renovarTarefixAdmin(e.id), () => aviso.mostrar(`Tarefix de ${e.nome} renovado por mais 1 ano`))}>
                        + 1 ano de Tarefix
                      </button>
                      {e.tarefix_ate && (
                        <button
                          type="button"
                          className="text-sm font-bold text-tf-suave underline"
                          disabled={status.pendente}
                          onClick={() => confirm(`Tirar o vencimento do Tarefix de ${e.nome}? Ele fica liberado sem prazo.`) && status.rodar(() => tarefixSemVencer(e.id), () => aviso.mostrar('Tarefix sem vencimento'))}
                        >
                          Sem vencer
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              {!e.minha && (
                <div className="mt-2">
                  <Interruptor
                    rotulo="Acesso liberado"
                    descricao={e.ativo ? 'Desligar suspende o dono e os links da equipe dele. Os dados ficam guardados.' : 'Ligar libera de novo.'}
                    ligado={e.ativo}
                    desabilitado={status.pendente}
                    aoMudar={(v) => {
                      if (!v && !confirm(`Suspender o acesso de ${e.nome}?`)) return
                      status.rodar(() => definirAcessoAtivo(e.id, v), () => aviso.mostrar(v ? 'Acesso reativado' : 'Acesso suspenso'))
                    }}
                  />
                </div>
              )}
              </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Erro texto={status.erro} />

      <Modal aberto={aberto} aoFechar={() => !pendente && setAberto(false)} titulo={resultado ? 'Acesso liberado' : 'Conceder acesso'}>
        {resultado ? (
          <div className="space-y-4">
            <p>
              <b>{resultado.empresa}</b> já pode usar o {xf ? 'Extrafix (só o plano de vendas, sem tarefas)' : 'Tarefix'}.
            </p>
            <div className="space-y-1 rounded-2xl bg-tf-fundo p-4 text-sm">
              <p>
                <span className="text-tf-suave">Link:</span> <b className="break-all">{linkEntrar}</b>
              </p>
              <p>
                <span className="text-tf-suave">E-mail:</span> <b>{resultado.email}</b>
              </p>
              {resultado.senha ? (
                <p>
                  <span className="text-tf-suave">Senha provisória:</span> <b className="font-mono text-base">{resultado.senha}</b>
                </p>
              ) : (
                <p className="text-tf-suave">Esse e-mail já tinha conta (BarberMeta): a senha é a mesma de sempre.</p>
              )}
            </div>
            {resultado.senha && <p className="text-sm text-tf-suave">Anote ou envie agora: a senha provisória não aparece de novo.</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="tf-botao" onClick={() => copiar(textoWhats)}>
                Copiar mensagem
              </button>
              <a className="tf-botao2" href={`https://wa.me/?text=${encodeURIComponent(textoWhats)}`} target="_blank" rel="noreferrer">
                Enviar no WhatsApp
              </a>
            </div>
            <button type="button" className="tf-botao2 w-full" onClick={() => setAberto(false)}>
              Fechar
            </button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(ev) => {
              ev.preventDefault()
              setErro(null)
              iniciar(async () => {
                const r = await concederAcessoAcao(form)
                if (r.ok) setResultado(r)
                else setErro(r.erro)
              })
            }}
          >
            <fieldset>
              <legend className="tf-rotulo">O que ele vai usar</legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['tarefix', 'Tarefix', 'tarefas da equipe'],
                    ['extrafix', 'Só Extrafix', 'igual a quem compra'],
                  ] as const
                ).map(([v, t, d]) => (
                  <label key={v} className={`cursor-pointer rounded-2xl border-2 px-3 py-2.5 ${form.produto === v ? (v === 'extrafix' ? 'border-[#0E7A3B] bg-[#0E7A3B]/10' : 'border-tf-marca bg-tf-marca-clara') : 'border-tf-borda'}`}>
                    <input type="radio" name="ac-produto" value={v} className="sr-only" checked={form.produto === v} onChange={() => setForm({ ...form, produto: v })} />
                    <span className="block font-extrabold">{t}</span>
                    <span className="block text-xs text-tf-suave">{d}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="tf-rotulo" htmlFor="ac-nome">Nome do mentorado</label>
              <input id="ac-nome" className="tf-campo" autoFocus value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            <div>
              <label className="tf-rotulo" htmlFor="ac-email">E-mail (para entrar)</label>
              <input id="ac-email" type="email" className="tf-campo" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <p className="mt-1 text-sm text-tf-suave">Se já tiver conta no BarberMeta, ele entra com a mesma senha.</p>
            </div>
            <div>
              <label className="tf-rotulo" htmlFor="ac-empresa">Nome da empresa</label>
              <input id="ac-empresa" className="tf-campo" value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} placeholder="Ex.: Barbearia do João" />
            </div>
            <Erro texto={erro} />
            <button type="submit" className="tf-botao w-full" disabled={pendente || !form.nome.trim() || !form.email.trim() || !form.empresa.trim()}>
              {pendente ? 'Liberando…' : 'Liberar acesso'}
            </button>
          </form>
        )}
      </Modal>
      {aviso.elemento}
    </div>
  )
}
