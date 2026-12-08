'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { IconeApp } from '@/components/apps/IconeApp'
import { NOME, PERGUNTAS, textoParaVenda } from '@/lib/depoimentos/regras'
import { linkWhats } from '@/lib/centralVendas/pessoas'
import type { LinhaDepoimento } from '@/lib/depoimentos/servidor'
import { escolherDepoimentoAcao, notaDepoimentoAcao, reabrirDepoimentoAcao, recusarDepoimentoAcao } from './acoes'

const BOTAO = 'rounded-lg border border-fire-borda bg-fire-painel2 px-3 py-2 text-xs font-semibold text-fire-texto transition hover:border-fire-marca/50 disabled:opacity-50'
const BOTAO_MARCA = 'rounded-lg border border-fire-marca/60 bg-fire-marca/20 px-3 py-2 text-xs font-bold text-fire-texto transition hover:bg-fire-marca/30 disabled:opacity-50'
const BOTAO_PERIGO = 'rounded-lg px-3 py-2 text-xs font-semibold text-fire-vermelho/90 transition hover:bg-fire-vermelho/10 disabled:opacity-50'

const dataBR = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
const corForca = (n: number) => (n >= 75 ? 'border-fire-verde/50 text-fire-verde' : n >= 45 ? 'border-amber-300/50 text-amber-300' : 'border-fire-vermelho/50 text-fire-vermelho')

const RESPOSTA: Record<string, string> = { antes: 'Antes', duvida: 'A dúvida', como_usa: 'No dia a dia', resultado: 'Resultado', recomenda: 'Indica para' }

export default function DepoimentoCartao({ d, vagasCheias }: { d: LinhaDepoimento; vagasCheias: boolean }) {
  const router = useRouter()
  const [pendente, comecar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [nota, setNota] = useState(d.obs_admin ?? '')
  const zapGanhou = linkWhats(
    d.whatsapp,
    `Oi, ${d.nome.split(' ')[0]}! O seu depoimento foi escolhido entre os 10 melhores 🎉 Já liberamos 1 ano de ${NOME[d.premio_app]} na sua conta, com o mesmo login. Muito obrigado por contar a sua história!`
  )

  function rodar(f: () => Promise<{ ok: true; aviso?: string } | { ok: false; erro: string }>, okTexto: string) {
    setMsg(null)
    comecar(async () => {
      const r = await f()
      setMsg(r.ok ? { ok: true, texto: r.aviso ?? okTexto } : { ok: false, texto: r.erro })
      router.refresh()
    })
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoParaVenda(d))
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2000)
    } catch {
      setMsg({ ok: false, texto: 'Não consegui copiar. Selecione o texto e copie à mão.' })
    }
  }

  return (
    <article className={`fire-painel p-4 sm:p-5 ${d.status === 'escolhido' ? 'border-fire-verde/40' : ''}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold text-fire-texto">
            {d.nome} <span className="font-normal text-fire-suave">· {d.cargo}</span>
          </p>
          <p className="text-sm text-fire-suave">
            {d.barbearia} · {d.cidade}
            {d.equipe ? ` · ${d.equipe} barbeiro${d.equipe === 1 ? '' : 's'}` : ''} · usa há {d.tempo_de_uso.toLowerCase()}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {d.sobre.map((a) => (
              <span key={a} className="inline-flex items-center gap-1 rounded-md border border-fire-borda bg-fire-painel2 py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-fire-texto">
                <IconeApp app={a} tamanho={18} />
                {NOME[a]}
              </span>
            ))}
            {d.topa_video && <span className="rounded-md border border-fire-marca/40 px-2 py-0.5 text-[11px] font-semibold text-fire-marca-clara">topa vídeo</span>}
            <span className="text-[11px] text-fire-suave">enviado {dataBR(d.criado_em)} · pelo {NOME[d.app_origem]}</span>
          </div>
        </div>
        <span className={`shrink-0 rounded-lg border px-2.5 py-1 text-sm font-bold tabular-nums ${corForca(d.forca)}`} title="Força do depoimento (medidor automático)">
          força {d.forca}
        </span>
      </header>

      <dl className="mt-4 space-y-3">
        {PERGUNTAS.map((p) => (
          <div key={p.campo}>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fire-suave">{RESPOSTA[p.campo]}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-fire-texto">{d[p.campo]}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-fire-borda bg-fire-painel2/60 p-3 text-sm">
        <IconeApp app={d.premio_app} tamanho={28} />
        <span className="text-fire-texto">
          Quer <strong>1 ano de {NOME[d.premio_app]}</strong>
        </span>
        <span className="ml-auto flex flex-wrap gap-3 text-xs">
          <a href={linkWhats(d.whatsapp, `Oi, ${d.nome.split(' ')[0]}! Aqui é da Demôi, sobre o seu depoimento.`)} target="_blank" rel="noreferrer" className="font-semibold text-fire-marca-clara hover:underline">
            WhatsApp
          </a>
          {d.instagram && (
            <a href={`https://instagram.com/${d.instagram}`} target="_blank" rel="noreferrer" className="font-semibold text-fire-marca-clara hover:underline">
              @{d.instagram}
            </a>
          )}
        </span>
      </div>

      <label className="mt-3 block">
        <span className="sr-only">Anotação</span>
        <input
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          onBlur={() => nota !== (d.obs_admin ?? '') && rodar(() => notaDepoimentoAcao(d.id, nota), 'Anotação salva.')}
          maxLength={500}
          placeholder="Anotação (só você vê)"
          className="w-full rounded-lg border border-fire-borda bg-fire-painel2 px-3 py-2 text-sm text-fire-texto outline-none placeholder:text-fire-suave/70 focus:border-fire-marca/60"
        />
      </label>

      <footer className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={copiar} className={BOTAO}>
          {copiado ? 'Copiado ✓' : 'Copiar para usar na venda'}
        </button>
        {d.status === 'enviado' && (
          <>
            <button
              type="button"
              disabled={pendente || vagasCheias}
              onClick={() => {
                if (window.confirm(`Escolher o depoimento de ${d.nome} e liberar 1 ano de ${NOME[d.premio_app]} agora?`)) rodar(() => escolherDepoimentoAcao(d.id), `Escolhido! 1 ano de ${NOME[d.premio_app]} liberado.`)
              }}
              className={BOTAO_MARCA}
              title={vagasCheias ? 'As 10 vagas já estão preenchidas' : undefined}
            >
              {pendente ? 'Liberando…' : `Escolher e liberar ${NOME[d.premio_app]}`}
            </button>
            <button type="button" disabled={pendente} onClick={() => rodar(() => recusarDepoimentoAcao(d.id), 'Marcado como não escolhido.')} className={BOTAO_PERIGO}>
              Não escolher
            </button>
          </>
        )}
        {d.status === 'escolhido' && (
          <>
            <span className="text-xs font-semibold text-fire-verde">✓ Escolhido{d.premiado_em ? ` em ${dataBR(d.premiado_em)}` : ''} · prêmio liberado</span>
            <a href={zapGanhou} target="_blank" rel="noreferrer" className={BOTAO_MARCA}>
              Avisar no WhatsApp
            </a>
          </>
        )}
        {d.status === 'recusado' && (
          <button type="button" disabled={pendente} onClick={() => rodar(() => reabrirDepoimentoAcao(d.id), 'Voltou para avaliar.')} className={BOTAO}>
            Voltar para avaliar
          </button>
        )}
      </footer>
      {msg && <p className={`mt-2 text-sm font-semibold ${msg.ok ? 'text-fire-verde' : 'text-fire-vermelho'}`}>{msg.texto}</p>}
    </article>
  )
}
