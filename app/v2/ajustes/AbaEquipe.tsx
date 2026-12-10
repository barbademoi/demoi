'use client'

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { uploadFoto } from '@/lib/uploadFoto'
import Avatar from '@/components/bm2/Avatar'
import BotaoCopiar from '@/components/bm2/BotaoCopiar'
import Icone from '@/components/bm2/Icone'
import { adicionarBarbeiroV2, ativoBarbeiroV2, diasBarbeiroV2, editarBarbeiroV2 } from './acoes'
import Recado from './Recado'
import type { ProfissionalAjustes } from './TelaAjustes'

export default function AbaEquipe({ equipe, sozinho }: { equipe: ProfissionalAjustes[]; sozinho: boolean }) {
  const ativos = equipe.filter((x) => x.ativo)
  const inativos = equipe.filter((x) => !x.ativo)
  const [verInativos, setVerInativos] = useState(false)
  return (
    <div className="space-y-4">
      <NovoProfissional primeiro={ativos.length === 0} />

      <section className="b2-cartao p-4" aria-labelledby="t-equipe-lista">
        <h2 id="t-equipe-lista" className="text-[15px] font-bold">{sozinho ? 'Seu perfil' : `Equipe (${ativos.length})`}</h2>
        <p className="mb-2 text-[13px] text-b2-suave">Cada profissional tem um link próprio para a tela 2.0. Mande no WhatsApp de cada um.</p>
        {ativos.length === 0 ? (
          <p className="rounded-xl bg-b2-sup2 px-3 py-3 text-[13px] text-b2-suave">Ninguém cadastrado ainda. Use o formulário acima.</p>
        ) : (
          <ul className="divide-y divide-b2-borda">
            {ativos.map((x) => <Linha key={x.id} x={x} />)}
          </ul>
        )}
      </section>

      {inativos.length > 0 && (
        <section className="b2-cartao p-4" aria-labelledby="t-inativos">
          <button type="button" onClick={() => setVerInativos((v) => !v)} aria-expanded={verInativos} className="flex w-full items-center justify-between gap-2 text-left">
            <h2 id="t-inativos" className="text-[15px] font-bold">Desativados ({inativos.length})</h2>
            <Icone nome="seta" tamanho={18} className={`text-b2-fraco transition-transform ${verInativos ? 'rotate-90' : ''}`} />
          </button>
          {verInativos && (
            <ul className="mt-2 divide-y divide-b2-borda">
              {inativos.map((x) => <Linha key={x.id} x={x} />)}
            </ul>
          )}
        </section>
      )}

      <p className="px-1 text-[12px] text-b2-fraco">
        Desativar tira a pessoa das telas e guarda o histórico. Para apagar de vez um cadastro feito por engano, use{' '}
        <Link href="/configuracoes" className="font-semibold text-b2-suave underline">as configurações do painel de sempre</Link>
        {' '}(lá aparece tudo o que seria apagado antes de confirmar).
      </p>
    </div>
  )
}

function Linha({ x }: { x: ProfissionalAjustes }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [editando, setEditando] = useState(false)
  const [nome, setNome] = useState(x.nome)
  const [foto, setFoto] = useState<string | null>(x.foto)
  const [enviando, setEnviando] = useState(false)
  const [dias, setDias] = useState(x.dias)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const arquivo = useRef<HTMLInputElement>(null)

  function rodar(f: () => Promise<{ ok: true } | { error: string }>, msg: string, depois?: () => void) {
    setErro(null)
    setOk(null)
    iniciar(async () => {
      const r = await f()
      if ('error' in r) { setErro(r.error); return }
      setOk(msg)
      depois?.()
      router.refresh()
    })
  }

  async function trocarFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setEnviando(true)
    try {
      setFoto(await uploadFoto(f, 'barbeiros'))
    } catch {
      setErro('Não deu para enviar a foto.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Avatar nome={x.nome} foto={x.foto} tamanho={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{x.nome}</p>
          <p className="text-[12px] text-b2-suave">{x.recepcao ? 'Recepção · só na campanha de pontos' : x.dias ? `${x.dias} dias de trabalho no mês` : 'Dias de trabalho: o padrão da barbearia'}</p>
        </div>
        {x.ativo ? (
          <button type="button" onClick={() => setEditando((v) => !v)} aria-expanded={editando} className="b2-botao-2 min-h-[40px] shrink-0 px-3 text-[13px]">
            <Icone nome="lapis" tamanho={15} />{editando ? 'Fechar' : 'Editar'}
          </button>
        ) : (
          <button type="button" disabled={pendente} onClick={() => rodar(() => ativoBarbeiroV2(x.id, true), `${x.nome} voltou para a equipe.`)} className="b2-botao-2 min-h-[40px] shrink-0 px-3 text-[13px]">
            {pendente ? '…' : 'Reativar'}
          </button>
        )}
      </div>

      {x.ativo && x.link && !editando && (
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-b2-sup2 py-1.5 pl-3 pr-1.5">
          <Icone nome="link" tamanho={15} className="shrink-0 text-b2-fraco" />
          <span className="min-w-0 flex-1 truncate text-[12px] text-b2-suave">{x.link.replace(/^https?:\/\//, '')}</span>
          <BotaoCopiar texto={x.link} rotulo="Copiar" className="min-h-[36px] px-3 text-[13px]" />
        </div>
      )}

      {editando && (
        <div className="mt-3 space-y-3 rounded-xl bg-b2-sup2 p-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => arquivo.current?.click()} className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-b2-borda bg-b2-sup" aria-label="Trocar a foto">
              {foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : <Icone nome="camera" tamanho={20} className="text-b2-fraco" />}
            </button>
            <input ref={arquivo} type="file" accept="image/*" className="hidden" onChange={trocarFoto} />
            <label className="block min-w-0 flex-1">
              <span className="mb-1 block text-[12px] font-semibold text-b2-suave">Nome</span>
              <input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} className="b2-campo min-h-[44px] text-[15px]" />
            </label>
          </div>
          <button type="button" disabled={pendente || enviando} onClick={() => rodar(() => editarBarbeiroV2(x.id, nome, foto), 'Nome e foto salvos.')} className="b2-botao w-full min-h-[44px]">
            {enviando ? 'Enviando a foto…' : pendente ? 'Salvando…' : 'Salvar nome e foto'}
          </button>
          {!x.recepcao && (
            <label className="block">
              <span className="mb-1 block text-[12px] font-semibold text-b2-suave">Dias de trabalho no mês (se for diferente do padrão)</span>
              <div className="flex gap-2">
                <input type="number" inputMode="numeric" min={1} max={31} placeholder="Padrão" value={dias} onChange={(e) => setDias(e.target.value)} className="b2-campo b2-num min-h-[44px] w-28 text-[15px]" />
                <button type="button" disabled={pendente} onClick={() => rodar(() => diasBarbeiroV2(x.id, dias), dias ? `Ritmo de ${x.nome.split(' ')[0]} dividido por ${dias} dias.` : 'Volta a usar o padrão da barbearia.')} className="b2-botao-2 min-h-[44px] flex-1">Salvar dias</button>
              </div>
              <span className="mt-1 block text-[12px] text-b2-fraco">Para quem folga mais ou trabalha meio período. Em branco, usa o padrão.</span>
            </label>
          )}
          <button
            type="button"
            disabled={pendente}
            onClick={() => {
              if (window.confirm(`Desativar ${x.nome}? A pessoa sai das telas e do ranking; o histórico fica guardado e dá para reativar depois.`)) {
                rodar(() => ativoBarbeiroV2(x.id, false), `${x.nome} foi desativado.`, () => setEditando(false))
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-semibold text-b2-alerta-texto"
          >
            <Icone nome="sair" tamanho={15} />Desativar
          </button>
        </div>
      )}
      <div className="mt-1.5"><Recado erro={erro} ok={ok} /></div>
    </li>
  )
}

function NovoProfissional({ primeiro }: { primeiro: boolean }) {
  const router = useRouter()
  const [aberto, setAberto] = useState(primeiro)
  const [pendente, iniciar] = useTransition()
  const [nome, setNome] = useState('')
  const [tipo, setTipo] = useState<'barbeiro' | 'recepcionista'>('barbeiro')
  const [dias, setDias] = useState('')
  const [foto, setFoto] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const arquivo = useRef<HTMLInputElement>(null)

  async function trocarFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setEnviando(true)
    try { setFoto(await uploadFoto(f, 'barbeiros')) } catch { setErro('Não deu para enviar a foto.') } finally { setEnviando(false) }
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setOk(null)
    if (!nome.trim()) { setErro('Escreva o nome.'); return }
    const fd = new FormData()
    fd.set('nome', nome.trim())
    fd.set('tipo', tipo)
    fd.set('dias_trabalho_mes', tipo === 'barbeiro' ? dias : '')
    if (foto) fd.set('foto_url', foto)
    iniciar(async () => {
      const r = await adicionarBarbeiroV2(fd)
      if ('error' in r) { setErro(r.error); return }
      setOk(`${nome.trim()} entrou na equipe. O link já está na lista abaixo.`)
      setNome('')
      setDias('')
      setFoto(null)
      router.refresh()
    })
  }

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="b2-botao w-full">
        <Icone nome="somar" tamanho={18} />Cadastrar profissional
      </button>
    )
  }
  return (
    <form onSubmit={enviar} className="b2-cartao space-y-3 p-4">
      <h2 className="text-[15px] font-bold">Novo profissional</h2>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => arquivo.current?.click()} className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-b2-borda bg-b2-sup2" aria-label="Foto (opcional)">
          {foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : <Icone nome="camera" tamanho={20} className="text-b2-fraco" />}
        </button>
        <input ref={arquivo} type="file" accept="image/*" className="hidden" onChange={trocarFoto} />
        <label className="block min-w-0 flex-1">
          <span className="mb-1 block text-[13px] font-semibold">Nome</span>
          <input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="Como a equipe chama" className="b2-campo" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(['barbeiro', 'recepcionista'] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} className={`min-h-[48px] rounded-xl border text-[14px] font-semibold ${tipo === t ? 'border-b2-ouro bg-b2-ouro/10 text-b2-ouro-texto' : 'border-b2-borda bg-b2-sup2'}`}>
            {t === 'barbeiro' ? 'Barbeiro' : 'Recepção'}
          </button>
        ))}
      </div>
      {tipo === 'recepcionista' && <p className="text-[12px] text-b2-suave">Recepção entra só na campanha de pontos, sem meta de faturamento.</p>}
      {tipo === 'barbeiro' && (
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Dias de trabalho no mês <span className="font-normal text-b2-suave">(opcional)</span></span>
          <input type="number" inputMode="numeric" min={1} max={31} placeholder="Padrão da barbearia" value={dias} onChange={(e) => setDias(e.target.value)} className="b2-campo b2-num" />
        </label>
      )}
      <Recado erro={erro} ok={ok} />
      <div className="flex gap-2">
        {!primeiro && <button type="button" onClick={() => setAberto(false)} className="b2-botao-2 flex-1">Fechar</button>}
        <button type="submit" disabled={pendente || enviando} className="b2-botao flex-[2]">{enviando ? 'Enviando a foto…' : pendente ? 'Cadastrando…' : 'Cadastrar'}</button>
      </div>
    </form>
  )
}
