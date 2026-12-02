'use client'

import { useState } from 'react'
import { Erro, Modal, useAcao, useAviso } from '@/components/tarefix/ui'
import { dataHoraSP, reaisDeCentavos } from '@/lib/tarefix/extrafixLancamento'
import { csvDaLista, linkWhatsapp, textoDaLista, type CompraDaLista } from '@/lib/tarefix/extrafixCompraRegras'
import { aprovarCompraAcao, descartarCompraAcao, salvarConfigExtrafixAcao } from './acoesExtrafix'

export type CompraTela = {
  id: string
  nome: string
  email: string
  whatsapp: string
  empresa: string
  payer_name: string | null
  status: string
  valor_centavos: number
  barbeiros: number | null
  quando: string
  lancamento: boolean | null
  implantacao: string | null
  simulado: boolean
}

type Config = { video: string; pix_chave: string; pix_nome: string; pix_cidade: string }

const zapBonito = (v: string) => {
  const d = v.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : v
}

/** Painel de Acessos (admin): compras do Extrafix para conferir o Pix e aprovar. */
export function ComprasExtrafix({ compras, config }: { compras: CompraTela[]; config: Config }) {
  const pendentes = compras.filter((c) => c.status === 'pendente')
  const lista: CompraDaLista[] = compras.map((c) => ({ dono: c.nome, barbearia: c.empresa, whatsapp: c.whatsapp, implantacao: c.implantacao, lancamento: c.lancamento, status: c.status }))
  const doLancamento = lista.filter((c) => c.lancamento && c.status !== 'recusada')
  const [aprovada, setAprovada] = useState<{ mensagem: string; linkWhats: string; nome: string } | null>(null)
  const [cfg, setCfg] = useState<Config>(config)
  const acao = useAcao()
  const aviso = useAviso()

  async function copiar(t: string, ok = 'Copiado') {
    try {
      await navigator.clipboard.writeText(t)
      aviso.mostrar(ok)
    } catch {
      prompt('Copie:', t)
    }
  }

  function baixarCsv() {
    const blob = new Blob(['﻿' + csvDaLista(lista)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'extrafix-implantacao.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  function aprovar(c: CompraTela) {
    if (!window.confirm(`O Pix de ${reaisDeCentavos(c.valor_centavos)} da ${c.empresa} (${c.nome}) caiu na conta?\n\nAo aprovar, a conta do Extrafix de ${c.email} é criada por 365 dias.`)) return
    acao.rodar(async () => {
      const r = await aprovarCompraAcao(c.id)
      if (r.ok) setAprovada({ mensagem: r.mensagem, linkWhats: r.linkWhats, nome: r.nome })
      return r
    })
  }

  return (
    <section id="compras-extrafix" className="mb-8 scroll-mt-20 space-y-4">
      <div className="rounded-2xl border-2 border-[#0E7A3B]/40 bg-[#0E7A3B]/5 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold">
          Compras Extrafix pendentes <span className="text-[#0E7A3B]">({pendentes.length})</span>
        </h2>
        <p className="mt-1 text-sm text-tf-suave">Confira o Pix no banco e aprove. A conta nasce só com o Extrafix, por 365 dias, e sai a mensagem pronta do WhatsApp.</p>

        {pendentes.length === 0 ? (
          <p className="mt-4 rounded-xl bg-tf-card px-4 py-3 text-sm text-tf-suave">Nenhuma compra esperando aprovação.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {pendentes.map((c) => (
              <li key={c.id} className="tf-cartao p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-extrabold">
                      {c.empresa}
                      {c.simulado && <span className="ml-2 rounded-full bg-tf-texto px-2 py-0.5 align-middle text-xs font-bold text-tf-fundo">teste</span>}
                    </p>
                    <p className="text-sm">
                      {c.nome} ·{' '}
                      <a className="font-bold text-[#0E7A3B] underline" href={linkWhatsapp(c.whatsapp, `Oi, ${c.nome.split(' ')[0]}! Aqui é do Extrafix.`)} target="_blank" rel="noopener noreferrer">
                        {zapBonito(c.whatsapp)}
                      </a>
                    </p>
                    <p className="truncate text-sm text-tf-suave">{c.email}</p>
                  </div>
                  <p className="text-2xl font-black text-[#0E7A3B]">{reaisDeCentavos(c.valor_centavos)}</p>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-tf-suave">Compra</dt>
                    <dd className="font-bold">{dataHoraSP(new Date(c.quando))}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tf-suave">Barbeiros</dt>
                    <dd className="font-bold">{c.barbeiros ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tf-suave">Lançamento</dt>
                    <dd className="font-bold">{c.lancamento ? 'sim' : 'não'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tf-suave">Implantação</dt>
                    <dd className="font-bold">{c.implantacao === '07/12' ? 'ao vivo 07/12' : 'gravação + 14/12'}</dd>
                  </div>
                </dl>
                {c.payer_name && <p className="mt-2 text-sm">Pix no nome de: <b>{c.payer_name}</b></p>}
                <div className="mt-3 flex items-center gap-3">
                  <button type="button" className="tf-botao flex-1 !bg-[#0E7A3B]" disabled={acao.pendente} onClick={() => aprovar(c)}>
                    {acao.pendente ? 'Aprovando…' : 'Aprovar'}
                  </button>
                  <button
                    type="button"
                    className="text-sm font-bold text-tf-suave underline"
                    disabled={acao.pendente}
                    onClick={() => window.confirm(`Descartar a compra da ${c.empresa}? (use quando o Pix não caiu ou é teste)`) && acao.rodar(() => descartarCompraAcao(c.id), () => aviso.mostrar('Compra descartada'))}
                  >
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          <Erro texto={acao.erro} />
        </div>
      </div>

      {/* lista da implantação */}
      <details className="tf-cartao p-4">
        <summary className="cursor-pointer font-extrabold">
          Compradores do lançamento ({doLancamento.length}) · lista da implantação
        </summary>
        <p className="mt-2 text-sm text-tf-suave">Nome e WhatsApp separados por implantação, pra mandar o link do Meet.</p>
        <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-tf-fundo p-3 text-sm">{textoDaLista(lista)}</pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="tf-botao2" onClick={() => copiar(textoDaLista(lista), 'Lista copiada')}>
            Copiar lista
          </button>
          <button type="button" className="tf-botao2" onClick={baixarCsv}>
            Baixar CSV
          </button>
        </div>
      </details>

      {/* configuração */}
      <details className="tf-cartao p-4">
        <summary className="cursor-pointer font-extrabold">Configuração do Extrafix (vídeo e Pix)</summary>
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            acao.rodar(() => salvarConfigExtrafixAcao(cfg), () => aviso.mostrar('Configuração salva'))
          }}
        >
          <div>
            <label className="tf-rotulo" htmlFor="cfg-video">
              Link da gravação da implantação
            </label>
            <input id="cfg-video" className="tf-campo" inputMode="url" placeholder="https://youtu.be/…" value={cfg.video} onChange={(e) => setCfg({ ...cfg, video: e.target.value })} />
            <p className="mt-1 text-xs text-tf-suave">Aparece em “Como montar o seu plano” no painel de quem comprou. Vazio: mostra “A gravação entra aqui na segunda, 07/12.”</p>
          </div>
          <div>
            <label className="tf-rotulo" htmlFor="cfg-chave">
              Chave Pix (gera o QR com o valor certo)
            </label>
            <input id="cfg-chave" className="tf-campo" placeholder="e-mail, CPF, CNPJ, aleatória ou +55 telefone" value={cfg.pix_chave} onChange={(e) => setCfg({ ...cfg, pix_chave: e.target.value })} />
            <p className="mt-1 text-xs text-tf-suave">Telefone: escreva com +55 ou com parênteses, ex.: (35) 99999-9999.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="tf-rotulo" htmlFor="cfg-nome">
                Nome de quem recebe
              </label>
              <input id="cfg-nome" className="tf-campo" maxLength={60} value={cfg.pix_nome} onChange={(e) => setCfg({ ...cfg, pix_nome: e.target.value })} />
            </div>
            <div>
              <label className="tf-rotulo" htmlFor="cfg-cidade">
                Cidade
              </label>
              <input id="cfg-cidade" className="tf-campo" maxLength={40} value={cfg.pix_cidade} onChange={(e) => setCfg({ ...cfg, pix_cidade: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="tf-botao w-full sm:w-auto" disabled={acao.pendente}>
            Salvar
          </button>
        </form>
      </details>

      <Modal aberto={Boolean(aprovada)} aoFechar={() => setAprovada(null)} titulo="Compra aprovada ✅">
        {aprovada && (
          <div className="space-y-3">
            <p className="text-sm text-tf-suave">A conta foi criada. Mande a mensagem para {aprovada.nome}:</p>
            <textarea readOnly rows={12} value={aprovada.mensagem} className="tf-campo h-auto py-3 text-sm leading-relaxed" onFocus={(e) => e.currentTarget.select()} />
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className="tf-botao2" onClick={() => copiar(aprovada.mensagem, 'Mensagem copiada')}>
                Copiar mensagem
              </button>
              <a className="tf-botao text-center" href={aprovada.linkWhats} target="_blank" rel="noopener noreferrer">
                Abrir o WhatsApp dele
              </a>
            </div>
            <p className="text-xs text-tf-suave">A senha provisória só aparece aqui. Copie antes de fechar.</p>
          </div>
        )}
      </Modal>
      {aviso.elemento}
    </section>
  )
}
