'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ChipsDias, Erro, Interruptor, Modal, useAcao } from '@/components/tarefix/ui'
import { diasDeTrabalho, nivelEquivalente, nivelPorId, precoDe, valorDe, valorDoPlano, type Clube, type ConfigPlano, type Contexto, type ItemPlano } from '@/lib/tarefix/planoVendasRegras'
import { comissaoDoCatalogo, type ItemCatalogo } from '@/lib/tarefix/catalogoRegras'
import { Roteiro } from './Roteiro'
import { anoMesDe } from '@/lib/tarefix/datas'
import { excluirItemPlano, montarPlanoDoCatalogo, salvarItemPlano, salvarLembretePlano, salvarMetasPlano, salvarSemBonus, tirarDasVendas, voltarParaVendas, type DadosItem } from './acoes'

type Props = {
  colaborador: { id: string; nome: string; sem_bonus?: boolean }
  itens: ItemPlano[]
  config: ConfigPlano
  registros: { item_id: string; data: string }[]
  hoje: string
  /** Itens ativos do catálogo da barbearia. */
  catalogo: ItemCatalogo[]
  /** Clube de assinatura da barbearia (null = ainda não respondeu). */
  clube: Clube | null
  /** A barbearia também usa o Tarefix (tarefas)? Só Extrafix: sem o bônus das tarefas. */
  comTarefas: boolean
}

const novo = (): DadosItem => ({ catalogo_id: null, titulo: '', dica: '', tipo: 'mes', dias_semana: [], meta_mes: 3, ativo: true, comissao: null, rapido: false })
const reais2 = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export function EditorPlano({ colaborador, itens, config, registros, hoje, catalogo, clube, comTarefas }: Props) {
  const router = useRouter()
  const [editando, setEditando] = useState<DadosItem | null>(null)
  const montar = useAcao()
  const primeiro = colaborador.nome.split(' ')[0]
  const mes = anoMesDe(hoje)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes)
  const contar = (id: string) => doMes.filter((r) => r.item_id === id).length

  const linha = (i: ItemPlano) => {
    const n = contar(i.id)
    return (
      <li key={i.id} className={`flex items-start gap-3 px-4 py-3 ${i.ativo ? '' : 'opacity-50'}`}>
        <div className="min-w-0 flex-1">
          <p className="font-bold">
            {i.titulo}
            {i.natureza === 'produto' && <span className="ml-2 rounded-full bg-tf-fundo px-2 py-0.5 align-middle text-xs font-bold text-tf-suave">produto</span>}
          </p>
          <p className="mt-1 text-sm text-tf-suave">
            Meta do mês: <b className={n >= (i.meta_mes ?? 1) ? 'text-[#0E7A3B]' : ''}>{n} de {i.meta_mes ?? 1}</b>
            {n >= (i.meta_mes ?? 1) && ' 🏆'}
            {precoDe(i) !== null && ` · ${reais2(precoDe(i)!)}`}
            {!!valorDe(i) && ` · barbeiro ganha ${reais2(valorDe(i))}`}
            {i.rapido && ' · ⚡ na hora'}
            {!i.ativo && ' · pausado'}
          </p>
        </div>
        <button
          type="button"
          className="tf-botao2 !min-h-[40px] shrink-0 !px-3 text-sm"
          onClick={() => setEditando({ id: i.id, catalogo_id: i.catalogo_id ?? null, titulo: i.titulo, dica: i.dica ?? '', tipo: 'mes', dias_semana: [], meta_mes: i.meta_mes ?? 1, ativo: i.ativo, comissao: null, rapido: Boolean(i.rapido) })}
        >
          Editar
        </button>
      </li>
    )
  }

  const foraDasVendas = itens.length > 0 && itens.every((i) => !i.ativo)
  // itens ativos do catálogo que ainda não estão no plano dele (o barbeiro não vê na tela)
  const foraDoPlano = itens.length > 0 && !foraDasVendas ? catalogo.filter((c) => !itens.some((i) => i.catalogo_id === c.id)) : []

  return (
    <div className="space-y-5">
      {foraDasVendas && <ForaDasVendas colaboradorId={colaborador.id} primeiro={primeiro} aoVoltar={() => router.refresh()} />}
      {itens.length === 0 && (
        <section className="tf-cartao space-y-3 p-5">
          <h2 className="text-lg font-extrabold">Montar o plano de {primeiro}</h2>
          {catalogo.length > 0 ? (
            <>
              <p className="text-sm text-tf-suave">Coloca os {catalogo.length} itens do catálogo no plano dele. Depois escolham juntos o plano (Fácil, Moderado, Desafiador ou Intenso) e as metas se acertam sozinhas.</p>
              <button type="button" className="tf-botao w-full !bg-[#0E7A3B]" disabled={montar.pendente} onClick={() => montar.rodar(() => montarPlanoDoCatalogo(colaborador.id), () => router.refresh())}>
                {montar.pendente ? 'Montando…' : `Montar com o catálogo (${catalogo.length} itens)`}
              </button>
              <Erro texto={montar.erro} />
            </>
          ) : (
            <p className="text-sm text-tf-suave">
              Primeiro cadastre os serviços e produtos da barbearia, com preço e comissão, no{' '}
              <Link href="/tarefix/painel/vendas/catalogo" className="font-bold text-tf-marca-texto underline">
                Catálogo
              </Link>
              .
            </p>
          )}
        </section>
      )}
      <Roteiro key={itens.map((i) => i.id).join()} colaboradorId={colaborador.id} primeiro={primeiro} itens={itens} config={config} hoje={hoje} clube={clube} catalogo={catalogo} aoAplicar={() => router.refresh()} />
      <AjusteQuantidades key={itens.map((i) => `${i.id}:${i.meta_mes}:${i.ativo}`).join()} colaboradorId={colaborador.id} primeiro={primeiro} itens={itens} config={config} hoje={hoje} ctx={{ clube, pctAssinantes: config.pct_assinantes ?? null }} aoSalvar={() => router.refresh()} />

      {foraDoPlano.length > 0 && (
        <section className="tf-cartao space-y-3 border-2 border-[#0E7A3B]/40 p-4">
          <div>
            <h2 className="font-extrabold">
              {foraDoPlano.length === 1 ? '1 item do catálogo não está' : `${foraDoPlano.length} itens do catálogo não estão`} no plano de {primeiro}
            </h2>
            <p className="mt-1 text-sm text-tf-suave">
              Ele não vê {foraDoPlano.length === 1 ? 'este item' : 'estes itens'} na tela dele, então não consegue marcar a venda: {foraDoPlano.map((c) => c.nome).join(', ')}.
            </p>
          </div>
          <button type="button" className="tf-botao w-full !bg-[#0E7A3B]" disabled={montar.pendente} onClick={() => montar.rodar(() => montarPlanoDoCatalogo(colaborador.id), () => router.refresh())}>
            {montar.pendente ? 'Colocando…' : `Colocar no plano de ${primeiro}`}
          </button>
          <p className="text-xs text-tf-suave">Entra com meta de 1 venda no mês. Se ele não vende algum, toque em Editar e em Tirar do plano.</p>
          <Erro texto={montar.erro} />
        </section>
      )}

      <section className="tf-cartao overflow-hidden">
        <div className="px-4 pb-2 pt-4">
          <h2 className="text-lg font-extrabold">Metas do mês</h2>
          <p className="text-sm text-tf-suave">Ex.: vender 3 hidratações no mês. Aparece todo dia até bater, depois some. Preço, comissão e frase de cada item ficam no Catálogo.</p>
        </div>
        {itens.length ? <ul className="divide-y divide-tf-borda">{itens.map(linha)}</ul> : <p className="px-4 pb-4 text-sm text-tf-suave">Nenhuma ainda.</p>}
      </section>

      <button type="button" className="tf-botao w-full" onClick={() => setEditando(novo())}>
        + Adicionar ao plano de {primeiro}
      </button>

      <Lembrete colaboradorId={colaborador.id} primeiro={primeiro} inicial={config} temItens={itens.length > 0} />

      {comTarefas && <BonusTarefas colaboradorId={colaborador.id} primeiro={primeiro} semBonus={Boolean(colaborador.sem_bonus)} />}

      {itens.length > 0 && !foraDasVendas && <TirarDasVendas colaboradorId={colaborador.id} primeiro={primeiro} aoTirar={() => router.refresh()} />}

      {editando && (
        <EditorItem
          colaboradorId={colaborador.id}
          catalogo={catalogo.filter((c) => c.id === editando.catalogo_id || !itens.some((i) => i.catalogo_id === c.id))}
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

function EditorItem({ colaboradorId, catalogo, inicial, aoFechar, aoSalvar }: { colaboradorId: string; catalogo: ItemCatalogo[]; inicial: DadosItem; aoFechar: () => void; aoSalvar: () => void }) {
  const [d, setD] = useState(inicial)
  const acao = useAcao()
  const antigo = Boolean(d.id && !d.catalogo_id) // item de antes do catálogo
  const cat = catalogo.find((c) => c.id === d.catalogo_id) ?? null
  const comCat = cat ? comissaoDoCatalogo(cat) : null
  return (
    <Modal aberto aoFechar={() => !acao.pendente && aoFechar()} titulo={d.id ? 'Editar item do plano' : 'Adicionar ao plano'}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          acao.rodar(() => salvarItemPlano(colaboradorId, d), aoSalvar)
        }}
      >
        <div>
          <label className="tf-rotulo" htmlFor="pv-cat">Serviço ou produto do catálogo</label>
          {catalogo.length === 0 && !antigo ? (
            <p className="text-sm text-tf-suave">
              Todos os itens do catálogo já estão no plano. Para outro serviço ou produto, cadastre no{' '}
              <Link href="/tarefix/painel/vendas/catalogo" className="font-bold text-tf-marca-texto underline">
                Catálogo
              </Link>
              .
            </p>
          ) : (
            <select id="pv-cat" className="tf-campo" value={d.catalogo_id ?? ''} onChange={(e) => setD({ ...d, catalogo_id: e.target.value || null })}>
              <option value="">{antigo ? `${d.titulo} (cadastro antigo, sem catálogo)` : 'Escolha…'}</option>
              {catalogo.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                  {c.natureza === 'produto' ? ' (produto)' : ''}
                </option>
              ))}
            </select>
          )}
          {cat && (
            <p className="mt-2 text-sm text-tf-suave">
              {cat.preco !== null && `${reais2(Number(cat.preco))} para o cliente`}
              {comCat !== null && <> · barbeiro ganha <b className="text-[#0E7A3B]">{reais2(comCat)}</b></>}
              {cat.natureza === 'servico' && (cat.rapido ? ' · ⚡ na hora' : ' · 📅 agendar')}. Preço, comissão e frase se mudam no{' '}
              <Link href="/tarefix/painel/vendas/catalogo" className="font-bold text-tf-marca-texto underline">
                Catálogo
              </Link>
              .
            </p>
          )}
        </div>
        <div>
          <label className="tf-rotulo" htmlFor="pv-meta">Meta: quantas vendas no mês</label>
          <input id="pv-meta" type="number" min={1} max={999} inputMode="numeric" className="tf-campo max-w-[140px]" value={d.meta_mes ?? ''} onChange={(e) => setD({ ...d, meta_mes: e.target.value ? Number(e.target.value) : null })} />
        </div>
        {d.id && <Interruptor rotulo="Ativo" descricao={d.ativo ? 'Aparece para ele e entra nos lembretes.' : 'Pausado: não aparece nem lembra.'} ligado={d.ativo} aoMudar={(v) => setD({ ...d, ativo: v })} />}
        <Erro texto={acao.erro} />
        <button type="submit" className="tf-botao w-full" disabled={acao.pendente || (!d.catalogo_id && !antigo)}>
          {acao.pendente ? 'Salvando…' : 'Salvar'}
        </button>
        {d.id && (
          <button
            type="button"
            className="w-full text-sm font-bold text-tf-suave"
            disabled={acao.pendente}
            onClick={() => confirm('Tirar do plano? As vendas registradas dele também somem.') && acao.rodar(() => excluirItemPlano(colaboradorId, d.id!), aoSalvar)}
          >
            Tirar do plano
          </button>
        )}
      </form>
    </Modal>
  )
}

function Lembrete({ colaboradorId, primeiro, inicial, temItens }: { colaboradorId: string; primeiro: string; inicial: ConfigPlano; temItens: boolean }) {
  const [c, setC] = useState({ lembrete_ativo: inicial.lembrete_ativo, hora_inicio: inicial.hora_inicio, hora_fim: inicial.hora_fim, dias_semana: inicial.dias_semana, lembrete_marketing: inicial.lembrete_marketing !== false })
  const [salvo, setSalvo] = useState(false)
  const acao = useAcao()
  return (
    <section className="tf-cartao space-y-4 p-4">
      <div>
        <h2 className="text-lg font-extrabold">🔔 Lembrete de hora em hora</h2>
        <p className="text-sm text-tf-suave">
          Toda hora, o celular de {primeiro} lembra de oferecer um serviço que ainda falta vender, com uma frase pronta de como oferecer (vai alternando). Precisa que ele tenha ativado as notificações na tela dele.
        </p>
      </div>
      <Interruptor rotulo="Lembrete ligado" descricao={c.lembrete_ativo ? 'Lembra de hora em hora, no horário abaixo.' : 'Desligado.'} ligado={c.lembrete_ativo} aoMudar={(v) => setC({ ...c, lembrete_ativo: v })} />
      <Interruptor
        rotulo="📣 Marketing do dia"
        descricao={c.lembrete_marketing ? 'Uma vez por dia (3h depois do início): foto no espelho, story, avaliação no Google…' : 'Desligado.'}
        ligado={c.lembrete_marketing}
        aoMudar={(v) => setC({ ...c, lembrete_marketing: v })}
      />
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

/**
 * Plano atual + ajuste fino das quantidades (ex.: quem tem dificuldade com
 * hidratação vende menos dela e mais depilação). O ≈ R$ recalcula na hora.
 */
function AjusteQuantidades({ colaboradorId, primeiro, itens, config, hoje, ctx, aoSalvar }: { colaboradorId: string; primeiro: string; itens: ItemPlano[]; config: ConfigPlano; hoje: string; ctx: Contexto; aoSalvar: () => void }) {
  const doMes = itens.filter((i) => i.ativo && i.tipo === 'mes')
  const [metas, setMetas] = useState<Record<string, number>>(() => Object.fromEntries(doMes.map((i) => [i.id, i.meta_mes ?? 1])))
  const [editando, setEditando] = useState(false)
  const acao = useAcao()
  if (!doMes.length) return null
  const mes = anoMesDe(hoje)
  const dias = diasDeTrabalho(mes, `${mes}-01`, config.dias_semana).length
  const base = config.base_extras_mes !== null && config.base_extras_mes !== undefined ? Number(config.base_extras_mes) : null
  const antes = valorDoPlano(itens, {}, base, dias, ctx)
  const agora = valorDoPlano(itens, metas, base, dias, ctx)
  const mudou = doMes.some((i) => metas[i.id] !== (i.meta_mes ?? 1))
  const nivel = nivelPorId(config.nivel)
  // metas feitas à mão: o plano que mais se parece, para ter um nome
  const equivalente = nivel ? null : nivelEquivalente(itens, config.clientes_mes)
  const mudar = (id: string, delta: number) => setMetas((m) => ({ ...m, [id]: Math.min(999, Math.max(1, (m[id] ?? 1) + delta)) }))
  const v = editando ? agora : antes
  return (
    <section className="tf-cartao space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold">📋 Plano atual de {primeiro}</h2>
          <p className="text-sm text-tf-suave">{nivel ? `${nivel.emoji} Plano ${nivel.rotulo}` : equivalente ? `${equivalente.emoji} Plano ${equivalente.rotulo} (personalizado)` : 'Plano personalizado'} · {v.rapidas} extras rápidos no mês (≈ {(Math.round(v.porDia * 10) / 10).toLocaleString('pt-BR')} por dia)</p>
        </div>
        <span className="shrink-0 text-right">
          <span className="block text-xl font-black text-[#0E7A3B]">≈ {real(v.valor)}</span>
          {v.aMais !== null && <span className="block text-xs font-bold text-tf-suave">{v.aMais >= 0 ? `+${real(v.aMais)} a mais do que hoje` : `${real(v.aMais)} do que hoje`}</span>}
          {v.faturamento > 0 && <span className="block text-xs font-bold text-tf-suave">💈 barbearia ≈ {real(v.faturamento)}</span>}
        </span>
      </div>
      {!editando ? (
        <button type="button" className="tf-botao2 w-full" onClick={() => setEditando(true)}>
          ✏️ Ajustar quantidades
        </button>
      ) : (
        <>
          <ul className="divide-y divide-tf-borda rounded-xl border border-tf-borda">
            {doMes.map((i) => (
              <li key={i.id} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{i.titulo}</span>
                  <span className="block text-xs text-tf-suave">
                    {valorDe(i) ? `≈ ${valorDe(i).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} cada · ≈ ${real(metas[i.id] * valorDe(i))}` : 'sem valor'}
                  </span>
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" aria-label={`Menos ${i.titulo}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-tf-borda text-lg font-black" onClick={() => mudar(i.id, -1)}>
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    aria-label={`Meta de ${i.titulo}`}
                    className="h-9 w-14 rounded-lg border border-tf-borda bg-tf-card text-center font-bold"
                    value={metas[i.id]}
                    onChange={(e) => setMetas((m) => ({ ...m, [i.id]: Math.min(999, Math.max(1, Number(e.target.value) || 1)) }))}
                  />
                  <button type="button" aria-label={`Mais ${i.titulo}`} className="flex h-9 w-9 items-center justify-center rounded-full border border-tf-borda text-lg font-black" onClick={() => mudar(i.id, 1)}>
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {mudou && (
            <p className="rounded-xl bg-tf-marca-clara px-3 py-2 text-sm">
              Antes: ≈ {real(antes.valor)} · Agora: <b>≈ {real(agora.valor)}</b> ({agora.valor - antes.valor >= 0 ? '+' : ''}
              {real(agora.valor - antes.valor)})
            </p>
          )}
          <Erro texto={acao.erro} />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="tf-botao2"
              disabled={acao.pendente}
              onClick={() => {
                setMetas(Object.fromEntries(doMes.map((i) => [i.id, i.meta_mes ?? 1])))
                setEditando(false)
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="tf-botao"
              disabled={acao.pendente || !mudou}
              onClick={() => acao.rodar(() => salvarMetasPlano(colaboradorId, doMes.map((i) => ({ id: i.id, meta: metas[i.id] }))), () => { setEditando(false); aoSalvar() })}
            >
              {acao.pendente ? 'Salvando…' : 'Salvar metas'}
            </button>
          </div>
          <p className="text-xs text-tf-suave">Ao salvar, o plano fica como “Personalizado”. Valores aproximados (assinantes pagam com desconto).</p>
        </>
      )}
    </section>
  )
}

/** O bônus das tarefas do mês (Ajustes → Bônus) vale para este colaborador? */
function BonusTarefas({ colaboradorId, primeiro, semBonus }: { colaboradorId: string; primeiro: string; semBonus: boolean }) {
  const [sem, setSem] = useState(semBonus)
  const acao = useAcao()
  return (
    <section className="tf-cartao space-y-3 p-4">
      <div>
        <h2 className="text-lg font-extrabold">🎁 Bônus das tarefas</h2>
        <p className="text-sm text-tf-suave">É o bônus por % das tarefas no mês (Ajustes → Bônus). Não tem a ver com o plano de vendas.</p>
      </div>
      <Interruptor
        rotulo={`${primeiro} participa do bônus das tarefas`}
        descricao={sem ? 'Desligado: o bônus some da tela dele e do fechamento do mês. O plano de vendas continua igual.' : 'Ligado: ele vê o bônus no termômetro do mês e entra no fechamento.'}
        ligado={!sem}
        aoMudar={(v) => {
          const antes = sem
          setSem(!v)
          acao.rodar(
            async () => {
              const r = await salvarSemBonus(colaboradorId, !v)
              if (!r.ok) setSem(antes)
              return r
            },
          )
        }}
      />
      <Erro texto={acao.erro} />
    </section>
  )
}

/**
 * Tirar das vendas: para o plano montado por engano (ou quem não vende mais).
 * Quem nunca vendeu perde o plano inteiro; quem já vendeu fica com os itens
 * pausados, para as vendas e a comissão do mês não sumirem.
 */
function TirarDasVendas({ colaboradorId, primeiro, aoTirar }: { colaboradorId: string; primeiro: string; aoTirar: () => void }) {
  const acao = useAcao()
  return (
    <section className="tf-cartao space-y-3 p-4">
      <div>
        <h2 className="text-lg font-extrabold">Tirar {primeiro} das vendas</h2>
        <p className="text-sm text-tf-suave">
          Montou o plano nele por engano, ou ele não vai mais vender? {primeiro} some do Hoje e para de receber os lembretes de venda. Se ele já vendeu alguma coisa, as vendas e a comissão continuam no Mês.
        </p>
      </div>
      <Erro texto={acao.erro} />
      <button
        type="button"
        className="w-full rounded-xl border border-[#B42318] px-4 py-3 text-sm font-bold text-[#B42318] disabled:opacity-50"
        disabled={acao.pendente}
        onClick={() => {
          if (!window.confirm(`Tirar ${primeiro} das vendas?\n\nEle some do Hoje e para de receber os lembretes de venda. Se ainda não vendeu nada, o plano dele é apagado.`)) return
          acao.rodar(() => tirarDasVendas(colaboradorId), aoTirar)
        }}
      >
        {acao.pendente ? 'Tirando…' : `Tirar ${primeiro} das vendas`}
      </button>
    </section>
  )
}

/** Quem foi tirado das vendas depois de já ter vendido: o plano fica pausado, com o botão de voltar. */
function ForaDasVendas({ colaboradorId, primeiro, aoVoltar }: { colaboradorId: string; primeiro: string; aoVoltar: () => void }) {
  const acao = useAcao()
  return (
    <section className="tf-cartao space-y-3 border-[#B54708] p-4">
      <div>
        <h2 className="text-lg font-extrabold">{primeiro} está fora das vendas</h2>
        <p className="text-sm text-tf-suave">O plano dele está pausado: não aparece no Hoje e não manda lembrete. As vendas que ele já fez continuam no Mês.</p>
      </div>
      <Erro texto={acao.erro} />
      <button type="button" className="tf-botao w-full" disabled={acao.pendente} onClick={() => acao.rodar(() => voltarParaVendas(colaboradorId), aoVoltar)}>
        {acao.pendente ? 'Colocando de volta…' : `Colocar ${primeiro} de volta nas vendas`}
      </button>
    </section>
  )
}
