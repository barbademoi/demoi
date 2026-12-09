'use client'

import { useEffect, useState, useTransition } from 'react'
import Icone from '@/components/bm2/Icone'
import BotaoCopiar from '@/components/bm2/BotaoCopiar'
import { gerarLinkTv, desligarTv, mostrarValoresTv, conectarTv } from './acoes'

type Res = { ok: true; token: string | null; valores: boolean } | { error: string }

const JEITOS: { titulo: string; passos: string[] }[] = [
  {
    titulo: 'Smart TV com navegador (Samsung, LG, TCL, Philco, Google TV, Fire TV)',
    passos: [
      'Na TV, abra o navegador (Internet, Web Browser, Chrome ou Silk).',
      'Digite barbermeta.com.br/tv e confirme.',
      'Aparece um código e um QR. Aqui embaixo, toque em Conectar uma TV e digite o código. Ou aponte a câmera do celular para o QR.',
      'Pronto: a TV abre o ranking. Da próxima vez, é só abrir barbermeta.com.br/tv que ela já entra direto.',
    ],
  },
  {
    titulo: 'Chromecast ou TV com Google TV, pelo computador',
    passos: [
      'No computador, abra o link da TV no Google Chrome.',
      'Toque no botão Transmitir aqui embaixo (aparece só no Chrome do computador), ou no menu ⋮ do Chrome → Transmitir…',
      'Escolha a TV. O ranking vai para a TV e o computador pode ficar com outra tela.',
    ],
  },
  {
    titulo: 'Espelhar o celular Android',
    passos: [
      'Abra o link da TV no celular e deixe na tela.',
      'Puxe a barra de cima e toque em Transmitir tela, Smart View ou Espelhar.',
      'Escolha a TV. Funciona enquanto o celular fica com a tela ligada nessa página.',
    ],
  },
  {
    titulo: 'Espelhar o iPhone (Apple TV ou TV com AirPlay)',
    passos: [
      'Abra o link da TV no Safari e deixe na tela.',
      'Abra a Central de Controle e toque em Espelhar Tela.',
      'Escolha a TV. Funciona enquanto o iPhone fica com a tela ligada nessa página.',
    ],
  },
]

/** Mais → Modo TV: conectar uma TV por código, transmitir, link, valores em R$. */
export default function CartaoTv({ site, tokenInicial, valoresInicial, codigoInicial }: {
  site: string
  tokenInicial: string | null
  valoresInicial: boolean
  codigoInicial?: string | null
}) {
  const [token, setToken] = useState(tokenInicial)
  const [valores, setValores] = useState(valoresInicial)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [codigo, setCodigo] = useState(codigoInicial ?? '')
  const [podeTransmitir, setPodeTransmitir] = useState(false)
  const [ocupado, iniciar] = useTransition()
  const link = token ? `${site}/tv/${token}` : null

  // Botão Transmitir: só onde o navegador sabe mandar uma página para a TV
  // (Chrome do computador com Chromecast/Google TV na mesma rede).
  useEffect(() => {
    const android = /Android/i.test(navigator.userAgent)
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    setPodeTransmitir(typeof window !== 'undefined' && 'PresentationRequest' in window && !android && !ios)
  }, [])

  function rodar(f: () => Promise<Res>, depois?: string) {
    setErro(null)
    setAviso(null)
    iniciar(async () => {
      const r = await f()
      if ('error' in r) { setErro(r.error); return }
      setToken(r.token)
      setValores(r.valores)
      if (depois) setAviso(depois)
    })
  }

  async function transmitir() {
    if (!link) return
    setErro(null)
    try {
      const P = (window as unknown as { PresentationRequest: new (urls: string[]) => { start: () => Promise<unknown> } }).PresentationRequest
      await new P([link]).start()
      setAviso('Transmitindo. Pode fechar esta aba quando a TV mostrar o ranking.')
    } catch (e) {
      const nome = (e as { name?: string })?.name
      if (nome === 'NotAllowedError' || nome === 'AbortError') return
      setErro('Nenhuma TV encontrada. O Chromecast ou a TV precisa estar na mesma rede Wi-Fi do computador.')
    }
  }

  return (
    <section id="tv" className="b2-cartao scroll-mt-4 p-4" aria-labelledby="t-tv">
      <div className="mb-1 flex items-center gap-2">
        <Icone nome="tv" tamanho={20} className="text-b2-ouro-texto" />
        <h2 id="t-tv" className="font-semibold">Modo TV</h2>
      </div>
      <p className="mb-3 text-[13px] leading-snug text-b2-suave">
        O ranking e a meta da casa numa TV da barbearia. Atualiza sozinho a cada minuto e comemora quando alguém sobe de faixa.
      </p>

      {/* Conectar por código: o jeito mais fácil */}
      <form
        className="mb-3 rounded-xl bg-b2-sup2 p-3"
        onSubmit={(e) => { e.preventDefault(); rodar(() => conectarTv(codigo), 'TV conectada! Em alguns segundos ela abre o ranking.') }}
      >
        <label htmlFor="codigo-tv" className="mb-1 block text-[14px] font-semibold">Conectar uma TV</label>
        <p className="mb-2 text-[12px] leading-snug text-b2-suave">Na TV, abra <b className="text-b2-texto">barbermeta.com.br/tv</b> e digite aqui o código que aparecer.</p>
        <div className="flex gap-2">
          <input
            id="codigo-tv"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 7))}
            placeholder="ABC 123"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            className="b2-campo b2-num min-w-0 flex-1 text-center text-[20px] font-bold tracking-[0.2em]"
          />
          <button type="submit" className="b2-botao shrink-0" disabled={ocupado || codigo.replace(/\s/g, '').length !== 6}>
            {ocupado ? 'Conectando…' : 'Conectar'}
          </button>
        </div>
      </form>

      {link ? (
        <div className="space-y-3">
          <p className="break-all rounded-xl bg-b2-sup2 px-3 py-2.5 text-[13px]">{link}</p>
          <div className="grid grid-cols-2 gap-2">
            <BotaoCopiar texto={link} rotulo="Copiar link" />
            <a href={link} target="_blank" rel="noreferrer" className="b2-botao-2"><Icone nome="tv" tamanho={18} />Abrir</a>
          </div>
          {podeTransmitir && (
            <button type="button" className="b2-botao-2 w-full" onClick={() => void transmitir()}>
              <Icone nome="tv" tamanho={18} />Transmitir para a TV (Chromecast)
            </button>
          )}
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
              onClick={() => { if (confirm('Trocar o link? A TV que está ligada para de mostrar o ranking e precisa ser conectada de novo.')) rodar(gerarLinkTv) }}>
              Trocar o link
            </button>
            <button type="button" className="text-[13px] text-b2-suave underline underline-offset-2" disabled={ocupado}
              onClick={() => { if (confirm('Desligar o Modo TV? A TV para de mostrar o ranking.')) rodar(desligarTv) }}>
              Desligar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="b2-botao-2 w-full" disabled={ocupado} onClick={() => rodar(gerarLinkTv)}>
          <Icone nome="tv" tamanho={18} />{ocupado ? 'Criando…' : 'Ou crie só o link da TV'}
        </button>
      )}

      {aviso && <p role="status" className="mt-2 text-[13px] text-b2-bom-texto">{aviso}</p>}
      {erro && <p role="alert" className="mt-2 text-[13px] text-b2-alerta-texto">{erro}</p>}

      <details className="mt-3 rounded-xl bg-b2-sup2">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold">
          <Icone nome="olho" tamanho={18} className="text-b2-ouro-texto" />
          <span className="flex-1">Como colocar na TV</span>
          <Icone nome="seta" tamanho={16} className="rotate-90 text-b2-fraco" />
        </summary>
        <div className="space-y-4 px-3 pb-3">
          {JEITOS.map((j) => (
            <div key={j.titulo}>
              <p className="mb-1 text-[13px] font-semibold">{j.titulo}</p>
              <ol className="list-decimal space-y-1 pl-5 text-[13px] leading-snug text-b2-suave">
                {j.passos.map((p) => <li key={p}>{p}</li>)}
              </ol>
            </div>
          ))}
          <p className="text-[12px] leading-snug text-b2-fraco">
            Dica: deixe a TV no modo que não desliga sozinha (desligue o &quot;modo economia&quot; ou o &quot;desligamento automático&quot; nas configurações da TV).
          </p>
        </div>
      </details>
    </section>
  )
}
