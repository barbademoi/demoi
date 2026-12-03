'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ChipsDias, Erro, Interruptor, Modal, resumoDias, useAcao } from '@/components/tarefix/ui'
import { NIVEIS, diasDeTrabalho, nivelEquivalente, nivelPorId, precoDe, simularNivel, valeHoje, valorDe, valorDoPlano, type ConfigPlano, type ItemPlano, type NivelId } from '@/lib/tarefix/planoVendasRegras'
import { comissaoDoCatalogo, type ItemCatalogo } from '@/lib/tarefix/catalogoRegras'
import { anoMesDe } from '@/lib/tarefix/datas'
import { aplicarNivelPlano, excluirItemPlano, montarPlanoDoCatalogo, salvarItemPlano, salvarLembretePlano, salvarMetasPlano, salvarSemBonus, type DadosItem } from './acoes'

type Props = {
  colaborador: { id: string; nome: string; sem_bonus?: boolean }
  itens: ItemPlano[]
  config: ConfigPlano
  registros: { item_id: string; data: string }[]
  hoje: string
  /** Itens ativos do catálogo da barbearia. */
  catalogo: ItemCatalogo[]
}

const novo = (): DadosItem => ({ catalogo_id: null, titulo: '', dica: '', tipo: 'mes', dias_semana: [], meta_mes: 3, ativo: true, comissao: null, rapido: false })
const reais2 = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export function EditorPlano({ colaborador, itens, config, registros, hoje, catalogo }: Props) {
  const router = useRouter()
  const [editando, setEditando] = useState<DadosItem | null>(null)
  const montar = useAcao()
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
          <p className="font-bold">
            {i.titulo}
            {i.natureza === 'produto' && <span className="ml-2 rounded-full bg-tf-fundo px-2 py-0.5 align-middle text-xs font-bold text-tf-suave">produto</span>}
          </p>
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
            {precoDe(i) !== null && ` · ${reais2(precoDe(i)!)}`}
            {!!valorDe(i) && ` · barbeiro ganha ${reais2(valorDe(i))}`}
            {i.rapido && ' · ⚡ na hora'}
            {!i.ativo && ' · pausado'}
          </p>
        </div>
        <button
          type="button"
          className="tf-botao2 !min-h-[40px] shrink-0 !px-3 text-sm"
          onClick={() => setEditando({ id: i.id, catalogo_id: i.catalogo_id ?? null, titulo: i.titulo, dica: i.dica ?? '', tipo: i.tipo, dias_semana: i.dias_semana, meta_mes: i.meta_mes, ativo: i.ativo, comissao: valorDe(i) || null, rapido: Boolean(i.rapido) })}
        >
          Editar
        </button>
      </li>
    )
  }

  return (
    <div className="space-y-5">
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
      <Simulador colaboradorId={colaborador.id} primeiro={primeiro} itens={itens} config={config} hoje={hoje} aoAplicar={() => router.refresh()} />
      <AjusteQuantidades key={itens.map((i) => `${i.id}:${i.meta_mes}`).join()} colaboradorId={colaborador.id} primeiro={primeiro} itens={itens} config={config} hoje={hoje} aoSalvar={() => router.refresh()} />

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
        + Adicionar ao plano de {primeiro}
      </button>

      <Lembrete colaboradorId={colaborador.id} primeiro={primeiro} inicial={config} temItens={itens.length > 0} />

      <BonusTarefas colaboradorId={colaborador.id} primeiro={primeiro} semBonus={Boolean(colaborador.sem_bonus)} />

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
        {antigo && !d.catalogo_id && (
          <div>
            <label className="tf-rotulo" htmlFor="pv-com">Quanto vai pro bolso dele por venda (aproximado)</label>
            <div className="flex items-center gap-2">
              <span className="font-bold text-tf-suave">R$</span>
              <input id="pv-com" type="number" min={0} step="0.05" inputMode="decimal" className="tf-campo max-w-[140px]" value={d.comissao ?? ''} onChange={(e) => setD({ ...d, comissao: e.target.value ? Number(e.target.value) : null })} />
            </div>
            <p className="mt-1 text-sm text-tf-suave">Dica: escolha o item no catálogo acima para usar o preço e a comissão de lá.</p>
          </div>
        )}
        <div className="space-y-3">
          <span className="tf-rotulo">Tipo</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['mes', 'Meta do mês', 'Vender X no mês'],
                ['dia', 'Do dia', 'Oferecer nos dias escolhidos'],
              ] as const
            ).map(([v, t, sub]) => (
              <button
                key={v}
                type="button"
                aria-pressed={d.tipo === v}
                onClick={() => setD({ ...d, tipo: v })}
                className={`rounded-2xl border p-3 text-left ${d.tipo === v ? 'border-tf-marca bg-tf-marca-clara' : 'border-tf-borda'}`}
              >
                <span className="block text-sm font-extrabold">{t}</span>
                <span className="block text-xs text-tf-suave">{sub}</span>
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
 * Reunião individual: mostra o que ele já faz e os 4 níveis (1 extra rápido a
 * cada 10 / 7 / 5 / 4 clientes) com as vendas por serviço e o ≈ R$ no bolso.
 */
function Simulador({ colaboradorId, primeiro, itens, config, hoje, aoAplicar }: { colaboradorId: string; primeiro: string; itens: ItemPlano[]; config: ConfigPlano; hoje: string; aoAplicar: () => void }) {
  const [clientes, setClientes] = useState<number | null>(config.clientes_mes ?? null)
  const [base, setBase] = useState<number | null>(config.base_extras_mes !== null && config.base_extras_mes !== undefined ? Number(config.base_extras_mes) : null)
  const [aberto, setAberto] = useState<NivelId | null>(null)
  const acao = useAcao()
  const temRapido = itens.some((i) => i.ativo && i.tipo === 'mes' && i.rapido)
  const mes = anoMesDe(hoje)
  const dias = diasDeTrabalho(mes, `${mes}-01`, config.dias_semana).length
  const sims = clientes && temRapido ? NIVEIS.map((n) => simularNivel(itens, clientes, n.id, dias, base)) : []
  // plano personalizado: qual dos quatro ele mais parece (com os clientes digitados)
  const atual = config.nivel ? null : nivelEquivalente(itens, clientes)
  return (
    <section className="tf-cartao space-y-4 p-4">
      <div>
        <h2 className="text-lg font-extrabold">🎯 Escolha o plano</h2>
        <p className="text-sm text-tf-suave">Para a reunião com {primeiro}: a meta acompanha quantos clientes ele atende. Escolham juntos o plano, do Fácil ao Intenso, e as metas do mês são criadas na hora.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="tf-rotulo" htmlFor="sim-cli">Clientes por mês</label>
          <input id="sim-cli" type="number" min={1} inputMode="numeric" className="tf-campo" value={clientes ?? ''} onChange={(e) => setClientes(e.target.value ? Number(e.target.value) : null)} placeholder="Ex.: 250" />
        </div>
        <div>
          <label className="tf-rotulo" htmlFor="sim-base">Extras hoje (R$/mês)</label>
          <input id="sim-base" type="number" min={0} inputMode="decimal" className="tf-campo" value={base ?? ''} onChange={(e) => setBase(e.target.value ? Number(e.target.value) : null)} placeholder="Ex.: 150" />
        </div>
      </div>
      {!temRapido ? (
        <p className="rounded-xl bg-tf-marca-clara p-3 text-sm">Marque pelo menos um serviço como “⚡ Extra rápido” (Editar no serviço) para calcular os planos.</p>
      ) : !clientes ? (
        <p className="text-sm text-tf-suave">Informe quantos clientes ele atende por mês (avulsos + assinantes).</p>
      ) : (
        <ul className="space-y-2">
          {sims.map((s) => {
            const escolhido = config.nivel === s.nivel.id
            return (
              <li key={s.nivel.id} className={`rounded-2xl border-2 p-3 ${escolhido ? 'border-[#0E7A3B] bg-[#0E7A3B]/10' : 'border-tf-borda'}`}>
                <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setAberto(aberto === s.nivel.id ? null : s.nivel.id)} aria-expanded={aberto === s.nivel.id}>
                  <span className="text-2xl" aria-hidden>
                    {s.nivel.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold">
                      {s.nivel.rotulo}
                      {escolhido && <span className="ml-2 rounded-full bg-[#0E7A3B] px-2 py-0.5 text-[11px] font-bold text-white">escolhido</span>}
                      {!escolhido && !config.nivel && atual?.id === s.nivel.id && <span className="ml-2 rounded-full border border-[#0E7A3B] px-2 py-0.5 text-[11px] font-bold text-[#0E7A3B]">parecido com o plano atual</span>}
                    </span>
                    <span className="block text-sm text-tf-suave">
                      {s.nivel.frase} · {s.rapidas} no mês (≈ {(Math.round(s.porDia * 10) / 10).toLocaleString('pt-BR')} por dia)
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-lg font-black text-[#0E7A3B]">≈ {real(s.valor)}</span>
                    {s.aMais !== null && <span className="block text-xs font-bold text-tf-suave">{s.aMais >= 0 ? `+${real(s.aMais)} a mais` : `${real(s.aMais)}`}</span>}
                  </span>
                </button>
                {aberto === s.nivel.id && (
                  <div className="mt-3 border-t border-tf-borda pt-3">
                    <ul className="space-y-1 text-sm">
                      {s.itens.map((l) => (
                        <li key={l.id} className="flex justify-between gap-2">
                          <span>
                            <b>{l.meta}</b> {l.titulo}
                          </span>
                          <span className="text-tf-suave">≈ {real(l.valor)}</span>
                        </li>
                      ))}
                    </ul>
                    <Erro texto={acao.erro} />
                    <button
                      type="button"
                      className="tf-botao mt-3 w-full"
                      disabled={acao.pendente}
                      onClick={() => acao.rodar(() => aplicarNivelPlano(colaboradorId, { nivel: s.nivel.id, clientes_mes: clientes, base_extras_mes: base }), aoAplicar)}
                    >
                      {acao.pendente ? 'Aplicando…' : escolhido ? `Reaplicar o plano ${s.nivel.rotulo}` : `Escolher o plano ${s.nivel.emoji} ${s.nivel.rotulo} para ${primeiro}`}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {sims.length > 0 && <p className="text-xs text-tf-suave">Valores aproximados (assinantes pagam com desconto). Toque num plano para ver as metas por serviço. {dias} dias de trabalho neste mês.</p>}
    </section>
  )
}

/**
 * Plano atual + ajuste fino das quantidades (ex.: quem tem dificuldade com
 * hidratação vende menos dela e mais depilação). O ≈ R$ recalcula na hora.
 */
function AjusteQuantidades({ colaboradorId, primeiro, itens, config, hoje, aoSalvar }: { colaboradorId: string; primeiro: string; itens: ItemPlano[]; config: ConfigPlano; hoje: string; aoSalvar: () => void }) {
  const doMes = itens.filter((i) => i.ativo && i.tipo === 'mes')
  const [metas, setMetas] = useState<Record<string, number>>(() => Object.fromEntries(doMes.map((i) => [i.id, i.meta_mes ?? 1])))
  const [editando, setEditando] = useState(false)
  const acao = useAcao()
  if (!doMes.length) return null
  const mes = anoMesDe(hoje)
  const dias = diasDeTrabalho(mes, `${mes}-01`, config.dias_semana).length
  const base = config.base_extras_mes !== null && config.base_extras_mes !== undefined ? Number(config.base_extras_mes) : null
  const antes = valorDoPlano(itens, {}, base, dias)
  const agora = valorDoPlano(itens, metas, base, dias)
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
