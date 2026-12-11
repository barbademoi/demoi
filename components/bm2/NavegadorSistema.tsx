'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Icone from '@/components/bm2/Icone'

/**
 * BarberMeta 2.0 · navegador na nuvem dentro do Lançar (teste, só o admin).
 *
 * O dono entra no próprio sistema de gestão, num navegador que roda na nuvem
 * e aparece aqui "ao vivo". Na página do relatório, toca em "Ler esta página":
 * o texto da página volta como um arquivo e segue o mesmo caminho do arquivo
 * exportado. Depois disso, "Atualizar do meu sistema" abre o mesmo relatório
 * sozinho, já logado e com as datas do mês.
 */

export type LidoDoNavegador =
  | { tipo: 'arquivo'; arquivo: { nome: string; base64: string }; site: string; titulo: string }
  | { tipo: 'foto'; foto: { base64: string; tipo: 'image/png' }; site: string; titulo: string }

type Relatorio = { titulo: string; site: string; em: string | null }
type Estado = { ligado: boolean; relatorio: Relatorio | null; endereco: string; aoVivo: string | null }
type Resposta = {
  error?: string
  fechado?: boolean
  aoVivo?: string
  precisaLogin?: boolean
  ok?: boolean
  titulo?: string
  site?: string
  valores?: number
  arquivo?: { nome: string; base64: string } | null
  foto?: { base64: string; tipo: 'image/png' } | null
} & Partial<Estado>

type Acao = 'abrir' | 'ir' | 'voltar' | 'tela' | 'digitar' | 'ler' | 'atualizar' | 'fechar'

const TEXTO_OCUPADO: Record<Acao, string> = {
  abrir: 'Abrindo o navegador…',
  ir: 'Abrindo a página…',
  voltar: 'Voltando…',
  tela: 'Atualizando a tela…',
  digitar: 'Escrevendo…',
  ler: 'Lendo a página…',
  atualizar: 'Buscando o relatório do mês…',
  fechar: 'Fechando…',
}

/** Tamanho da tela do navegador na nuvem: parecido com o aparelho do dono. */
function tamanhoDaTela() {
  if (typeof window === 'undefined') return { largura: 1280, altura: 800 }
  return window.innerWidth < 640 ? { largura: 400, altura: 720 } : { largura: 1280, altura: 800 }
}

function quando(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function NavegadorSistema({
  ciclo, desligado, aoLer,
}: {
  /** Datas do mês do lançamento: o relatório guardado abre com elas. */
  ciclo: { inicioIso: string; ateIso: string }
  /** Enquanto o painel lê o resultado, os botões ficam parados. */
  desligado?: boolean
  aoLer: (lido: LidoDoNavegador) => void
}) {
  const [estado, setEstado] = useState<Estado | null>(null)
  const [aoVivo, setAoVivo] = useState<string | null>(null)
  const [tela, setTela] = useState(tamanhoDaTela)
  const [endereco, setEndereco] = useState('')
  const [barra, setBarra] = useState('')
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState<Acao | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  const [aberto, setAberto] = useState(false)
  const quadro = useRef<HTMLDivElement | null>(null)

  const pedir = useCallback(async (corpo: Record<string, unknown>): Promise<{ ok: boolean; status: number; j: Resposta }> => {
    try {
      const r = await fetch('/api/bm2/navegador', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      const j = (await r.json().catch(() => ({}))) as Resposta
      return { ok: r.ok, status: r.status, j }
    } catch {
      return { ok: false, status: 0, j: { error: 'Sem conexão. Tente de novo.' } }
    }
  }, [])

  // Na primeira vez que o dono abre esta parte: o que já está configurado.
  useEffect(() => {
    if (!aberto || estado) return
    let vivo = true
    void (async () => {
      const { ok, j } = await pedir({ acao: 'estado' })
      if (!vivo) return
      if (!ok) { setErro(j.error ?? 'Não deu para abrir agora.'); return }
      const e: Estado = { ligado: !!j.ligado, relatorio: j.relatorio ?? null, endereco: j.endereco ?? '', aoVivo: j.aoVivo ?? null }
      setEstado(e)
      setEndereco(e.endereco)
      setBarra(e.endereco)
      if (e.aoVivo) setAoVivo(e.aoVivo)
    })()
    return () => { vivo = false }
  }, [aberto, estado, pedir])

  function navegadorFechou(msg?: string) {
    setAoVivo(null)
    setAviso(null)
    setErro(msg ?? 'O navegador fechou. Abra de novo.')
  }

  function entregar(j: Resposta) {
    setAoVivo(null)
    setAviso(null)
    setEscolhendo(false)
    const site = j.site ?? ''
    const titulo = j.titulo ?? ''
    setEstado((e) => (e ? { ...e, relatorio: { titulo, site, em: new Date().toISOString() }, aoVivo: null } : e))
    if (j.arquivo) aoLer({ tipo: 'arquivo', arquivo: j.arquivo, site, titulo })
    else if (j.foto) aoLer({ tipo: 'foto', foto: j.foto, site, titulo })
    else setErro('Não achei números nesta página. Abra o relatório com o total de cada profissional e toque em "Ler esta página" de novo.')
  }

  async function agir(acao: Acao, extra: Record<string, unknown> = {}) {
    setErro(null)
    setOcupado(acao)
    const t = tamanhoDaTela()
    if (acao === 'abrir' || acao === 'atualizar') setTela(t)
    try {
      const { ok, j } = await pedir({ acao, ...(acao === 'abrir' || acao === 'atualizar' ? { largura: t.largura, altura: t.altura } : {}), ...extra })
      if (!ok) {
        if (j.fechado) navegadorFechou(j.error)
        else setErro(j.error ?? 'Não deu certo agora. Tente de novo.')
        return
      }
      if (acao === 'fechar') { setAoVivo(null); setAviso(null); return }
      if (acao === 'digitar') { setTexto(''); return }
      if (acao === 'ler' || (acao === 'atualizar' && !j.precisaLogin)) { entregar(j); return }
      if (j.aoVivo) setAoVivo(j.aoVivo)
      if (acao === 'atualizar' && j.precisaLogin) {
        setAviso('O sistema pediu para entrar de novo. Entre aqui embaixo e, quando o relatório aparecer, toque em "Ler esta página".')
      } else if (acao === 'abrir') {
        setAviso('Entre no seu sistema, abra o relatório com o total de cada profissional no mês e toque em "Ler esta página".')
      }
      if (acao === 'abrir' || acao === 'atualizar') {
        setTimeout(() => quadro.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
      }
    } finally {
      setOcupado(null)
    }
  }

  const parado = !!ocupado || !!desligado
  const relatorio = estado?.relatorio ?? null
  const mostrarFormulario = !aoVivo && (!relatorio || escolhendo)

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="flex w-full items-center gap-3 rounded-xl border border-b2-ouro/50 bg-b2-ouro/10 px-3 py-3 text-left">
        <Icone nome="link" tamanho={20} className="shrink-0 text-b2-ouro" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">Entrar no meu sistema por aqui</span>
          <span className="block text-[12px] text-b2-suave">Teste: navegador dentro do BarberMeta, para qualquer sistema</span>
        </span>
        <Icone nome="seta" tamanho={16} className="shrink-0 text-b2-suave" />
      </button>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border border-b2-ouro/50 p-3" aria-label="Navegador do sistema">
      <div className="flex items-center gap-2">
        <Icone nome="link" tamanho={18} className="shrink-0 text-b2-ouro" />
        <p className="flex-1 text-[14px] font-semibold">Navegador do sistema <span className="ml-1 rounded-full bg-b2-ouro/15 px-2 py-0.5 text-[11px] font-semibold text-b2-ouro">teste</span></p>
        {!aoVivo && (
          <button type="button" onClick={() => setAberto(false)} className="min-h-[36px] px-1 text-b2-suave" aria-label="Esconder o navegador">
            <Icone nome="fechar" tamanho={18} />
          </button>
        )}
      </div>

      {!estado && !erro && (
        <p className="flex items-center gap-2 text-[13px] text-b2-suave">
          <span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />Carregando…
        </p>
      )}

      {estado && !estado.ligado && (
        <p className="rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[13px] text-b2-alerta-texto">
          O navegador na nuvem ainda não está ligado no servidor. Falta colocar a chave da Browserbase na Vercel.
        </p>
      )}

      {estado?.ligado && relatorio && !aoVivo && !escolhendo && (
        <div className="space-y-2">
          <div className="rounded-xl bg-b2-sup2 px-3 py-2.5">
            <p className="text-[12px] text-b2-suave">Relatório guardado</p>
            <p className="truncate text-[14px] font-semibold">{relatorio.titulo || relatorio.site}</p>
            <p className="text-[12px] text-b2-suave">{relatorio.site}{relatorio.em ? ` · lido em ${quando(relatorio.em)}` : ''}</p>
          </div>
          <button type="button" className="b2-botao w-full" disabled={parado} onClick={() => agir('atualizar', ciclo)}>
            {ocupado === 'atualizar'
              ? <><span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />{TEXTO_OCUPADO.atualizar}</>
              : <><Icone nome="atualizar" tamanho={18} />Atualizar do meu sistema</>}
          </button>
          {ocupado === 'atualizar' && <p className="text-[12px] text-b2-suave">Leva uns 20 a 40 segundos: o navegador abre o relatório com as datas do mês e espera os números aparecerem.</p>}
          <button type="button" className="w-full min-h-[40px] text-[13px] font-semibold text-b2-suave underline underline-offset-2" disabled={parado} onClick={() => { setEscolhendo(true); setErro(null) }}>
            Escolher outro relatório
          </button>
        </div>
      )}

      {estado?.ligado && mostrarFormulario && (
        <form
          className="space-y-2"
          onSubmit={(e) => { e.preventDefault(); if (endereco.trim()) { setBarra(endereco.trim()); void agir('abrir', { url: endereco.trim() }) } }}
        >
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold text-b2-suave">Endereço onde você entra no seu sistema</span>
            <input
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ex.: agendas.link"
              className="b2-campo text-[15px]"
            />
          </label>
          <button type="submit" className="b2-botao w-full" disabled={parado || !endereco.trim()}>
            {ocupado === 'abrir'
              ? <><span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />{TEXTO_OCUPADO.abrir}</>
              : <><Icone nome="link" tamanho={18} />Abrir</>}
          </button>
          <p className="text-[12px] leading-snug text-b2-suave">
            Você entra com o seu login, como num navegador normal. O BarberMeta não guarda a senha: guarda só o endereço do relatório e a sessão aberta, para da próxima vez buscar sozinho.
          </p>
          {relatorio && (
            <button type="button" className="w-full min-h-[40px] text-[13px] font-semibold text-b2-suave underline underline-offset-2" onClick={() => setEscolhendo(false)}>
              Voltar para o relatório guardado
            </button>
          )}
        </form>
      )}

      {aoVivo && (
        <div ref={quadro} className="space-y-2">
          {aviso && <p className="rounded-xl bg-b2-ouro/10 px-3 py-2 text-[13px] leading-snug">{aviso}</p>}
          <form
            className="flex gap-1.5"
            onSubmit={(e) => { e.preventDefault(); if (barra.trim()) void agir('ir', { url: barra.trim() }) }}
          >
            <button type="button" className="b2-botao-2 min-h-[40px] shrink-0 px-2.5" disabled={parado} onClick={() => agir('voltar')} aria-label="Voltar uma página">
              <Icone nome="voltar" tamanho={18} />
            </button>
            <input
              value={barra}
              onChange={(e) => setBarra(e.target.value)}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Endereço"
              className="b2-campo min-w-0 flex-1 py-2 text-[14px]"
            />
            <button type="submit" className="b2-botao-2 min-h-[40px] shrink-0 px-3" disabled={parado || !barra.trim()}>Ir</button>
            <button type="button" className="b2-botao-2 min-h-[40px] shrink-0 px-2.5" disabled={parado} onClick={() => agir('tela')} aria-label="Atualizar a tela (quando o site abrir outra aba)">
              <Icone nome="atualizar" tamanho={18} />
            </button>
          </form>

          <div
            className="relative w-full overflow-hidden rounded-xl border border-b2-borda bg-black"
            style={{ aspectRatio: `${tela.largura} / ${tela.altura}`, maxHeight: '75vh' }}
          >
            <iframe
              key={aoVivo}
              src={aoVivo}
              title="Navegador do sistema, ao vivo"
              sandbox="allow-same-origin allow-scripts"
              allow="clipboard-read; clipboard-write"
              className="absolute inset-0 h-full w-full border-0"
            />
            {ocupado && ocupado !== 'digitar' && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-[13px] font-semibold text-white">
                <span className="b2-girar mr-2 inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />{TEXTO_OCUPADO[ocupado]}
              </div>
            )}
          </div>

          <form
            className="space-y-1.5"
            onSubmit={(e) => { e.preventDefault(); if (texto) void agir('digitar', { texto }) }}
          >
            <span className="block text-[12px] font-semibold text-b2-suave">Se o teclado não abrir: toque no campo lá em cima e escreva aqui</span>
            <div className="flex gap-1.5">
              <input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                aria-label="Texto para o campo selecionado"
                className="b2-campo min-w-0 flex-1 py-2 text-[14px]"
              />
              <button type="submit" className="b2-botao-2 min-h-[40px] shrink-0 px-3" disabled={parado || !texto}>Enviar</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="b2-botao-2 min-h-[36px] px-3 text-[13px]" disabled={parado} onClick={() => agir('digitar', { texto, tecla: 'Tab' })}>Próximo campo</button>
              <button type="button" className="b2-botao-2 min-h-[36px] px-3 text-[13px]" disabled={parado} onClick={() => agir('digitar', { texto, tecla: 'Enter' })}>Enter</button>
              <button type="button" className="b2-botao-2 min-h-[36px] px-3 text-[13px]" disabled={parado} onClick={() => agir('digitar', { texto: '', tecla: 'Backspace' })}>Apagar</button>
            </div>
          </form>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button type="button" className="b2-botao" disabled={parado} onClick={() => agir('ler')}>
              {ocupado === 'ler'
                ? <><span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />{TEXTO_OCUPADO.ler}</>
                : <><Icone nome="brilho" tamanho={18} />Ler esta página</>}
            </button>
            <button type="button" className="b2-botao-2 px-4" disabled={parado} onClick={() => agir('fechar')}>Fechar</button>
          </div>
          <p className="text-[12px] leading-snug text-b2-suave">O navegador fica aberto por até 10 minutos. Ao ler, ele fecha sozinho e guarda o endereço do relatório.</p>
        </div>
      )}

      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[13px] text-b2-alerta-texto">
          <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />{erro}
        </p>
      )}
    </div>
  )
}
