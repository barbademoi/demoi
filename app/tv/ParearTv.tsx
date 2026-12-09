'use client'

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { codigoEmBlocosCliente, CHAVE_TOKEN_TV } from '@/lib/bm2/tvCliente'

type Estado =
  | { fase: 'carregando' }
  | { fase: 'codigo'; codigo: string; chave: string; qr: string | null; vence: number }
  | { fase: 'conectado' }
  | { fase: 'erro'; texto: string }

const INTERVALO_MS = 3000

export default function ParearTv({ novo }: { novo: boolean }) {
  const router = useRouter()
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' })
  const [restante, setRestante] = useState<number | null>(null)
  const atual = useRef(estado)
  atual.current = estado

  const pedirCodigo = useCallback(async () => {
    try {
      const r = await fetch('/api/tv/codigo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'criar' }) })
      const j = await r.json()
      if (!r.ok || !j.codigo) { setEstado({ fase: 'erro', texto: j.error ?? 'Não deu para criar o código.' }); return }
      setEstado({ fase: 'codigo', codigo: j.codigo, chave: j.chave, qr: j.qr ?? null, vence: Date.now() + Number(j.validadeMs || 600000) })
    } catch {
      setEstado({ fase: 'erro', texto: 'Sem internet na TV agora.' })
    }
  }, [])

  // TV que já foi conectada antes abre direto (a não ser em /tv?novo=1).
  useEffect(() => {
    if (!novo) {
      try {
        const salvo = localStorage.getItem(CHAVE_TOKEN_TV)
        if (salvo) { router.replace(`/tv/${salvo}`); return }
      } catch { /* navegador sem armazenamento: segue com código */ }
    } else {
      try { localStorage.removeItem(CHAVE_TOKEN_TV) } catch { /* segue */ }
    }
    void pedirCodigo()
  }, [novo, pedirCodigo, router])

  // Pergunta de 3 em 3 segundos se o celular já conectou.
  useEffect(() => {
    const t = setInterval(async () => {
      const e = atual.current
      if (e.fase !== 'codigo') return
      setRestante(Math.max(0, Math.round((e.vence - Date.now()) / 1000)))
      if (Date.now() > e.vence) { void pedirCodigo(); return }
      try {
        const r = await fetch('/api/tv/codigo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: 'ver', codigo: e.codigo, chave: e.chave }) })
        const j = await r.json()
        if (j.estado === 'conectado' && j.token) {
          try { localStorage.setItem(CHAVE_TOKEN_TV, j.token) } catch { /* segue */ }
          setEstado({ fase: 'conectado' })
          router.replace(`/tv/${j.token}`)
        } else if (j.estado === 'expirado') {
          void pedirCodigo()
        }
      } catch { /* oscilação de rede: tenta de novo no próximo ciclo */ }
    }, INTERVALO_MS)
    return () => clearInterval(t)
  }, [pedirCodigo, router])

  const minutos = restante != null ? Math.ceil(restante / 60) : null

  return (
    <main className="grid min-h-dvh place-items-center p-[4vh_4vw]" style={{ fontSize: 'clamp(15px, 1.8vh, 30px)' }}>
      <div className="grid w-full max-w-[1500px] items-center gap-[5vw] md:grid-cols-[1.1fr_1fr]">
        <div>
          <div className="mb-[4vh] flex items-center gap-[1vw]">
            <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="" className="h-[6vh] w-[6vh]" />
            <p className="b2-titulo font-bold" style={{ fontSize: '3.4vh' }}>BarberMeta · Modo TV</p>
          </div>
          <h1 className="b2-titulo mb-[3vh] font-bold leading-tight" style={{ fontSize: '5.4vh' }}>Conecte esta TV ao ranking da sua barbearia</h1>
          <ol className="space-y-[2.2vh]" style={{ fontSize: '2.6vh' }}>
            <Passo n={1}>No celular, abra o <b>BarberMeta 2.0</b>.</Passo>
            <Passo n={2}>Toque em <b>Mais</b> → <b>Modo TV</b> → <b>Conectar uma TV</b>.</Passo>
            <Passo n={3}>Digite o código ao lado. Ou aponte a câmera do celular para o QR.</Passo>
          </ol>
          <p className="mt-[4vh] text-b2-suave" style={{ fontSize: '2vh' }}>
            Depois de conectada, esta TV abre o ranking direto quando você voltar a este endereço.
          </p>
        </div>

        <div className="b2-cartao b2-brilho flex flex-col items-center gap-[3vh] p-[5vh_3vw] text-center">
          {estado.fase === 'carregando' && <p className="text-b2-suave" style={{ fontSize: '3vh' }}>Gerando o código…</p>}
          {estado.fase === 'conectado' && <p className="b2-titulo font-bold text-b2-bom-texto" style={{ fontSize: '4vh' }}>Conectada! Abrindo o ranking…</p>}
          {estado.fase === 'erro' && (
            <>
              <p style={{ fontSize: '3vh' }}>{estado.texto}</p>
              <button type="button" className="b2-botao" onClick={() => void pedirCodigo()}>Tentar de novo</button>
            </>
          )}
          {estado.fase === 'codigo' && (
            <>
              <p className="font-semibold text-b2-suave" style={{ fontSize: '2.4vh' }}>Código da TV</p>
              <p className="b2-num font-bold tracking-[0.12em] text-b2-ouro-texto" style={{ fontSize: '11vh', lineHeight: 1 }} aria-live="polite">
                {codigoEmBlocosCliente(estado.codigo)}
              </p>
              {estado.qr && (
                <div className="rounded-2xl bg-white p-[1.2vh]">
                  <img src={estado.qr} alt="QR para conectar pelo celular" className="h-[24vh] w-[24vh]" />
                </div>
              )}
              <p className="text-b2-fraco" style={{ fontSize: '1.9vh' }}>
                Esperando o celular{minutos != null ? ` · o código troca em ${minutos} min` : ''}
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  )
}

function Passo({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-[1.2vw]">
      <span className="b2-num grid h-[5vh] w-[5vh] shrink-0 place-items-center rounded-full bg-b2-ouro/15 font-bold text-b2-ouro-texto">{n}</span>
      <span className="pt-[0.6vh]">{children}</span>
    </li>
  )
}
