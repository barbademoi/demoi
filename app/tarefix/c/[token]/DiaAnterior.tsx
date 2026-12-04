'use client'

import { useRef, useState } from 'react'
import type { DiaPassado, EstadoHoje, TarefaTela } from '@/lib/tarefix/estadoHoje'
import { dataCurta, somarDias } from '@/lib/tarefix/datas'
import { foraDoHorario, marcadaDepois, quandoMarcou } from '@/lib/tarefix/prazo'
import { AUTOAVALIACAO, rotuloAutoavaliacao } from '@/lib/tarefix/continuas'
import { detalhePlacar } from '@/lib/tarefix/placarTexto'
import { Termometro } from '@/components/tarefix/Termometro'
import { Erro, Modal } from '@/components/tarefix/ui'
import { desmarcarDiaAnterior, marcarDiaAnterior } from './acoes'

type Props = {
  token: string
  dia: DiaPassado
  hoje: string
  fechamento: string
  enviarFoto: (arquivo: File) => Promise<string>
  aoMudar: (dia: DiaPassado, estado?: EstadoHoje) => void
}

type Resposta = Awaited<ReturnType<typeof marcarDiaAnterior>>

/**
 * Um dia que já passou. Dá para marcar o que ficou sem check (conta no
 * resultado daquele dia e quem cuida da equipe vê "marcada depois") até o
 * dono fechar o mês.
 */
export function DiaAnterior({ token, dia, hoje, fechamento, enviarFoto, aoMudar }: Props) {
  const [foto, setFoto] = useState<string | null>(null)
  const [marcando, setMarcando] = useState<{ tarefa: TarefaTela; nota: number } | null>(null)
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const daFoto = useRef<{ id: string; nota?: number } | null>(null)

  if (dia.folga) return <div className="tf-cartao mt-5 px-5 py-8 text-center text-tf-suave">Foi dia de folga.</div>
  if (dia.tarefas.length === 0) return <div className="tf-cartao mt-5 px-5 py-8 text-center text-tf-suave">Nenhuma tarefa neste dia.</div>

  const podeMarcar = dia.travado === null
  const nomeDia = dia.data === somarDias(hoje, -1) ? 'ontem' : `no dia ${dataCurta(dia.data)}`
  const feitas = dia.tarefas.filter((t) => t.status === 'feita').length
  const faltam = dia.tarefas.length - feitas

  async function aplicar(p: Promise<Resposta>) {
    try {
      const r = await p
      if (r.ok) aoMudar(r.dia, r.estado)
      else {
        if (r.dia) aoMudar(r.dia)
        setErro(r.erro)
      }
    } catch {
      setErro('Sem conexão. Confira a internet e tente de novo.')
    }
  }

  function tocar(t: TarefaTela) {
    if (ocupada || !podeMarcar) return
    setErro(null)
    if (t.status === 'feita') {
      if (!marcadaDepois(t, dia.data)) return
      if (!confirm(`Desfazer o check de "${t.titulo}"?${t.foto_url ? ' A foto enviada será apagada.' : ''}`)) return
      setOcupada(t.id)
      aplicar(desmarcarDiaAnterior(token, t.id)).finally(() => setOcupada(null))
      return
    }
    setMarcando({ tarefa: t, nota: 4 })
  }

  async function confirmar() {
    if (!marcando) return
    const { tarefa: t, nota } = marcando
    setMarcando(null)
    if (t.exige_foto) {
      daFoto.current = { id: t.id, nota: t.continua ? nota : undefined }
      camera.current?.click()
      return
    }
    setOcupada(t.id)
    await aplicar(marcarDiaAnterior(token, t.id, undefined, t.continua ? nota : undefined)).finally(() => setOcupada(null))
  }

  async function fotoEscolhida(arquivo: File) {
    const pendente = daFoto.current
    daFoto.current = null
    if (!pendente) return
    setOcupada(pendente.id)
    setErro(null)
    try {
      const caminho = await enviarFoto(arquivo)
      await aplicar(marcarDiaAnterior(token, pendente.id, caminho, pendente.nota))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui enviar a foto.')
    } finally {
      setOcupada(null)
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <p className="text-2xl font-extrabold leading-tight tracking-tight">
        {feitas === dia.tarefas.length ? 'Dia 100%. Mandou bem!' : `Você fez ${feitas} de ${dia.tarefas.length} tarefas.`}
      </p>
      <section className="tf-cartao p-5">
        <Termometro rotulo="Resultado do dia" percentual={dia.dia?.percentual ?? null} detalhe={detalhePlacar(dia.dia, '')} grande />
      </section>

      {podeMarcar && faltam > 0 && (
        <p className="rounded-2xl bg-tf-marca-clara px-4 py-3 text-sm font-bold text-tf-marca-texto">
          Esqueceu de marcar alguma? Toque nela para marcar agora. Conta no resultado do dia, e quem cuida da equipe vê que foi marcada depois.
        </p>
      )}
      {erro && <Erro texto={erro} />}

      <ul className="tf-cartao divide-y divide-tf-borda">
        {[...dia.tarefas.filter((t) => t.continua), ...dia.tarefas.filter((t) => !t.continua)].map((t) => {
          const feita = t.status === 'feita'
          const reprovada = t.status === 'reprovada'
          const depois = feita && marcadaDepois(t, dia.data)
          const tocavel = podeMarcar && (!feita || depois)
          const conteudo = (
            <>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  feita ? 'bg-tf-marca text-white' : reprovada ? 'bg-tf-texto text-tf-fundo' : 'border-2 border-tf-borda'
                } ${ocupada === t.id ? 'animate-pulse' : ''}`}
                aria-hidden
              >
                {feita && (
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
                {reprovada && <span className="text-sm font-extrabold">!</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block font-bold ${feita ? '' : 'text-tf-suave'}`}>{t.titulo}</span>
                <span className="block text-sm text-tf-suave">
                  {t.continua && 'O dia todo · '}
                  {feita && t.feita_em
                    ? depois
                      ? `marcada depois, ${quandoMarcou(t.feita_em, dia.data)}`
                      : `feita ${quandoMarcou(t.feita_em, dia.data)}${foraDoHorario(t, dia.data, fechamento) ? ' · fora do horário' : ''}`
                    : reprovada
                      ? `voltou: “${t.motivo_reprovacao ?? ''}”`
                      : 'não foi feita'}
                  {feita && rotuloAutoavaliacao(t.autoavaliacao) && ` · você: ${rotuloAutoavaliacao(t.autoavaliacao)}`}
                  {tocavel && !feita && <b className="text-tf-marca-texto"> · toque para marcar</b>}
                </span>
                {t.observacao && <span className="block text-sm italic text-tf-texto">Obs.: {t.observacao}</span>}
              </span>
            </>
          )
          return (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              {tocavel ? (
                <button
                  type="button"
                  onClick={() => tocar(t)}
                  disabled={ocupada !== null}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  aria-label={feita ? `${t.titulo}: desfazer o check` : `${t.titulo}: marcar como feita`}
                >
                  {conteudo}
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-3" aria-label={feita ? 'feita' : reprovada ? 'reprovada' : 'não feita'}>
                  {conteudo}
                </div>
              )}
              {t.foto_url && (
                <button type="button" onClick={() => setFoto(t.foto_url)} className="shrink-0" aria-label="Ver foto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={t.foto_url} alt="" className="h-12 w-12 rounded-lg object-cover" />
                </button>
              )}
            </li>
          )
        })}
      </ul>

      {dia.extras.length > 0 && (
        <section className="tf-cartao p-4">
          <p className="mb-2 font-bold">Extras</p>
          <ul className="space-y-2">
            {dia.extras.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 flex-1">{x.descricao}</span>
                <span className="shrink-0 rounded-full bg-tf-marca-clara px-3 py-1 text-xs font-bold text-tf-marca-texto">
                  {x.status === 'pendente' ? 'Aguardando' : x.status === 'aprovada' ? 'Aprovada' : 'Não aprovada'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dia.travado && <p className="text-center text-sm text-tf-suave">{dia.travado}</p>}

      {/* Câmera (abre direto no celular) */}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) fotoEscolhida(f)
          else daFoto.current = null
        }}
      />

      <Modal aberto={marcando !== null} aoFechar={() => setMarcando(null)} titulo={marcando?.tarefa.titulo ?? ''}>
        {marcando && (
          <div className="space-y-5">
            <p>
              Marcar como feita <b>{nomeDia}</b>? Conta no resultado do dia e fica registrada como <b>marcada depois</b>: quem cuida da equipe vai ver.
            </p>
            {marcando.tarefa.continua && (
              <div>
                <p className="mb-3 text-tf-suave">Como foi o dia nesta tarefa?</p>
                <p className="mb-3 text-center text-2xl font-extrabold text-tf-marca-texto">{rotuloAutoavaliacao(marcando.nota)}</p>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={marcando.nota}
                  onChange={(e) => setMarcando({ ...marcando, nota: Number(e.target.value) })}
                  className="h-10 w-full cursor-pointer accent-[#5B3DF5]"
                  aria-label="Autoavaliação"
                  aria-valuetext={rotuloAutoavaliacao(marcando.nota) ?? undefined}
                />
                <div className="mt-1 flex justify-between text-xs font-bold text-tf-suave">
                  {AUTOAVALIACAO.map((a) => (
                    <span key={a.valor} className={a.valor === marcando.nota ? 'text-tf-marca-texto' : ''}>
                      {a.rotulo}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <button type="button" className="tf-botao w-full" onClick={confirmar}>
              {marcando.tarefa.exige_foto ? 'Tirar a foto e marcar' : 'Marcar como feita'}
            </button>
            <button type="button" className="tf-botao2 w-full" onClick={() => setMarcando(null)}>
              Cancelar
            </button>
          </div>
        )}
      </Modal>

      <Modal aberto={foto !== null} aoFechar={() => setFoto(null)} titulo="Foto enviada">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {foto && <img src={foto} alt="Foto da tarefa" className="w-full rounded-2xl" />}
      </Modal>
    </div>
  )
}
