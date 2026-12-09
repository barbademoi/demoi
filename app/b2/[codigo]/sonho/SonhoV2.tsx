'use client'

import { useState, useTransition } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { reais } from '@/lib/bm2/formato'
import type { Sonho, ProjecaoSonho } from '@/lib/bm2/sonho'
import { salvarSonho, guardarNoSonho, apagarSonho } from '../acoes3'

const IDEIAS = ['Moto nova', 'Viagem com a família', 'Reserva de emergência', 'Minha própria cadeira', 'Curso de barbearia', 'Carro']

function BotaoSalvar() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className="b2-botao w-full" disabled={pending}>
      <Icone nome="ok" tamanho={18} />{pending ? 'Salvando…' : 'Salvar meu sonho'}
    </button>
  )
}

const brl = (v: number) => (v > 0 ? String(v).replace('.', ',') : '')

export default function SonhoV2({ codigo, sonho }: { codigo: string; sonho: (Sonho & { projecao: ProjecaoSonho }) | null }) {
  const router = useRouter()
  const [editando, setEditando] = useState(!sonho)
  const [titulo, setTitulo] = useState(sonho?.titulo ?? '')
  const [estado, enviar] = useFormState(async (prev: Awaited<ReturnType<typeof salvarSonho>> | null, fd: FormData) => {
    const r = await salvarSonho(codigo, prev, fd)
    if (r.ok) { setEditando(false); router.refresh() }
    return r
  }, null)
  const [valor, setValor] = useState('')
  const [erroGuardar, setErroGuardar] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function mexer(tirar: boolean) {
    setErroGuardar(null)
    iniciar(async () => {
      const r = await guardarNoSonho(codigo, valor, tirar)
      if (r.ok) { setValor(''); router.refresh() } else setErroGuardar(r.erro)
    })
  }

  if (sonho && !editando) {
    const p = sonho.projecao
    return (
      <>
        <section className="b2-cartao b2-brilho p-5 text-center" aria-labelledby="t-sonho">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Seu sonho</p>
          <h2 id="t-sonho" className="mt-1 text-[22px] font-extrabold">{sonho.titulo}</h2>
          <p className="b2-num mt-3 text-[44px] font-extrabold leading-none">{p.pct}%</p>
          <div className="mx-auto mt-3 h-3 max-w-xs rounded-full bg-b2-sup3">
            <div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${Math.max(2, p.pct)}%` }} />
          </div>
          <p className="mt-3 text-[14px] text-b2-suave">
            <span className="b2-num text-b2-texto">{reais(sonho.guardado)}</span> de <span className="b2-num">{reais(sonho.valorAlvo)}</span>
          </p>
          <p className="mt-2 text-[15px]">
            {p.completo ? <strong className="text-b2-bom-texto">Você chegou lá! 🎉</strong>
              : p.quando ? <>Guardando <span className="b2-num">{reais(sonho.guardarPorMes)}</span> por mês, você chega lá em <strong>{p.quando}</strong> ({p.meses} {p.meses === 1 ? 'mês' : 'meses'}).</>
              : <>Faltam <span className="b2-num">{reais(p.falta)}</span>. Coloque quanto guarda por mês para ver quando chega.</>}
          </p>
          {sonho.apoioDono && (
            <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-b2-ouro/10 px-3 py-2 text-left text-[13px]">
              <Icone nome="presente" tamanho={14} className="mt-0.5 shrink-0 text-b2-ouro-texto" />
              <span><strong>Da barbearia:</strong> {sonho.apoioDono}</span>
            </p>
          )}
        </section>

        {!p.completo && (
          <section className="b2-cartao space-y-3 p-4" aria-labelledby="t-guardar">
            <h2 id="t-guardar" className="text-[15px] font-bold">Guardou mais?</h2>
            <input
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="R$ 0,00"
              aria-label="Valor"
              className="b2-campo b2-num text-[18px]"
            />
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button type="button" className="b2-botao" disabled={pendente || !valor} onClick={() => mexer(false)}><Icone nome="somar" tamanho={18} />Somar ao guardado</button>
              <button type="button" className="b2-botao-2 px-4" disabled={pendente || !valor} onClick={() => mexer(true)}>Tirar</button>
            </div>
            {erroGuardar && <p role="alert" className="text-[13px] text-b2-alerta-texto">{erroGuardar}</p>}
          </section>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="b2-botao-2" onClick={() => setEditando(true)}>Editar</button>
          <button
            type="button"
            className="b2-botao-2 text-b2-alerta-texto"
            onClick={() => { if (window.confirm('Apagar o seu sonho?')) iniciar(async () => { await apagarSonho(codigo); router.refresh(); setEditando(true); setTitulo('') }) }}
          >
            Apagar
          </button>
        </div>
        <p className="text-center text-[12px] text-b2-fraco">{sonho.mostrarDono ? 'O dono consegue ver este sonho.' : 'Só você vê este sonho.'}</p>
      </>
    )
  }

  return (
    <form action={enviar} className="b2-cartao space-y-4 p-4">
      <div>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Qual é o sonho?</span>
          <input name="titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={60} required className="b2-campo" placeholder="Ex.: Moto nova" />
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {IDEIAS.map((i) => (
            <button key={i} type="button" onClick={() => setTitulo(i)} className="min-h-[36px] rounded-full border border-b2-borda px-3 text-[13px] text-b2-suave">{i}</button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold">Quanto custa?</span>
        <input name="valor" inputMode="decimal" defaultValue={brl(sonho?.valorAlvo ?? 0)} required className="b2-campo b2-num" placeholder="R$ 15.000" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Já guardei</span>
          <input name="guardado" inputMode="decimal" defaultValue={brl(sonho?.guardado ?? 0)} className="b2-campo b2-num" placeholder="R$ 0" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Guardo por mês</span>
          <input name="por_mes" inputMode="decimal" defaultValue={brl(sonho?.guardarPorMes ?? 0)} className="b2-campo b2-num" placeholder="R$ 500" />
        </label>
      </div>
      <label className="flex min-h-[44px] items-center gap-3 rounded-xl bg-b2-sup2 px-3 py-2 text-[14px]">
        <input type="checkbox" name="mostrar_dono" defaultChecked={sonho?.mostrarDono ?? true} className="h-5 w-5 accent-[rgb(var(--b2-ouro))]" />
        <span>Deixar o dono ver (ele pode deixar um recado de apoio)</span>
      </label>
      {estado && !estado.ok && <p role="alert" className="text-[13px] text-b2-alerta-texto">{estado.erro}</p>}
      <BotaoSalvar />
      {sonho && <button type="button" className="b2-botao-2 w-full" onClick={() => setEditando(false)}>Cancelar</button>}
    </form>
  )
}
