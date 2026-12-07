'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CANAIS_LINK, DESTINOS, linkCurto, slugCodigo, type Link } from '@/lib/centralVendas/links'
import { criarLinkAcao, editarLinkAcao } from './acoes'

type Tipo = 'atalho' | 'hotmart' | 'outro'

function tipoDoDestino(destino: string): Tipo {
  if (!destino || DESTINOS.some((d) => d.destino === destino)) return 'atalho'
  return /hotmart\.com/i.test(destino) ? 'hotmart' : 'outro'
}

export function BotaoCopiar({ texto, rotulo = 'Copiar', className = '' }: { texto: string; rotulo?: string; className?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        const feito = () => { setOk(true); setTimeout(() => setOk(false), 1600) }
        if (navigator.clipboard) navigator.clipboard.writeText(texto).then(feito).catch(() => prompt('Copie:', texto))
        else prompt('Copie:', texto)
      }}
      className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${ok ? 'border-fire-marca/60 bg-fire-marca/15 text-fire-texto' : 'border-fire-borda text-fire-suave hover:border-fire-marca/50 hover:text-fire-texto'} ${className}`}
    >
      {ok ? 'Copiado ✓' : rotulo}
    </button>
  )
}

/** O formulário do link (criar ou editar), num painel que sobe no celular e fica no meio no computador. */
export function FormLink({ link, inicial, onFechar }: { link?: Link; inicial?: { nome: string; destino: string }; onFechar: () => void }) {
  const editando = !!link
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [criado, setCriado] = useState<string | null>(null)
  // "Rastrear" numa página de venda já chega com o nome e o destino
  const base = link ?? (inicial ? { nome: inicial.nome, destino: inicial.destino } : null)
  const [nome, setNome] = useState(base?.nome ?? '')
  const [codigo, setCodigo] = useState(link?.codigo ?? '')
  const [codigoMexido, setCodigoMexido] = useState(false)
  const [tipo, setTipo] = useState<Tipo>(tipoDoDestino(base?.destino ?? ''))
  const [atalho, setAtalho] = useState(base && tipoDoDestino(base.destino) === 'atalho' ? base.destino : DESTINOS[0].destino)
  const [endereco, setEndereco] = useState(base && tipoDoDestino(base.destino) !== 'atalho' ? base.destino : '')
  const [canal, setCanal] = useState(link?.canal ?? '')
  const router = useRouter()

  const codigoFinal = editando ? link.codigo : codigoMexido ? slugCodigo(codigo) : slugCodigo(nome)

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    const destino = tipo === 'atalho' ? atalho : endereco.trim()
    iniciar(async () => {
      const r = editando
        ? await editarLinkAcao(link.id, { nome, destino, canal })
        : await criarLinkAcao({ nome, codigo: codigoFinal, destino, canal })
      if (!r.ok) setErro(r.erro)
      else {
        router.refresh()
        if (editando) onFechar()
        else setCriado(r.codigo ?? codigoFinal)
      }
    })
  }

  const aba = (t: Tipo, rotulo: string) => (
    <button
      type="button"
      onClick={() => setTipo(t)}
      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${tipo === t ? 'border-fire-marca/60 bg-fire-marca/15 text-fire-texto' : 'border-fire-borda text-fire-suave hover:text-fire-texto'}`}
    >
      {rotulo}
    </button>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={() => !pendente && onFechar()}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-fire-borda bg-fire-painel p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-fire-texto">{criado ? 'Link pronto' : editando ? 'Editar link' : 'Novo link'}</h2>
            {!criado && !editando && <p className="mt-1 text-xs text-fire-suave">Um endereço curto para a bio, os stories, o grupo ou o anúncio. Cada clique conta, e a venda que vier dele aparece aqui.</p>}
          </div>
          <button type="button" onClick={onFechar} className="text-sm text-fire-suave hover:text-fire-texto" aria-label="Fechar">✕</button>
        </div>

        {criado ? (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-fire-marca/40 bg-fire-marca/[0.08] p-4">
              <span className="min-w-0 break-all font-mono text-sm font-semibold text-fire-texto">{linkCurto(criado)}</span>
              <BotaoCopiar texto={linkCurto(criado, true)} />
            </div>
            <p className="text-xs leading-relaxed text-fire-suave">
              Use esse endereço onde for postar. Quem clicar e comprar no checkout em até 30 dias fica marcado com esse link. Na Hotmart, a venda volta com o código pelo webhook.
            </p>
            <button type="button" className="w-full rounded-xl border border-fire-borda px-3 py-2 text-sm font-semibold text-fire-texto hover:border-fire-marca/50" onClick={onFechar}>
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={enviar} className="mt-4 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-fire-suave">Nome (só você vê)</span>
              <input value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus maxLength={80} className="input mt-1 w-full" placeholder="Ex.: Bio do Instagram" />
            </label>

            {editando ? (
              <p className="rounded-xl border border-fire-borda bg-fire-fundo px-3 py-2.5 text-xs text-fire-suave">
                Endereço: <span className="font-mono font-semibold text-fire-texto">{linkCurto(link.codigo)}</span> · o código não muda (ele já pode estar postado).
              </p>
            ) : (
              <label className="block">
                <span className="text-xs font-semibold text-fire-suave">Código do endereço</span>
                <div className="mt-1 flex items-center overflow-hidden rounded-xl border border-fire-borda bg-fire-fundo focus-within:border-fire-marca">
                  <span className="shrink-0 pl-3 font-mono text-xs text-fire-suave">/l/</span>
                  <input
                    value={codigoMexido ? codigo : slugCodigo(nome)}
                    onChange={(e) => { setCodigoMexido(true); setCodigo(e.target.value) }}
                    maxLength={40}
                    className="min-w-0 flex-1 bg-transparent px-1.5 py-2.5 font-mono text-sm text-fire-texto outline-none placeholder:text-fire-suave/60"
                    placeholder="bio-instagram"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </div>
                <span className="mt-1 block text-[11px] text-fire-suave">
                  Fica <span className="font-mono text-fire-texto">{linkCurto(codigoFinal || 'codigo')}</span>. Letras, números e traço.
                </span>
              </label>
            )}

            <fieldset>
              <legend className="text-xs font-semibold text-fire-suave">Leva para</legend>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {aba('atalho', 'Página do site')}
                {aba('hotmart', 'Hotmart')}
                {aba('outro', 'Outro endereço')}
              </div>
              {tipo === 'atalho' ? (
                <select value={atalho} onChange={(e) => setAtalho(e.target.value)} className="input mt-2 w-full">
                  {DESTINOS.map((d) => <option key={d.destino} value={d.destino}>{d.rotulo} ({d.destino})</option>)}
                </select>
              ) : (
                <>
                  <input
                    value={endereco}
                    onChange={(e) => setEndereco(e.target.value)}
                    required
                    inputMode="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="input mt-2 w-full"
                    placeholder={tipo === 'hotmart' ? 'https://pay.hotmart.com/...' : 'https://... ou /pagina'}
                  />
                  {tipo === 'hotmart' && <span className="mt-1 block text-[11px] text-fire-suave">O link da página de pagamento. O código vai junto (src) para a venda voltar marcada.</span>}
                </>
              )}
            </fieldset>

            <fieldset>
              <legend className="text-xs font-semibold text-fire-suave">Onde vai ser postado (opcional)</legend>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CANAIS_LINK.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCanal(canal === c ? '' : c)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${canal === c ? 'border-fire-marca/60 bg-fire-marca/15 text-fire-texto' : 'border-fire-borda text-fire-suave hover:text-fire-texto'}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </fieldset>

            {erro && <p className="rounded-lg border border-fire-vermelho/30 bg-fire-vermelho/[0.08] px-3 py-2 text-sm text-red-200">{erro}</p>}
            <button type="submit" disabled={pendente} className="btn-primary w-full text-sm disabled:opacity-60">
              {pendente ? 'Salvando…' : editando ? 'Salvar' : 'Criar link'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export function NovoLink({ rotulo = '+ Novo link' }: { rotulo?: string }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="btn-primary !px-4 !py-2 text-sm">{rotulo}</button>
      {aberto && <FormLink onFechar={() => setAberto(false)} />}
    </>
  )
}
