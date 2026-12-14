'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { PlanoTela } from '@/lib/tarefix/planoVendasRegras'
import { NOME_TURBO } from '@/lib/bm2/nomesApps'
import { PlanoVendas } from '@/app/tarefix/c/[token]/PlanoVendas'
import AtivarAvisos from '@/components/bm2/AtivarAvisos'
import { desfazerB2, pontoB2, venderB2, venderDiaB2 } from './acoes'

type Resposta = { ok: boolean; erro?: string; plano?: PlanoTela | null }

export default function VendasB2({ codigo, plano: inicial }: { codigo: string; plano: PlanoTela }) {
  const [plano, setPlano] = useState<PlanoTela>(inicial)
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  async function rodar(p: Promise<Resposta>, id: string): Promise<boolean> {
    setErro(null)
    setOcupada(id)
    try {
      const r = await p
      if (r.plano) setPlano(r.plano)
      if (!r.ok) setErro(r.erro ?? 'Algo deu errado.')
      return r.ok
    } catch {
      setErro(id.startsWith('pv-') ? 'A venda NÃO foi registrada: sem conexão. Confira a internet e toque de novo.' : 'Sem conexão. Confira a internet e tente de novo.')
      return false
    } finally {
      setOcupada(null)
    }
  }

  return (
    <main className="pb-10">
      <header className="px-4 pb-2 pt-[max(20px,env(safe-area-inset-top))]">
        <h1 className="b2-titulo text-[24px] font-bold leading-tight">{NOME_TURBO}</h1>
        <p className="mt-1 text-[14px] text-b2-suave">Vendeu? Toque na hora. Vira ponto na campanha e o dono fica sabendo. Não precisa lançar à noite.</p>
      </header>

      {erro && (
        <div role="alert" className="mx-4 mb-3 flex items-start justify-between gap-3 rounded-2xl bg-b2-alerta px-4 py-3 text-[14px] font-semibold text-white">
          <span>{erro}</span>
          <button type="button" onClick={() => setErro(null)} className="shrink-0 rounded-xl bg-white/20 px-3 py-1 text-[13px] font-bold">OK</button>
        </div>
      )}

      <div className="tf-v2">
        <PlanoVendas
          plano={plano}
          ocupada={ocupada}
          aoVender={(id, assinante) => rodar(venderB2(codigo, id, assinante), `pv-${id}`)}
          aoDesfazer={(id) => void rodar(desfazerB2(codigo, id), `pv-${id}`)}
          aoVenderDia={(id, assinante, data) => rodar(venderDiaB2(codigo, id, data, assinante), `pv-${id}`)}
          aoPonto={(id, delta) => rodar(pontoB2(codigo, id, delta), `pt-${id}`)}
        />
      </div>

      <div className="mt-2 px-4">
        <AtivarAvisos
          alvo="barbeiro"
          codigo={codigo}
          itens={['Na hora de cada venda: quanto você ganhou.', 'Quando o relatório do sistema confere as suas vendas.', 'Quando você bate o bônus de assinaturas.']}
        />
        <p className="mt-4 text-center text-[13px] text-b2-suave">
          Esqueceu de marcar um dia mais antigo?{' '}
          <Link href={`/b2/${encodeURIComponent(codigo)}/lancar`} className="underline underline-offset-4">Lançar pontos de outro dia</Link>
        </p>
      </div>
    </main>
  )
}
