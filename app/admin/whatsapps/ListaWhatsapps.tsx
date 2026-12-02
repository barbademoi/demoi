'use client'

/**
 * A tela: filtro, contagem e o botão que baixa o CSV.
 *
 * ── O CSV É MONTADO AQUI, NO NAVEGADOR ──────────────────────────────────────
 * As 650 linhas já vieram pra desenhar a tabela; pedir de novo ao servidor
 * pra gerar o arquivo seria uma rota a mais pra proteger e mais um lugar onde
 * a regra de admin poderia ficar desatualizada. O arquivo sai do que está na
 * tela — inclusive do FILTRO, que é o que a pessoa normalmente quer exportar.
 */

import { useMemo, useState } from 'react'
import { formatarWhatsapp } from '@/lib/whatsapp'

export interface LinhaWhatsapp {
  email: string
  barbearia: string
  cidade: string
  /** Só dígitos, como está no banco. Vazio = ainda não informou. */
  whatsapp: string
  informadoEm: string
  tipoAcesso: string
  status: string
  cadastroEm: string
}

type Filtro = 'com' | 'sem' | 'todos'

const COLUNAS: { chave: keyof LinhaWhatsapp | 'whatsappFormatado'; titulo: string }[] = [
  { chave: 'barbearia', titulo: 'Barbearia' },
  { chave: 'email', titulo: 'E-mail' },
  { chave: 'whatsapp', titulo: 'WhatsApp' },
  { chave: 'whatsappFormatado', titulo: 'WhatsApp formatado' },
  { chave: 'cidade', titulo: 'Cidade' },
  { chave: 'tipoAcesso', titulo: 'Tipo de acesso' },
  { chave: 'status', titulo: 'Status' },
  { chave: 'informadoEm', titulo: 'Informou em' },
  { chave: 'cadastroEm', titulo: 'Cadastro em' },
]

/**
 * Escapa um campo pro CSV.
 *
 * O ponto-e-vírgula é o separador porque o Excel em português abre assim por
 * padrão; com vírgula ele joga tudo numa coluna só e a pessoa acha que o
 * arquivo veio quebrado.
 */
function campo(valor: string): string {
  const v = String(valor ?? '')
  // Aspas, ponto-e-vírgula ou quebra de linha obrigam a envolver em aspas, e
  // aspas internas dobram. Sem isso, um nome como `Barbearia "do Zé"` desloca
  // todas as colunas seguintes da linha.
  if (/[";\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`
  return v
}

export default function ListaWhatsapps({
  linhas, semColuna,
}: { linhas: LinhaWhatsapp[]; semColuna: boolean }) {
  const [filtro, setFiltro] = useState<Filtro>('com')
  const [busca, setBusca] = useState('')

  const comWhatsapp = useMemo(() => linhas.filter((l) => l.whatsapp !== '').length, [linhas])

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return linhas.filter((l) => {
      if (filtro === 'com' && l.whatsapp === '') return false
      if (filtro === 'sem' && l.whatsapp !== '') return false
      if (!termo) return true
      return (
        l.barbearia.toLowerCase().includes(termo) ||
        l.email.toLowerCase().includes(termo) ||
        l.whatsapp.includes(termo.replace(/\D/g, '')) ||
        l.cidade.toLowerCase().includes(termo)
      )
    })
  }, [linhas, filtro, busca])

  function baixarCsv() {
    const cabecalho = COLUNAS.map((c) => campo(c.titulo)).join(';')
    const corpo = visiveis.map((l) =>
      COLUNAS.map((c) =>
        campo(c.chave === 'whatsappFormatado' ? formatarWhatsapp(l.whatsapp) : l[c.chave]),
      ).join(';'),
    )
    // O ﻿ (BOM) é o que faz o Excel entender que o arquivo é UTF-8. Sem
    // ele, "Barbearia São João" abre como "Barbearia SÃ£o JoÃ£o".
    const texto = '﻿' + [cabecalho, ...corpo].join('\r\n')
    const blob = new Blob([texto], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `whatsapps-barbermeta-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const botaoFiltro = (v: Filtro, rotulo: string, n: number) => (
    <button
      key={v}
      type="button"
      onClick={() => setFiltro(v)}
      className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition ${
        filtro === v
          ? 'border-[#E2C68C] bg-[#E2C68C]/10 text-[#F4D998]'
          : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white/85'
      }`}
    >
      {rotulo} <span className="tabular-nums opacity-70">({n})</span>
    </button>
  )

  return (
    <div className="min-h-screen bg-[#0A0A0C] px-4 py-8 text-white sm:px-6"
      style={{ fontFamily: 'var(--font-inter), system-ui, sans-serif' }}>
      <div className="mx-auto max-w-6xl">
        <h1 className="text-[28px] font-bold leading-tight sm:text-[32px]">WhatsApp dos donos</h1>
        <p className="mt-2 text-[16px] text-white/60">
          <span className="font-bold text-white">{comWhatsapp}</span> de{' '}
          <span className="font-bold text-white">{linhas.length}</span> contas já informaram.
          O botão baixa exatamente o que está filtrado abaixo.
        </p>

        {semColuna && (
          <div className="mt-5 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-[15px] leading-relaxed text-amber-200">
            <strong className="font-bold">A migration 064 ainda não rodou.</strong> A coluna
            {' '}<code className="rounded bg-black/30 px-1">usuarios.whatsapp</code>{' '}não existe,
            então a lista aparece sem números. Rode{' '}
            <code className="rounded bg-black/30 px-1">064_whatsapp_dono.sql</code> no SQL Editor
            e recarregue esta página.
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          {botaoFiltro('com', 'Com WhatsApp', comWhatsapp)}
          {botaoFiltro('sem', 'Sem WhatsApp', linhas.length - comWhatsapp)}
          {botaoFiltro('todos', 'Todos', linhas.length)}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por barbearia, e-mail, número ou cidade"
            className="min-h-[48px] w-full max-w-md rounded-xl border border-white/10 bg-[#141419] px-4 text-[15px] text-white outline-none transition placeholder:text-white/30 focus:border-[#E2C68C]"
          />
          <button
            type="button"
            onClick={baixarCsv}
            disabled={visiveis.length === 0}
            className="min-h-[48px] rounded-xl bg-[#3FE28F] px-5 text-[16px] font-bold text-[#0A0A0C] transition hover:brightness-105 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Baixar CSV ({visiveis.length})
          </button>
        </div>

        <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="bg-white/[0.04] text-[12px] uppercase tracking-wide text-white/45">
                <th className="px-4 py-3 font-bold">Barbearia</th>
                <th className="px-4 py-3 font-bold">E-mail</th>
                <th className="px-4 py-3 font-bold">WhatsApp</th>
                <th className="px-4 py-3 font-bold">Cidade</th>
                <th className="px-4 py-3 font-bold">Acesso</th>
                <th className="px-4 py-3 font-bold">Informou</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => (
                <tr key={l.email + l.cadastroEm} className="border-t border-white/[0.07]">
                  <td className="px-4 py-3 font-semibold">{l.barbearia || <span className="text-white/25">—</span>}</td>
                  <td className="px-4 py-3 text-white/65">{l.email}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {l.whatsapp
                      ? <span className="font-semibold text-[#3FE28F]">{formatarWhatsapp(l.whatsapp)}</span>
                      : <span className="text-white/25">não informou</span>}
                  </td>
                  <td className="px-4 py-3 text-white/55">{l.cidade || <span className="text-white/25">—</span>}</td>
                  <td className="px-4 py-3 text-white/55">{l.tipoAcesso || <span className="text-white/25">—</span>}</td>
                  <td className="px-4 py-3 tabular-nums text-white/45">{l.informadoEm || <span className="text-white/25">—</span>}</td>
                </tr>
              ))}
              {visiveis.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-white/40">
                    Nada com esse filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
