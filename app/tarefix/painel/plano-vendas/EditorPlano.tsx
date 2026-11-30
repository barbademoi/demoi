'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChipsDias, Erro, Interruptor, Modal, resumoDias, useAcao } from '@/components/tarefix/ui'
import { valeHoje, type ConfigPlano, type ItemPlano } from '@/lib/tarefix/planoVendasRegras'
import { anoMesDe } from '@/lib/tarefix/datas'
import { excluirItemPlano, salvarItemPlano, salvarLembretePlano, type DadosItem } from './acoes'

type Props = {
  colaborador: { id: string; nome: string }
  itens: ItemPlano[]
  config: ConfigPlano
  registros: { item_id: string; data: string }[]
  hoje: string
}

const novo = (): DadosItem => ({ titulo: '', dica: '', tipo: 'dia', dias_semana: [], meta_mes: 3, ativo: true })

export function EditorPlano({ colaborador, itens, config, registros, hoje }: Props) {
  const router = useRouter()
  const [editando, setEditando] = useState<DadosItem | null>(null)
  const primeiro = colaborador.nome.split(' ')[0]
  const mes = anoMesDe(hoje)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes)
  const contar = (id: string, soHoje = false) => doMes.filter((r) => r.item_id === id && (!soHoje || r.data === hoje)).length
  const doDia = itens.filter((i) => i.tipo === 'dia')
  const doMesItens = itens.filter((i) => i.tipo === 'mes')

  const linha = (i: ItemPlano) => {
    const hojeVale = valeHoje(i, hoje)
    const n = contar(i.id)
    const nHoje = contar(i.id, true)
    return (
      <li key={i.id} className={`flex items-start gap-3 px-4 py-3 ${i.ativo ? '' : 'opacity-50'}`}>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{i.titulo}</p>
          {i.dica && <p className="text-sm text-tf-suave">“{i.dica}”</p>}
          <p className="mt-1 text-sm text-tf-suave">
            {i.tipo === 'dia' ? (
              <>
                {i.dias_semana.length ? resumoDias(i.dias_semana) : 'Todos os dias'} · {hojeVale ? (nHoje ? '✓ vendeu hoje' : 'hoje: ainda não') : 'não é hoje'} · {n} no mês
              </>
            ) : (
              <>
                Meta do mês: <b className={n >= (i.meta_mes ?? 1) ? 'text-[#0E7A3B]' : ''}>{n} de {i.meta_mes}</b>
                {n >= (i.meta_mes ?? 1) && ' 🏆'}
              </>
            )}
            {!i.ativo && ' · pausado'}
          </p>
        </div>
        <button
          type="button"
          className="tf-botao2 !min-h-[40px] shrink-0 !px-3 text-sm"
          onClick={() => setEditando({ id: i.id, titulo: i.titulo, dica: i.dica ?? '', tipo: i.tipo, dias_semana: i.dias_semana, meta_mes: i.meta_mes, ativo: i.ativo })}
        >
          Editar
        </button>
      </li>
    )
  }

  return (
    <div className="space-y-5">
      <section className="tf-cartao overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
          <div>
            <h2 className="text-lg font-extrabold">Serviços do dia</h2>
            <p className="text-sm text-tf-suave">Aparecem nos dias escolhidos. Ex.: combos no começo da semana.</p>
          </div>
        </div>
        {doDia.length ? <ul className="divide-y divide-tf-borda">{doDia.map(linha)}</ul> : <p className="px-4 pb-4 text-sm text-tf-suave">Nenhum ainda.</p>}
      </section>

      <section className="tf-cartao overflow-hidden">
        <div className="px-4 pb-2 pt-4">
          <h2 className="text-lg font-extrabold">Metas do mês</h2>
          <p className="text-sm text-tf-suave">Ex.: vender 3 hidratações no mês. Aparece todo dia até bater, depois some.</p>
        </div>
        {doMesItens.length ? <ul className="divide-y divide-tf-borda">{doMesItens.map(linha)}</ul> : <p className="px-4 pb-4 text-sm text-tf-suave">Nenhuma ainda.</p>}
      </section>

      <button type="button" className="tf-botao w-full" onClick={() => setEditando(novo())}>
        + Adicionar serviço ao plano de {primeiro}
      </button>

      <Lembrete colaboradorId={colaborador.id} primeiro={primeiro} inicial={config} temItens={itens.length > 0} />

      {editando && (
        <EditorItem
          colaboradorId={colaborador.id}
          inicial={editando}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function EditorItem({ colaboradorId, inicial, aoFechar, aoSalvar }: { colaboradorId: string; inicial: DadosItem; aoFechar: () => void; aoSalvar: () => void }) {
  const [d, setD] = useState(inicial)
  const acao = useAcao()
  return (
    <Modal aberto aoFechar={() => !acao.pendente && aoFechar()} titulo={d.id ? 'Editar serviço' : 'Novo serviço no plano'}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          acao.rodar(() => salvarItemPlano(colaboradorId, d), aoSalvar)
        }}
      >
        <div>
          <label className="tf-rotulo" htmlFor="pv-titulo">Serviço para oferecer</label>
          <input id="pv-titulo" className="tf-campo" autoFocus maxLength={120} value={d.titulo} onChange={(e) => setD({ ...d, titulo: e.target.value })} placeholder="Ex.: Hidratação, Sobrancelha, Combo corte + barba" />
        </div>
        <div>
          <label className="tf-rotulo" htmlFor="pv-dica">Como oferecer (opcional)</label>
          <textarea id="pv-dica" className="tf-campo min-h-[72px] py-3" maxLength={240} value={d.dica} onChange={(e) => setD({ ...d, dica: e.target.value })} placeholder="Ex.: Seu cabelo está ressecado, quer fazer uma hidratação rapidinha hoje?" />
          <p className="mt-1 text-sm text-tf-suave">Aparece no lembrete do celular.</p>
        </div>
        <div className="space-y-3">
          <span className="tf-rotulo">Tipo</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['dia', 'Do dia', 'Vender nos dias escolhidos'],
                ['mes', 'Meta do mês', 'Vender X no mês'],
              ] as const
            ).map(([v, t, s]) => (
              <button
                key={v}
                type="button"
                aria-pressed={d.tipo === v}
                onClick={() => setD({ ...d, tipo: v })}
                className={`rounded-2xl border p-3 text-left ${d.tipo === v ? 'border-tf-marca bg-tf-marca-clara' : 'border-tf-borda'}`}
              >
                <span className="block text-sm font-extrabold">{t}</span>
                <span className="block text-xs text-tf-suave">{s}</span>
              </button>
            ))}
          </div>
          {d.tipo === 'dia' ? (
            <div>
              <span className="tf-rotulo">Em quais dias (nenhum marcado = todos)</span>
              <ChipsDias valor={d.dias_semana} aoMudar={(v) => setD({ ...d, dias_semana: v })} />
            </div>
          ) : (
            <div>
              <label className="tf-rotulo" htmlFor="pv-meta">Quantas vendas no mês</label>
              <input id="pv-meta" type="number" min={1} max={999} inputMode="numeric" className="tf-campo max-w-[140px]" value={d.meta_mes ?? ''} onChange={(e) => setD({ ...d, meta_mes: e.target.value ? Number(e.target.value) : null })} />
            </div>
          )}
        </div>
        {d.id && <Interruptor rotulo="Ativo" descricao={d.ativo ? 'Aparece para ele e entra nos lembretes.' : 'Pausado: não aparece nem lembra.'} ligado={d.ativo} aoMudar={(v) => setD({ ...d, ativo: v })} />}
        <Erro texto={acao.erro} />
        <button type="submit" className="tf-botao w-full" disabled={acao.pendente}>
          {acao.pendente ? 'Salvando…' : 'Salvar'}
        </button>
        {d.id && (
          <button
            type="button"
            className="w-full text-sm font-bold text-tf-suave"
            disabled={acao.pendente}
            onClick={() => confirm('Excluir este serviço do plano? As vendas registradas dele também somem.') && acao.rodar(() => excluirItemPlano(colaboradorId, d.id!), aoSalvar)}
          >
            Excluir do plano
          </button>
        )}
      </form>
    </Modal>
  )
}

function Lembrete({ colaboradorId, primeiro, inicial, temItens }: { colaboradorId: string; primeiro: string; inicial: ConfigPlano; temItens: boolean }) {
  const [c, setC] = useState({ lembrete_ativo: inicial.lembrete_ativo, hora_inicio: inicial.hora_inicio, hora_fim: inicial.hora_fim, dias_semana: inicial.dias_semana })
  const [salvo, setSalvo] = useState(false)
  const acao = useAcao()
  return (
    <section className="tf-cartao space-y-4 p-4">
      <div>
        <h2 className="text-lg font-extrabold">🔔 Lembrete de hora em hora</h2>
        <p className="text-sm text-tf-suave">
          Toda hora, o celular de {primeiro} lembra de oferecer um serviço que ainda falta vender (vai alternando). Precisa que ele tenha ativado as notificações na tela dele.
        </p>
      </div>
      <Interruptor rotulo="Lembrete ligado" descricao={c.lembrete_ativo ? 'Lembra de hora em hora, no horário abaixo.' : 'Desligado.'} ligado={c.lembrete_ativo} aoMudar={(v) => setC({ ...c, lembrete_ativo: v })} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="tf-rotulo" htmlFor="pv-ini">Das</label>
          <input id="pv-ini" type="time" className="tf-campo" value={c.hora_inicio} onChange={(e) => setC({ ...c, hora_inicio: e.target.value })} />
        </div>
        <div>
          <label className="tf-rotulo" htmlFor="pv-fim">Até</label>
          <input id="pv-fim" type="time" className="tf-campo" value={c.hora_fim} onChange={(e) => setC({ ...c, hora_fim: e.target.value })} />
        </div>
      </div>
      <div>
        <span className="tf-rotulo">Dias</span>
        <ChipsDias valor={c.dias_semana} aoMudar={(v) => setC({ ...c, dias_semana: v })} />
      </div>
      <Erro texto={acao.erro} />
      <button
        type="button"
        className="tf-botao2 w-full"
        disabled={acao.pendente || !temItens}
        onClick={() => acao.rodar(() => salvarLembretePlano(colaboradorId, c), () => setSalvo(true))}
      >
        {acao.pendente ? 'Salvando…' : salvo ? 'Lembrete salvo ✓' : temItens ? 'Salvar lembrete' : 'Adicione um serviço primeiro'}
      </button>
    </section>
  )
}
