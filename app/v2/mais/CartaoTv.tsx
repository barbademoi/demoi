'use client'

import { useState, useTransition } from 'react'
import Icone from '@/components/bm2/Icone'
import BotaoCopiar from '@/components/bm2/BotaoCopiar'
import { gerarLinkTv, desligarTv, mostrarValoresTv } from './acoes'

/** Mais → Modo TV: cria o link, liga/desliga os valores em R$ e troca o link. */
export default function CartaoTv({ site, tokenInicial, valoresInicial }: { site: string; tokenInicial: string | null; valoresInicial: boolean }) {
  const [token, setToken] = useState(tokenInicial)
  const [valores, setValores] = useState(valoresInicial)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, iniciar] = useTransition()
  const link = token ? `${site}/tv/${token}` : null

  function rodar(f: () => Promise<{ ok: true; token: string | null; valores: boolean } | { error: string }>) {
    setErro(null)
    iniciar(async () => {
      const r = await f()
      if ('error' in r) { setErro(r.error); return }
      setToken(r.token)
      setValores(r.valores)
    })
  }

  return (
    <section className="b2-cartao p-4" aria-labelledby="t-tv">
      <div className="mb-1 flex items-center gap-2">
        <Icone nome="tv" tamanho={20} className="text-b2-ouro-texto" />
        <h2 id="t-tv" className="font-semibold">Modo TV</h2>
      </div>
      <p className="mb-3 text-[13px] leading-snug text-b2-suave">
        O ranking e a meta da casa numa TV da barbearia. Abra o link no navegador da TV (ou espelhe o celular). Atualiza sozinho a cada minuto e comemora quando alguém sobe de faixa.
      </p>

      {link ? (
        <div className="space-y-3">
          <p className="break-all rounded-xl bg-b2-sup2 px-3 py-2.5 text-[13px]">{link}</p>
          <div className="grid grid-cols-2 gap-2">
            <BotaoCopiar texto={link} rotulo="Copiar link" />
            <a href={link} target="_blank" rel="noreferrer" className="b2-botao-2"><Icone nome="tv" tamanho={18} />Abrir</a>
          </div>
          <label className="flex min-h-[48px] items-center gap-3 rounded-xl bg-b2-sup2 px-3 py-2">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--b2-ouro))]" checked={valores} disabled={ocupado}
              onChange={(e) => rodar(() => mostrarValoresTv(e.target.checked))} />
            <span className="flex-1 text-[14px]">
              Mostrar valores em R$
              <span className="block text-[12px] text-b2-suave">Desligado, a TV mostra só % e faixa. Os clientes também veem a tela.</span>
            </span>
          </label>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <button type="button" className="text-[13px] font-semibold text-b2-ouro-texto" disabled={ocupado}
              onClick={() => { if (confirm('Trocar o link? O link atual para de funcionar.')) rodar(gerarLinkTv) }}>
              Trocar o link
            </button>
            <button type="button" className="text-[13px] text-b2-suave underline underline-offset-2" disabled={ocupado}
              onClick={() => { if (confirm('Desligar o Modo TV? O link para de funcionar.')) rodar(desligarTv) }}>
              Desligar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="b2-botao w-full" disabled={ocupado} onClick={() => rodar(gerarLinkTv)}>
          <Icone nome="tv" tamanho={18} />{ocupado ? 'Criando…' : 'Criar link da TV'}
        </button>
      )}
      {erro && <p role="alert" className="mt-2 text-[13px] text-b2-alerta-texto">{erro}</p>}
    </section>
  )
}
