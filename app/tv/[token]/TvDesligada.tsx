'use client'

/* eslint-disable @next/next/no-img-element */
import { useEffect } from 'react'
import { CHAVE_TOKEN_TV } from '@/lib/bm2/tvCliente'

/** O link desta TV foi trocado ou o Modo TV foi desligado. */
export default function TvDesligada() {
  useEffect(() => {
    try { localStorage.removeItem(CHAVE_TOKEN_TV) } catch { /* segue */ }
  }, [])
  return (
    <main className="grid min-h-dvh place-items-center p-[5vh_5vw] text-center" style={{ fontSize: 'clamp(15px, 2vh, 30px)' }}>
      <div className="max-w-[900px]">
        <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="" className="mx-auto mb-[3vh] h-[9vh] w-[9vh]" />
        <h1 className="b2-titulo mb-[2vh] font-bold" style={{ fontSize: '5vh' }}>Este link da TV não vale mais</h1>
        <p className="mb-[4vh] text-b2-suave" style={{ fontSize: '2.6vh' }}>
          O dono trocou o link ou desligou o Modo TV. Para conectar de novo, toque abaixo e digite o código no celular.
        </p>
        <a href="/tv?novo=1" className="b2-botao inline-flex" style={{ fontSize: '2.4vh' }}>Conectar esta TV de novo</a>
      </div>
    </main>
  )
}
