'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'

/** Até quantos relatórios de uma vez (um por mês, com folga). */
const MAX_ARQUIVOS = 6
/** Uns 3,2 MB por arquivo (cada um vai num pedido). */
const MAX_BYTES = 3_200_000
const ACEITA = '.xlsx,.xls,.csv,.txt,.pdf,.html,.htm,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel'

type Resultado = { nome: string; ok: true; visitas: number; clientes: number; inicio: string; fim: string } | { nome: string; ok: false; erro: string }

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

function paraBase64(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader()
    leitor.onload = () => ok(String(leitor.result ?? '').replace(/^data:[^,]*,/, ''))
    leitor.onerror = () => falha(leitor.error)
    leitor.readAsDataURL(arquivo)
  })
}

/**
 * Sobe um ou vários relatórios (ex.: os últimos 3 meses) só para o
 * histórico de clientes. Não lança o mês. Manda um arquivo por vez.
 */
export default function SubirRelatorios({ principal = false }: { principal?: boolean }) {
  const entrada = useRef<HTMLInputElement>(null)
  const router = useRouter()
  const [lendo, setLendo] = useState<{ atual: number; total: number; nome: string } | null>(null)
  const [resultados, setResultados] = useState<Resultado[]>([])
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(lista: FileList | null) {
    const arquivos = Array.from(lista ?? [])
    if (entrada.current) entrada.current.value = ''
    if (arquivos.length === 0) return
    setErro(null)
    setResultados([])
    if (arquivos.length > MAX_ARQUIVOS) {
      setErro(`Escolha até ${MAX_ARQUIVOS} arquivos de uma vez.`)
      return
    }
    const feitos: Resultado[] = []
    for (let i = 0; i < arquivos.length; i++) {
      const a = arquivos[i]
      setLendo({ atual: i + 1, total: arquivos.length, nome: a.name })
      if (a.size > MAX_BYTES) {
        feitos.push({ nome: a.name, ok: false, erro: 'Passa de 3 MB. Exporte em Excel ou CSV, ou um mês por arquivo.' })
        setResultados(feitos.slice())
        continue
      }
      try {
        const base64 = await paraBase64(a)
        const r = await fetch('/api/bm2/clientes/ler', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ arquivo: { base64 } }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) feitos.push({ nome: a.name, ok: false, erro: j.error || 'Não deu para ler este arquivo.' })
        else feitos.push({ nome: a.name, ok: true, visitas: j.visitas, clientes: j.clientes, inicio: j.inicio, fim: j.fim })
        if (r.status === 429) {
          setResultados(feitos.slice())
          break
        }
      } catch {
        feitos.push({ nome: a.name, ok: false, erro: 'A internet caiu no meio do envio. Tente de novo.' })
      }
      setResultados(feitos.slice())
    }
    setLendo(null)
    if (feitos.some((f) => f.ok)) router.refresh()
  }

  return (
    <div className="space-y-3">
      <input ref={entrada} type="file" accept={ACEITA} multiple className="sr-only" onChange={(e) => void enviar(e.target.files)} />
      <button
        type="button"
        disabled={!!lendo}
        onClick={() => entrada.current?.click()}
        className={`${principal ? 'b2-botao' : 'b2-botao-2'} w-full`}
      >
        <Icone nome="arquivo" tamanho={18} />
        {lendo ? `Lendo ${lendo.atual} de ${lendo.total}…` : principal ? 'Escolher os relatórios' : 'Adicionar relatórios'}
      </button>
      {lendo && <p className="truncate text-center text-[12px] text-b2-suave" role="status" aria-live="polite">{lendo.nome}</p>}
      {erro && <p className="text-[13px] text-b2-alerta-texto" role="alert">{erro}</p>}
      {resultados.length > 0 && (
        <ul className="space-y-1.5 text-[13px]" aria-live="polite">
          {resultados.map((r, i) => (
            <li key={`${r.nome}-${i}`} className="flex items-start gap-2">
              <Icone nome={r.ok ? 'ok' : 'alerta'} tamanho={16} className={`mt-0.5 shrink-0 ${r.ok ? 'text-b2-ouro-texto' : 'text-b2-alerta-texto'}`} />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.nome}</span>
                <span className="block text-b2-suave">
                  {r.ok
                    ? `${r.visitas.toLocaleString('pt-BR')} atendimentos de ${r.clientes.toLocaleString('pt-BR')} clientes, de ${dataCurta(r.inicio)} a ${dataCurta(r.fim)}`
                    : r.erro}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
