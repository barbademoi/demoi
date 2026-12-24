'use client'

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from 'react'
import { reais } from '@/lib/bm2/formato'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import type { LeituraLancamento } from '@/lib/bm2/ia'
import { juntarPartes, type DiarioBarbeiro, type ParteLida } from '@/lib/bm2/arquivoPartes'
import NavegadorSistema, { type LidoDoNavegador } from '@/components/bm2/NavegadorSistema'
import { NOME_TURBO } from '@/lib/bm2/nomesApps'
import type { ResumoExtras } from '@/lib/bm2/turboServidor'
import type { ForaDoQuadro } from '@/lib/bm2/turbo'

export type ComoSomar = 'dia' | 'mes'

interface PessoaPainel {
  id: string
  nome: string
  foto: string | null
  /** O que está no campo agora (antes de aplicar). */
  atual: { fat: number; com: number; atend: number }
}

const CHAVE_COMO = 'bm2-ia-como'

// ── Reconhecimento de voz do navegador (Chrome/Android e Safari/iOS) ──
interface ResultadoVoz { isFinal: boolean; 0: { transcript: string } }
interface EventoVoz { resultIndex: number; results: ArrayLike<ResultadoVoz> }
interface Reconhecedor {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: EventoVoz) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type ConstrutorVoz = new () => Reconhecedor

function construtorDeVoz(): ConstrutorVoz | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: ConstrutorVoz; webkitSpeechRecognition?: ConstrutorVoz }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** Reduz a foto no próprio aparelho: lado maior até 1600 px, JPEG. */
async function reduzirFoto(arquivo: File): Promise<{ base64: string; tipo: 'image/jpeg' }> {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => falha(new Error('foto'))
      i.src = url
    })
    const max = 1600
    const escala = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * escala))
    const h = Math.max(1, Math.round(img.naturalHeight * escala))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(img, 0, 0, w, h)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    return { base64: dataUrl.split(',')[1] ?? '', tipo: 'image/jpeg' }
  } finally {
    URL.revokeObjectURL(url)
  }
}

const SISTEMAS = ['Agenda Serviço', 'AppBarber', 'Cash Barber', 'Outro'] as const

/** O servidor aceita até ~3,2 MB (o pedido vai até 4,5 MB em base64). */
const MAX_ARQUIVO = 3_200_000
/** Partes lidas ao mesmo tempo (o resto espera na fila). */
const PARTES_JUNTAS = 3

interface ArquivoLongo {
  cabecalho: string
  partes: { texto: string; contexto: string }[]
  /** Quadro de resumo do começo do PDF (entra na soma junto com as partes). */
  resumo?: ParteLida | null
  paginas: number | null
  linhas: number
}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const NUM = new Intl.NumberFormat('pt-BR')
const ACEITA_ARQUIVO = '.xlsx,.xls,.csv,.txt,.pdf,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel'

const DICA_SISTEMA: Record<(typeof SISTEMAS)[number], string> = {
  'Agenda Serviço': 'No Agenda Serviço: Relatórios → Comissões (ou Faturamento por profissional), do dia 1 até hoje. Print da lista com o nome e o total de cada um.',
  AppBarber: 'No AppBarber: Relatórios → Profissionais, período do mês. Print da lista com o total de cada profissional.',
  'Cash Barber': 'No Cash Barber: Relatórios → Comissões, período do mês. Print da lista com o total de cada barbeiro.',
  Outro: 'Abra o relatório por profissional do mês e tire o print da lista com o nome e o total de cada um.',
}

export default function PainelIa({
  modo, pessoas, exibeFat, exibeCom, base, ciclo, lancouHojeTexto, aoAplicar, navegador,
}: {
  modo: 'falar' | 'foto'
  pessoas: PessoaPainel[]
  exibeFat: boolean
  exibeCom: boolean
  base: 'faturamento' | 'comissao'
  /** Mês do lançamento (para as datas do arquivo) e hoje. */
  ciclo: { inicioIso: string; fimIso: string; anoRef: number; hojeIso: string }
  /** "hoje às 14:32" quando já houve lançamento hoje (para avisar no modo "do dia"). */
  lancouHojeTexto: string | null
  /** `diario`: acumulado por dia que veio do arquivo longo (curva do mês). */
  aoAplicar: (leitura: LeituraLancamento, como: ComoSomar, diario?: DiarioBarbeiro[]) => void
  /** Navegador na nuvem (teste): só aparece para o admin. */
  navegador?: boolean
}) {
  const [como, setComo] = useState<ComoSomar>('dia')
  const [texto, setTexto] = useState('')
  const [ouvindo, setOuvindo] = useState(false)
  const [temVoz, setTemVoz] = useState(false)
  const [foto, setFoto] = useState<{ base64: string; tipo: 'image/jpeg' | 'image/png'; preview: string } | null>(null)
  const [arquivo, setArquivo] = useState<{ nome: string; base64: string; tamanho: number } | null>(null)
  const [sistema, setSistema] = useState<(typeof SISTEMAS)[number]>('Agenda Serviço')
  const [lendo, setLendo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [leitura, setLeitura] = useState<LeituraLancamento | null>(null)
  /** Relatório longo: partes lidas (a soma é refeita ao trocar "somar produtos"). */
  const [partesLidas, setPartesLidas] = useState<{ partes: ParteLida[]; falhas: number; total: number; paginas: number | null } | null>(null)
  const [progresso, setProgresso] = useState<{ feitas: number; total: number } | null>(null)
  const [somarProdutos, setSomarProdutos] = useState(true)
  /** Turbo de Vendas: extras do relatório que entram nas vendas e nos pontos ao salvar. */
  const [vendasTurbo, setVendasTurbo] = useState<ResumoExtras | null>(null)
  // Barbeiros cuja leitura não bateu com o quadro de resumo do relatório (trava).
  const [trava, setTrava] = useState<ForaDoQuadro[]>([])
  const reconhecedor = useRef<Reconhecedor | null>(null)
  const finalRef = useRef('')

  useEffect(() => {
    setTemVoz(!!construtorDeVoz())
    try {
      const salvo = window.localStorage.getItem(CHAVE_COMO)
      if (salvo === 'dia' || salvo === 'mes') setComo(salvo)
    } catch { /* sem storage: fica o padrão */ }
    return () => reconhecedor.current?.stop()
  }, [])

  // Trocar de modo começa do zero. Print de relatório costuma ser o total do
  // mês; no "Falar" volta a escolha salva do dono.
  useEffect(() => {
    setLeitura(null)
    setPartesLidas(null)
    setErro(null)
    if (modo === 'foto') {
      setComo('mes')
    } else {
      try {
        const salvo = window.localStorage.getItem(CHAVE_COMO)
        if (salvo === 'dia' || salvo === 'mes') setComo(salvo)
      } catch { /* sem storage: fica como está */ }
    }
  }, [modo])

  function escolherComo(c: ComoSomar) {
    setComo(c)
    try { window.localStorage.setItem(CHAVE_COMO, c) } catch { /* ok */ }
  }

  function alternarMicrofone() {
    setErro(null)
    if (ouvindo) {
      reconhecedor.current?.stop()
      return
    }
    const C = construtorDeVoz()
    if (!C) return
    const r = new C()
    r.lang = 'pt-BR'
    r.continuous = true
    r.interimResults = true
    finalRef.current = texto ? `${texto.trim()} ` : ''
    r.onresult = (e) => {
      let parcial = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) finalRef.current += `${res[0].transcript} `
        else parcial += res[0].transcript
      }
      setTexto(`${finalRef.current}${parcial}`.replace(/\s+/g, ' ').trimStart())
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setErro('O navegador não deixou usar o microfone. Libere nas configurações ou use o microfone do teclado.')
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
        setErro('O microfone parou. Toque de novo para continuar.')
      }
    }
    r.onend = () => setOuvindo(false)
    reconhecedor.current = r
    try {
      r.start()
      setOuvindo(true)
    } catch {
      setErro('Não deu para abrir o microfone agora.')
    }
  }

  async function escolherFoto(arquivo: File | undefined) {
    setErro(null)
    setLeitura(null)
    setPartesLidas(null)
    if (!arquivo) return
    try {
      const f = await reduzirFoto(arquivo)
      setFoto({ ...f, preview: `data:image/jpeg;base64,${f.base64}` })
      setArquivo(null)
    } catch {
      setErro('Não deu para abrir esta imagem. Tente outra.')
    }
  }

  /** Arquivo exportado do sistema (Excel, CSV ou PDF): vai como está; o servidor abre. */
  async function escolherArquivo(f: File | undefined) {
    setErro(null)
    setLeitura(null)
    setPartesLidas(null)
    if (!f) return
    if (f.size > MAX_ARQUIVO) {
      setErro('O arquivo passa de 3 MB. Exporte em Excel ou CSV (fica bem menor), ou um período menor.')
      return
    }
    try {
      const base64 = await new Promise<string>((ok, falha) => {
        const r = new FileReader()
        r.onload = () => ok(String(r.result ?? '').replace(/^data:[^,]*,/, ''))
        r.onerror = () => falha(new Error('arquivo'))
        r.readAsDataURL(f)
      })
      setArquivo({ nome: f.name, base64, tamanho: f.size })
      setFoto(null)
    } catch {
      setErro('Não deu para abrir este arquivo. Tente de novo.')
    }
  }

  /**
   * Relatório longo: manda as partes (poucas de cada vez), tenta de novo a que
   * falhar e guarda o que voltou. A soma é feita aqui, por juntarPartes.
   */
  async function lerPartes(longo: ArquivoLongo) {
    const total = longo.partes.length
    const resultados: (ParteLida | null)[] = new Array(total).fill(null)
    let proxima = 0
    let feitas = 0
    let parar: string | null = null
    setProgresso({ feitas: 0, total })

    const trabalhar = async () => {
      while (proxima < total && !parar) {
        const i = proxima++
        for (let tentativa = 0; tentativa < 3 && !parar; tentativa++) {
          try {
            const r = await fetch('/api/bm2/ler-parte', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                texto: longo.partes[i].texto,
                contexto: longo.partes[i].contexto,
                cabecalho: longo.cabecalho,
                sistema,
                indice: i + 1,
                total,
              }),
            })
            const j = await r.json().catch(() => ({}))
            if (r.ok && j.parte) { resultados[i] = j.parte as ParteLida; break }
            // Limite do dia ou login: não adianta insistir.
            if (r.status === 429 || r.status === 401 || r.status === 403) { parar = j.error ?? 'Não deu para continuar agora.'; break }
            if (r.status < 500 && !j.tentarDeNovo) break
          } catch { /* sem conexão: tenta de novo */ }
          await esperar(1500 * (tentativa + 1))
        }
        feitas++
        setProgresso({ feitas, total })
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARTES_JUNTAS, total) }, trabalhar))
    setProgresso(null)

    const lidas = resultados.filter((x): x is ParteLida => !!x)
    if (parar && lidas.length < total) { setErro(parar); return }
    if (lidas.length === 0) { setErro('Não deu para ler o arquivo agora. Tente de novo daqui a pouco.'); return }
    setPartesLidas({ partes: longo.resumo ? [longo.resumo, ...lidas] : lidas, falhas: total - lidas.length, total, paginas: longo.paginas })
  }

  /** O que o navegador do sistema leu: entra como arquivo (ou print) e já é lido. */
  function lidoDoNavegador(l: LidoDoNavegador) {
    const nomeSistema = l.site || 'Outro'
    if (l.tipo === 'arquivo') {
      setArquivo({ nome: l.titulo ? `${l.titulo.slice(0, 60)} (${l.site})` : l.arquivo.nome, base64: l.arquivo.base64, tamanho: Math.round((l.arquivo.base64.length * 3) / 4) })
      setFoto(null)
      void ler({ tipo: 'arquivo', arquivo: l.arquivo, sistema: nomeSistema })
    } else {
      setFoto({ base64: l.foto.base64, tipo: 'image/png', preview: `data:image/png;base64,${l.foto.base64}` })
      setArquivo(null)
      void ler({ tipo: 'foto', imagem: l.foto, origem: 'print', sistema: nomeSistema })
    }
    setTimeout(() => document.getElementById('bm2-ler-sistema')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  async function ler(pronto?: Record<string, unknown>) {
    setErro(null)
    setLeitura(null)
    setPartesLidas(null)
    setVendasTurbo(null)
    setTrava([])
    reconhecedor.current?.stop()
    setLendo(true)
    try {
      const corpo = pronto ?? (modo !== 'foto'
        ? { tipo: 'texto', texto }
        : arquivo
          ? { tipo: 'arquivo', arquivo: { nome: arquivo.nome, base64: arquivo.base64 }, sistema }
          : { tipo: 'foto', imagem: foto ? { base64: foto.base64, tipo: foto.tipo } : null, origem: 'print', sistema })
      const r = await fetch('/api/bm2/ler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        setErro(j.error ?? 'Não deu para ler agora. Tente de novo.')
        return
      }
      if (j.arquivoLido?.parte) {
        // Lido pelo código com a receita: uma parte só, já completa (mais o
        // quadro de resumo do PDF, quando há).
        const partes = [j.arquivoLido.parte as ParteLida, ...(j.arquivoLido.resumo ? [j.arquivoLido.resumo as ParteLida] : [])]
        setPartesLidas({ partes, falhas: 0, total: 1, paginas: j.arquivoLido.paginas ?? null })
        setVendasTurbo(j.vendas && (j.vendas.vendas > 0 || (j.vendas.saem ?? 0) > 0) ? j.vendas : null)
        setTrava(Array.isArray(j.trava) ? (j.trava as ForaDoQuadro[]) : [])
        return
      }
      if (j.longo) {
        await lerPartes(j.longo as ArquivoLongo)
        return
      }
      setLeitura(j.leitura as LeituraLancamento)
    } catch {
      setErro('Sem conexão. Tente de novo.')
    } finally {
      setLendo(false)
    }
  }

  // Relatório longo: soma no aparelho (refeita ao trocar "somar produtos").
  const chaveEquipe = pessoas.map((p) => `${p.id}:${p.nome}`).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const equipe = useMemo(() => pessoas.map((p) => ({ id: p.id, nome: p.nome })), [chaveEquipe])
  const juntado = useMemo(() => {
    if (!partesLidas) return null
    const j = juntarPartes(partesLidas.partes, {
      equipe,
      campos: { faturamento: exibeFat, comissao: exibeCom, principal: base },
      somarProdutos,
      ciclo: { inicioIso: ciclo.inicioIso, fimIso: ciclo.fimIso },
      anoRef: ciclo.anoRef,
      hojeIso: ciclo.hojeIso,
    })
    if (partesLidas.falhas > 0) {
      j.leitura.aviso = `${partesLidas.falhas} de ${partesLidas.total} partes do arquivo não foram lidas: os números podem estar menores. Leia de novo se puder. ${j.leitura.aviso}`.trim()
    }
    // Trava: de quem não bateu com o quadro, os atendimentos e a curva do mês
    // (que saem das linhas) ficam como estavam. Faturamento e comissão vêm do quadro.
    if (trava.length) {
      const travados = new Set(trava.map((t) => t.barbeiro_id))
      for (const it of j.leitura.itens) if (travados.has(it.barbeiro_id)) it.atendimentos = null
      for (const x of j.resumo.barbeiros) if (travados.has(x.barbeiro_id)) x.atendimentos = null
      j.diario = j.diario.filter((d) => !travados.has(d.barbeiro_id))
    }
    return j
  }, [partesLidas, trava, somarProdutos, equipe, exibeFat, exibeCom, base, ciclo.inicioIso, ciclo.fimIso, ciclo.anoRef, ciclo.hojeIso])
  const leituraMostrada = juntado?.leitura ?? leitura
  const resumo = juntado?.resumo ?? null
  const temProdutos = !!resumo?.barbeiros.some((x) => x.produtos > 0)
  const temAssinaturas = !!resumo?.barbeiros.some((x) => x.assinaturas > 0)
  // Período escrito no relatório x o modo escolhido: o de alguns dias em "Total
  // do mês" trocaria o mês inteiro só por eles; o do mês inteiro em "Do dia"
  // somaria duas vezes.
  const inicioDoArquivo = (() => {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(resumo?.periodo ?? '')
    if (!m) return null
    return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  })()
  const diasDoInicio = inicioDoArquivo ? Math.round((Date.parse(inicioDoArquivo) - Date.parse(ciclo.inicioIso)) / 86_400_000) : null
  const avisoPeriodo = diasDoInicio === null || !inicioDoArquivo ? null
    : como === 'mes' && diasDoInicio > 3
      ? `Este relatório começa em ${inicioDoArquivo.slice(8, 10)}/${inicioDoArquivo.slice(5, 7)}. Em "Total do mês" ele troca o mês inteiro só por esses dias. Se ele traz só os dias novos, escolha "Do dia" lá em cima antes de pôr nos campos.`
      : como === 'dia' && diasDoInicio <= 0
        ? 'Este relatório começa no primeiro dia do mês: parece o total do mês. Em "Do dia" ele soma em cima do que já está. Se for o mês inteiro, escolha "Total do mês" lá em cima.'
        : null

  const pessoaPor = new Map(pessoas.map((p) => [p.id, p]))
  const podeLer = !lendo && (modo === 'foto' ? !!(foto || arquivo) : texto.trim().length >= 3)

  return (
    <section className="b2-cartao space-y-4 p-4" aria-label={modo === 'foto' ? 'Lançar pelo sistema: print ou arquivo' : 'Lançar falando'}>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-b2-suave">Esses números são</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Esses números são">
          {([['dia', 'Do dia', 'somam no mês'], ['mes', 'Total do mês', 'trocam o que está']] as const).map(([v, t, s]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={como === v}
              onClick={() => escolherComo(v)}
              className={`rounded-xl border px-3 py-2.5 text-left ${como === v ? 'border-b2-ouro bg-b2-ouro/10' : 'border-b2-borda bg-b2-sup2'}`}
            >
              <span className="block text-[14px] font-semibold">{t}</span>
              <span className="block text-[12px] text-b2-suave">{s}</span>
            </button>
          ))}
        </div>
        {como === 'dia' && lancouHojeTexto && (
          <p className="mt-2 flex items-start gap-1.5 text-[12px] text-b2-alerta-texto">
            <Icone nome="alerta" tamanho={14} className="mt-0.5 shrink-0" />
            Já teve lançamento {lancouHojeTexto}. Se esses números já estavam nele, use &quot;Total do mês&quot; para não contar duas vezes.
          </p>
        )}
        {modo === 'foto' && como === 'dia' && (
          <p className="mt-2 text-[12px] leading-snug text-b2-suave">
            Relatório de alguns dias: exporte só os dias que vieram depois do último relatório enviado (sem repetir nenhum), porque os números somam no mês. Vendas e pontos acertam só nesses dias.
          </p>
        )}
      </div>

      {modo === 'falar' ? (
        <div className="space-y-3">
          {temVoz ? (
            <button
              type="button"
              onClick={alternarMicrofone}
              className={`flex w-full items-center justify-center gap-3 rounded-2xl px-4 py-5 text-[16px] font-semibold ${ouvindo ? 'b2-pulsar bg-b2-alerta text-white' : 'bg-b2-ouro text-b2-sobre-ouro'}`}
              aria-pressed={ouvindo}
            >
              <Icone nome="microfone" tamanho={24} />
              {ouvindo ? 'Ouvindo… toque para parar' : texto ? 'Continuar falando' : 'Toque e fale os números'}
            </button>
          ) : (
            <p className="rounded-xl bg-b2-sup2 px-3 py-2.5 text-[13px] text-b2-suave">
              Toque no campo abaixo e use o <strong className="text-b2-texto">microfone do teclado</strong> para falar, ou digite.
            </p>
          )}
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold text-b2-suave">O que foi entendido (dá para corrigir)</span>
            <textarea
              value={texto}
              onChange={(e) => { setTexto(e.target.value); setLeitura(null) }}
              rows={4}
              placeholder={`Ex.: Pedro ${exibeFat ? '820' : '410'}, Rafael 640 e 12 atendimentos, Lucas 510`}
              className="b2-campo min-h-[104px] resize-y text-[15px] leading-snug"
            />
          </label>
        </div>
      ) : (
        <div className="space-y-3">
          {navegador && (
            <NavegadorSistema
              ciclo={{ inicioIso: ciclo.inicioIso, ateIso: ciclo.hojeIso < ciclo.fimIso ? ciclo.hojeIso : ciclo.fimIso }}
              desligado={lendo}
              aoLer={lidoDoNavegador}
            />
          )}
          <div className="space-y-2 rounded-xl border border-b2-borda p-3">
            <p className="text-[13px] font-semibold">Qual sistema?</p>
            <div className="flex flex-wrap gap-1.5">
              {SISTEMAS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={sistema === n}
                  onClick={() => setSistema(n)}
                  className={`min-h-[36px] rounded-full border px-3 text-[13px] ${sistema === n ? 'border-b2-ouro bg-b2-ouro/10 font-semibold' : 'border-b2-borda text-b2-suave'}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="text-[12px] leading-snug text-b2-suave">{DICA_SISTEMA[sistema]}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="b2-botao cursor-pointer">
              <Icone nome="imagem" tamanho={18} />Subir print
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void escolherFoto(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <label className="b2-botao-2 cursor-pointer">
              <Icone nome="arquivo" tamanho={18} />Subir arquivo
              <input type="file" accept={ACEITA_ARQUIVO} className="sr-only" onChange={(e) => { void escolherArquivo(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          </div>
          <label className="flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 text-[13px] font-semibold text-b2-suave underline underline-offset-2">
            <Icone nome="camera" tamanho={16} />Ou fotografe a tela do computador
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void escolherFoto(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {foto ? (
            <img src={foto.preview} alt="Print para ler" className="max-h-72 w-full rounded-xl border border-b2-borda object-contain" />
          ) : arquivo ? (
            <div className="flex items-center gap-3 rounded-xl border border-b2-borda bg-b2-sup2 px-3 py-2.5">
              <Icone nome="arquivo" tamanho={22} className="shrink-0 text-b2-ouro" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{arquivo.nome}</p>
                <p className="text-[12px] text-b2-suave">{arquivo.tamanho < 1024 * 1024 ? `${Math.max(1, Math.round(arquivo.tamanho / 1024))} KB` : `${(arquivo.tamanho / 1024 / 1024).toFixed(1).replace('.', ',')} MB`}</p>
              </div>
              <button type="button" onClick={() => { setArquivo(null); setPartesLidas(null) }} className="min-h-[40px] px-2 text-[13px] font-semibold text-b2-suave" aria-label="Tirar o arquivo">
                <Icone nome="fechar" tamanho={18} />
              </button>
            </div>
          ) : (
            <p className="text-[13px] leading-snug text-b2-suave">
              Mande o print do relatório por profissional ou o arquivo que o sistema exporta (Excel, CSV ou PDF). Pode ser o relatório completo, com cada atendimento: o BarberMeta lê todas as páginas e soma.
              <span className="mt-1.5 block text-[12px] text-b2-fraco">
                Se o relatório traz o nome dos clientes, as visitas ficam guardadas só para a sua barbearia e alimentam a tela <a href="/v2/clientes" className="underline underline-offset-2">Clientes</a> (quem chamar, clube, combo). Para subir só o histórico de clientes, vários meses de uma vez e sem lançar o mês, use a própria tela Clientes.
              </span>
            </p>
          )}
        </div>
      )}

      <button id="bm2-ler-sistema" type="button" className="b2-botao w-full" disabled={!podeLer} onClick={() => void ler()}>
        {lendo ? (
          <><span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />{progresso ? `Lendo parte ${Math.min(progresso.feitas + 1, progresso.total)} de ${progresso.total}…` : arquivo ? 'Lendo o arquivo…' : 'Lendo os números…'}</>
        ) : (
          <><Icone nome="brilho" tamanho={18} />{modo === 'foto' ? (arquivo ? 'Ler o arquivo' : 'Ler o print') : 'Entender os números'}</>
        )}
      </button>

      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[14px] text-b2-alerta-texto">
          <Icone nome="alerta" tamanho={18} className="mt-0.5 shrink-0" />{erro}
        </p>
      )}

      {progresso && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-b2-sup2" role="progressbar" aria-valuemin={0} aria-valuemax={progresso.total} aria-valuenow={progresso.feitas} aria-label="Leitura do arquivo">
            <div className="h-full rounded-full bg-b2-ouro transition-all" style={{ width: `${Math.round((progresso.feitas / progresso.total) * 100)}%` }} />
          </div>
          <p className="text-[12px] text-b2-suave">Arquivo grande: lendo em {progresso.total} partes. Leva uns segundos por parte, pode deixar a tela aberta.</p>
        </div>
      )}

      {leituraMostrada && (
        <div className="space-y-3" aria-live="polite">
          <h3 className="text-[15px] font-bold">Confira o que a IA entendeu</h3>
          {resumo && partesLidas && (
            <div className="space-y-2.5 rounded-xl border border-b2-borda p-3">
              <div>
                <p className="text-[14px] font-semibold">Resumo do arquivo</p>
                <p className="text-[12px] text-b2-suave">
                  {[
                    resumo.periodo || null,
                    partesLidas.paginas ? `${partesLidas.paginas} páginas` : null,
                    `${NUM.format(resumo.linhas)} linhas lidas`,
                  ].filter(Boolean).join(' · ')}
                </p>
              </div>
              {avisoPeriodo && (
                <p role="alert" className="flex items-start gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[13px] leading-snug text-b2-alerta-texto">
                  <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
                  {avisoPeriodo}
                </p>
              )}
              {temProdutos && (
                <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 rounded-xl bg-b2-sup2 px-3">
                  <span className="text-[13px]">Somar produtos no faturamento</span>
                  <input type="checkbox" className="h-5 w-5 accent-[var(--b2-ouro,#e8b923)]" checked={somarProdutos} onChange={(e) => setSomarProdutos(e.target.checked)} />
                </label>
              )}
              <ul className="divide-y divide-b2-borda">
                {resumo.barbeiros.map((x) => (
                  <li key={x.barbeiro_id} className="py-2">
                    <p className="text-[14px] font-semibold">{x.nome}</p>
                    <p className="b2-num text-[12px] leading-snug text-b2-suave">
                      {resumo.soComissao
                        ? `Comissão ${x.comissao != null ? reais(x.comissao) : '—'}`
                        : [
                            `Serviços ${reais(x.servicos)}`,
                            temProdutos ? `Produtos ${reais(x.produtos)}` : null,
                            temAssinaturas ? `Assinaturas ${reais(x.assinaturas)}` : null,
                          ].filter(Boolean).join(' · ')}
                    </p>
                    <p className="b2-num text-[12px] leading-snug text-b2-suave">
                      {[
                        x.atendimentos ? `${x.atendimentos} atendimentos` : null,
                        x.atendimentos && x.faturamento ? `ticket ${reais(x.faturamento / x.atendimentos)}` : null,
                        x.dias ? `${x.dias} ${x.dias === 1 ? 'dia' : 'dias'} com movimento` : null,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
              {resumo.soComissao && (
                <p className="text-[12px] text-b2-suave">Este relatório só traz o que cada um recebe (a comissão), sem o preço dos serviços. O faturamento fica em branco: digite, ou suba o relatório de vendas do sistema. Gorjetas, vales e consumo do profissional não entram.</p>
              )}
              {trava.length > 0 && (
                <div role="alert" className="flex gap-2.5 rounded-xl bg-b2-alerta/15 px-3 py-2.5">
                  <Icone nome="alerta" tamanho={18} className="mt-0.5 shrink-0 text-b2-alerta-texto" />
                  <div className="space-y-1 text-[12.5px] leading-snug">
                    <p className="font-semibold text-b2-alerta-texto">Conferi a leitura com o quadro de resumo do relatório e não bateu:</p>
                    <ul className="b2-num list-disc space-y-0.5 pl-4">
                      {trava.map((t) => (
                        <li key={t.barbeiro_id}>{t.nome}: serviços nas linhas <span className="whitespace-nowrap">{reais(t.linhas)}</span>, no quadro <span className="whitespace-nowrap">{reais(t.quadro)}</span></li>
                      ))}
                    </ul>
                    <p>
                      Para não pôr número no barbeiro errado, neste envio <b>as vendas, os pontos e o histórico de clientes ficam como estavam</b>,
                      e os atendimentos {trava.length === 1 ? 'dele' : 'deles'} também. Faturamento e comissão vêm do quadro e estão certos.
                    </p>
                    <p className="text-b2-suave">Mande este arquivo para o suporte do BarberMeta conferir.</p>
                  </div>
                </div>
              )}
              {vendasTurbo && (
                <div className="flex gap-2.5 rounded-xl bg-b2-sup2 px-3 py-2.5">
                  <Icone nome="foguete" tamanho={18} className="mt-0.5 shrink-0 text-b2-ouro" />
                  <div className="space-y-1 text-[12.5px] leading-snug">
                    <p>
                      <b>{NOME_TURBO}:</b> o relatório tem {vendasTurbo.vendas} {vendasTurbo.vendas === 1 ? 'venda de extra' : 'vendas de extras'}
                      {` desde ${vendasTurbo.desde.slice(8, 10)}/${vendasTurbo.desde.slice(5, 7)}`}. Conferi com o que os barbeiros marcaram:
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {vendasTurbo.entram > 0 && (
                        <li>faltam <b>{vendasTurbo.entram}</b> {vendasTurbo.entram === 1 ? 'venda' : 'vendas'}: {vendasTurbo.entram === 1 ? 'entra' : 'entram'} ao salvar;</li>
                      )}
                      {vendasTurbo.saem > 0 && (
                        <li>sobram <b>{vendasTurbo.saem}</b> {vendasTurbo.saem === 1 ? 'venda marcada que não está' : 'vendas marcadas que não estão'} no relatório: {vendasTurbo.saem === 1 ? 'sai' : 'saem'} ao salvar;</li>
                      )}
                      {vendasTurbo.entram === 0 && vendasTurbo.saem === 0 && <li>tudo bate, nada muda nas vendas.</li>}
                    </ul>
                    <p>Os pontos da campanha acertam junto, e quem teve mudança recebe o aviso no celular.</p>
                    {vendasTurbo.hoje && (
                      <p className="text-b2-suave">As vendas de hoje só entram. Se sobrar alguma hoje, ela é conferida no próximo relatório, porque a comanda pode fechar depois do toque.</p>
                    )}
                    {vendasTurbo.naoAchados.length > 0 && (
                      <p className="text-b2-suave">Não achei no relatório: {vendasTurbo.naoAchados.join(', ')}. As vendas desses ficam como estão (confira se o nome no sistema é parecido com o do catálogo).</p>
                    )}
                  </div>
                </div>
              )}
              {resumo.doQuadro && (
                <p className="text-[12px] text-b2-suave">Faturamento e comissão vieram do quadro de resumo do relatório (serviços, produtos e assinaturas de cada um).</p>
              )}
              {como === 'mes' && (juntado?.diario.length ?? 0) > 0 && (
                <p className="text-[12px] text-b2-suave">Ao salvar, o gráfico do mês também recebe o valor de cada dia que veio no arquivo.</p>
              )}
            </div>
          )}
          {leituraMostrada.itens.length === 0 ? (
            <p className="text-[14px] text-b2-suave">Não achei números de ninguém da equipe. Tente falar o nome e o valor, um de cada vez.</p>
          ) : (
            <ul className="space-y-2">
              {leituraMostrada.itens.map((it) => {
                const p = pessoaPor.get(it.barbeiro_id)
                if (!p) return null
                const linhas: string[] = []
                const conta = (rot: string, lido: number | null, atual: number, dinheiro: boolean) => {
                  if (lido == null) return
                  const novo = como === 'dia' ? atual + lido : lido
                  const f = (v: number) => (dinheiro ? reais(v) : String(v))
                  linhas.push(`${rot}: ${f(lido)}${como === 'dia' && atual > 0 ? ` → mês ${f(novo)}` : ''}`)
                }
                if (exibeFat) conta('Faturamento', it.faturamento, p.atual.fat, true)
                if (exibeCom) conta('Comissão', it.comissao, p.atual.com, true)
                conta('Atendimentos', it.atendimentos, p.atual.atend, false)
                return (
                  <li key={it.barbeiro_id} className="flex gap-3 rounded-xl bg-b2-sup2 p-3">
                    <Avatar nome={p.nome} foto={p.foto} tamanho={36} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{p.nome}{it.nome_lido && it.nome_lido.toLowerCase() !== p.nome.toLowerCase() ? <span className="font-normal text-b2-suave"> · lido &quot;{it.nome_lido}&quot;</span> : null}</p>
                      {linhas.map((l) => <p key={l} className="b2-num text-[14px]">{l}</p>)}
                      {it.como && <p className="mt-0.5 text-[12px] text-b2-fraco">{it.como}</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {(leituraMostrada.casa.faturamento != null || leituraMostrada.casa.atendimentos != null) && (
            <p className="rounded-xl bg-b2-sup2 px-3 py-2.5 text-[14px]">
              Total da casa: {leituraMostrada.casa.faturamento != null && <span className="b2-num font-semibold">{reais(leituraMostrada.casa.faturamento)}</span>}
              {leituraMostrada.casa.atendimentos != null && <span className="b2-num"> · {leituraMostrada.casa.atendimentos} atendimentos</span>}
            </p>
          )}
          {leituraMostrada.nao_entendi.length > 0 && (
            <p className="text-[13px] text-b2-alerta-texto">Não achei na equipe: {leituraMostrada.nao_entendi.map((n) => `"${n}"`).join(', ')}. Confira e digite esses à mão.</p>
          )}
          {leituraMostrada.aviso && <p className="text-[13px] text-b2-suave">{leituraMostrada.aviso}</p>}
          {leituraMostrada.itens.length > 0 && (
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button type="button" className="b2-botao" onClick={() => aoAplicar(leituraMostrada, como, juntado?.diario)}>
                <Icone nome="ok" tamanho={18} />Colocar no lançamento
              </button>
              <button type="button" className="b2-botao-2 px-4" onClick={() => { setLeitura(null); setPartesLidas(null) }}>Descartar</button>
            </div>
          )}
          <p className="text-[12px] text-b2-fraco">Nada é salvo ainda. Você confere os campos e toca em Salvar.</p>
        </div>
      )}
    </section>
  )
}
