'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { linkWhats } from '@/lib/bm2/disparos'
import { telefoneBonito } from '@/lib/bm2/contatos'
import type { Envio, Situacao } from '@/lib/bm2/disparosServidor'
import { marcar, apagarFila } from '../acoes'

const ROTULO: Record<Situacao, string> = { pendente: 'Falta', enviado: 'Mandada', pulado: 'Pulada', sair: 'Saiu' }
const COR: Record<Situacao, string> = {
  pendente: 'text-b2-suave ring-b2-borda',
  enviado: 'text-b2-bom-texto ring-b2-bom/40',
  pulado: 'text-b2-fraco ring-b2-borda',
  sair: 'text-b2-alerta-texto ring-b2-alerta/40',
}
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : '')

export default function Fila(p: { id: string; titulo: string; criadoEm: string; envios: Envio[] }) {
  const router = useRouter()
  const [envios, setEnvios] = useState(p.envios)
  const [atualId, setAtualId] = useState<string | null>(() => p.envios.find((e) => e.situacao === 'pendente')?.id ?? null)
  const [confirmaSair, setConfirmaSair] = useState(false)
  const [confirmaApagar, setConfirmaApagar] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [, iniciar] = useTransition()

  const mandadas = envios.filter((e) => e.situacao === 'enviado').length
  const faltam = envios.filter((e) => e.situacao === 'pendente').length
  const atual = useMemo(() => envios.find((e) => e.id === atualId) ?? null, [envios, atualId])
  const pos = atual ? envios.findIndex((e) => e.id === atual.id) + 1 : 0

  function proximo(depoisDe: string, lista: Envio[]) {
    const i = lista.findIndex((e) => e.id === depoisDe)
    const seguinte = [...lista.slice(i + 1), ...lista.slice(0, i)].find((e) => e.situacao === 'pendente')
    setAtualId(seguinte?.id ?? null)
  }

  function mudar(e: Envio, situacao: Situacao, avancar = true) {
    setErro(null)
    setConfirmaSair(false)
    setCopiado(false)
    const antes = envios
    const novo = envios.map((x) => (x.id === e.id ? { ...x, situacao, enviadoEm: situacao === 'enviado' ? new Date().toISOString() : situacao === 'pendente' ? null : x.enviadoEm } : x))
    setEnvios(novo)
    if (avancar) setTimeout(() => proximo(e.id, novo), 250)
    iniciar(async () => {
      const r = await marcar(e.id, situacao)
      if (!r.ok) {
        setEnvios(antes)
        setErro('Não deu para salvar. Confira a internet e toque de novo.')
      }
    })
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
    } catch {
      setCopiado(false)
    }
  }

  return (
    <main className="b2-entra">
      <Cabecalho titulo={p.titulo} subtitulo={`${mandadas} de ${envios.length} mandadas`} voltar="/v2/clientes/mensagens" />
      <div className="space-y-4 px-4 b2-leitura">
        <div className="h-2 overflow-hidden rounded-full bg-b2-sup2" role="progressbar" aria-valuemin={0} aria-valuemax={envios.length} aria-valuenow={mandadas}>
          <div className="b2-metal-fundo h-full rounded-full transition-all" style={{ width: `${envios.length ? (100 * (envios.length - faltam)) / envios.length : 0}%` }} />
        </div>

        {atual && atual.telefone ? (
          <section className="b2-cartao p-4">
            <p className="text-[12px] font-semibold text-b2-suave">{pos} de {envios.length}{atual.situacao !== 'pendente' ? ` · ${ROTULO[atual.situacao].toLowerCase()}` : ''}</p>
            <h2 className="b2-titulo mt-1 text-[22px] font-bold leading-tight">{atual.nome}</h2>
            <p className="b2-num text-[14px] text-b2-suave">{telefoneBonito(atual.telefone)}</p>
            <p className="mt-3 whitespace-pre-line rounded-2xl rounded-tl-sm bg-b2-sup2 p-3 text-[15px] leading-snug ring-1 ring-b2-borda">{atual.texto}</p>
            <a
              href={linkWhats(atual.telefone, atual.texto)}
              target="_blank"
              rel="noopener noreferrer"
              className="b2-botao mt-4 w-full"
              onClick={() => mudar(atual, 'enviado')}
            >
              <Icone nome="enviar" tamanho={18} />
              Abrir no WhatsApp
            </a>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className="b2-botao-2" onClick={() => mudar(atual, 'pulado')}>Pular</button>
              <button type="button" className="b2-botao-2" onClick={() => void copiar(atual.texto)}>
                <Icone nome="copiar" tamanho={16} /> {copiado ? 'Copiado' : 'Copiar texto'}
              </button>
            </div>
            {confirmaSair ? (
              <div className="mt-3 rounded-xl bg-b2-sup2 p-3">
                <p className="text-[13px]">{atual.nome.split(' ')[0]} pediu para não receber mais? Sai desta fila e de todas as próximas.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="b2-botao-2 flex-1 !text-b2-alerta-texto" onClick={() => mudar(atual, 'sair')}>Sim, tirar</button>
                  <button type="button" className="b2-botao-2 flex-1" onClick={() => setConfirmaSair(false)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <button type="button" className="mt-3 text-[13px] font-semibold text-b2-alerta-texto underline-offset-2 hover:underline" onClick={() => setConfirmaSair(true)}>
                Pediu para sair
              </button>
            )}
            <p className="mt-3 text-[12px] text-b2-fraco">Ao tocar em Abrir no WhatsApp, a conversa abre com o texto pronto e o cliente fica marcado como mandado. Mande e volte aqui para o próximo.</p>
          </section>
        ) : (
          <section className="b2-cartao p-5 text-center">
            <Icone nome="ok" tamanho={30} className="mx-auto text-b2-bom-texto" />
            <h2 className="b2-titulo mt-2 text-[19px] font-bold">{faltam === 0 ? 'Fila terminada' : 'Escolha um cliente na lista'}</h2>
            <p className="mt-1 text-[14px] text-b2-suave">
              {mandadas} {mandadas === 1 ? 'mensagem mandada' : 'mensagens mandadas'}. Daqui a alguns dias, suba o relatório do sistema em Clientes e veja quem voltou.
            </p>
            <button type="button" className="b2-botao-2 mt-4 w-full" onClick={() => router.push('/v2/clientes/mensagens')}>Voltar para as mensagens</button>
          </section>
        )}

        {erro && <p className="text-[13px] text-b2-alerta-texto">{erro}</p>}

        <section className="b2-cartao p-4">
          <h2 className="b2-titulo text-[17px] font-bold">Todos da fila</h2>
          <p className="mt-0.5 text-[12px] text-b2-fraco">Toque em um cliente para abrir de novo (para mandar quem você pulou, por exemplo).</p>
          <ul className="mt-2 divide-y divide-b2-borda">
            {envios.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => { setAtualId(e.id); setConfirmaSair(false); setCopiado(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                  className={`flex w-full items-center justify-between gap-3 py-2.5 text-left ${e.id === atualId ? 'text-b2-ouro-texto' : ''}`}
                >
                  <span className="min-w-0 truncate text-[14px] font-semibold">{e.nome}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${COR[e.situacao]}`}>
                    {ROTULO[e.situacao]}{e.situacao === 'enviado' && e.enviadoEm ? ` ${hora(e.enviadoEm)}` : ''}
                  </span>
                </button>
                {e.id === atualId && e.situacao !== 'pendente' && e.situacao !== 'sair' && (
                  <button type="button" className="mb-2 text-[12px] font-semibold text-b2-suave underline" onClick={() => mudar(e, 'pendente', false)}>
                    Voltar para a fila
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="px-1 pb-2">
          {confirmaApagar ? (
            <div className="rounded-xl bg-b2-sup2 p-3">
              <p className="text-[13px]">Apagar esta fila? Quem já recebeu volta a poder entrar em outras listas.</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="b2-botao-2 flex-1 !text-b2-alerta-texto"
                  onClick={() => iniciar(async () => { await apagarFila(p.id); router.push('/v2/clientes/mensagens') })}
                >
                  Apagar
                </button>
                <button type="button" className="b2-botao-2 flex-1" onClick={() => setConfirmaApagar(false)}>Cancelar</button>
              </div>
            </div>
          ) : (
            <button type="button" className="text-[13px] font-semibold text-b2-alerta-texto underline-offset-2 hover:underline" onClick={() => setConfirmaApagar(true)}>
              Apagar esta fila
            </button>
          )}
        </section>
      </div>
    </main>
  )
}
