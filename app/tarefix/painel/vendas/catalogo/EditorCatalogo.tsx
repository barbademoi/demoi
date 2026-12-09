'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Erro, Interruptor, Modal, useAcao } from '@/components/tarefix/ui'
import { comissaoDoCatalogo, lerValor, rapidoPeloNome, SUGESTOES_CATALOGO, valorParaTexto, type DadosCatalogo, type ItemCatalogo, type Natureza } from '@/lib/tarefix/catalogoRegras'
import { frasesDoItem } from '@/lib/tarefix/frasesVenda'
import { excluirItemCatalogo, salvarItemCatalogo } from './acoes'

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

const vazio = (natureza: Natureza, nome = '', pct = natureza === 'produto' ? 15 : 50): DadosCatalogo => ({
  nome,
  natureza,
  preco: null,
  modo: 'pct',
  comissao: pct,
  rapido: natureza === 'servico' ? rapidoPeloNome(nome) : true,
  frase: '',
  ativo: true,
})

const paraForm = (c: ItemCatalogo): DadosCatalogo => ({
  id: c.id,
  nome: c.nome,
  natureza: c.natureza,
  preco: num(c.preco),
  modo: num(c.comissao_pct) !== null ? 'pct' : 'valor',
  comissao: num(c.comissao_pct) ?? num(c.comissao),
  rapido: c.rapido,
  frase: c.frase ?? '',
  ativo: c.ativo,
})

/** EXTRAFIX › Catálogo: serviços extras e produtos com preço e comissão. */
export function EditorCatalogo({ itens, usos }: { itens: ItemCatalogo[]; usos: Record<string, number> }) {
  const router = useRouter()
  const [form, setForm] = useState<DadosCatalogo | null>(null)
  const servicos = itens.filter((i) => i.natureza === 'servico')
  const produtos = itens.filter((i) => i.natureza === 'produto')
  const jaTem = new Set(itens.map((i) => i.nome.toLowerCase()))

  const lista = (natureza: Natureza, doTipo: ItemCatalogo[]) => {
    const sugestoes = SUGESTOES_CATALOGO.filter((s) => s.natureza === natureza && !jaTem.has(s.nome.toLowerCase()))
    return (
      <section className="tf-cartao overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-4">
          <div>
            <h2 className="text-lg font-extrabold">{natureza === 'servico' ? 'Serviços extras' : 'Produtos'}</h2>
            <p className="text-sm text-tf-suave">{natureza === 'servico' ? 'O que o barbeiro oferece na cadeira.' : 'O que vende no balcão. A comissão de produto costuma ser menor.'}</p>
          </div>
          <button type="button" className="tf-botao !min-h-[40px] shrink-0 !bg-[#0E7A3B] !px-3 text-sm" onClick={() => setForm(vazio(natureza))}>
            + Novo
          </button>
        </div>
        {doTipo.length > 0 ? (
          <ul className="divide-y divide-tf-borda">
            {doTipo.map((c) => {
              const com = comissaoDoCatalogo(c)
              const preco = num(c.preco)
              return (
                <li key={c.id} className={`flex items-center gap-3 px-4 py-3 ${c.ativo ? '' : 'opacity-50'}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{c.nome}</p>
                    <p className="text-sm text-tf-suave">
                      {preco !== null ? reais(preco) : 'sem preço'}
                      {com !== null && (
                        <>
                          {' · '}barbeiro ganha <b className="text-[#0E7A3B]">{reais(com)}</b>
                          {num(c.comissao_pct) !== null && ` (${num(c.comissao_pct)}%)`}
                        </>
                      )}
                      {natureza === 'servico' && (c.rapido ? ' · ⚡ na hora' : ' · 📅 agendar')}
                      {c.incluso_clube && ' · 💳 incluso no clube'}
                      {usos[c.id] ? ` · em ${usos[c.id]} plano${usos[c.id] === 1 ? '' : 's'}` : ''}
                      {!c.ativo && ' · pausado'}
                    </p>
                  </div>
                  <button type="button" className="tf-botao2 !min-h-[40px] shrink-0 !px-3 text-sm" onClick={() => setForm(paraForm(c))}>
                    Editar
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-4 pb-3 text-sm text-tf-suave">Nenhum ainda.</p>
        )}
        {sugestoes.length > 0 && (
          <div className="border-t border-tf-borda px-4 py-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-tf-suave">Sugestões para começar (toque e ponha o preço)</p>
            <div className="flex flex-wrap gap-2">
              {sugestoes.map((s) => (
                <button key={s.nome} type="button" onClick={() => setForm(vazio(s.natureza, s.nome, s.pct))} className="min-h-[40px] rounded-full border border-tf-borda px-3 text-sm font-bold text-tf-suave hover:border-[#0E7A3B] hover:text-[#0E7A3B]">
                  + {s.nome}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    )
  }

  return (
    <div className="space-y-5">
      {lista('servico', servicos)}
      {lista('produto', produtos)}
      {form && (
        <FormItem
          inicial={form}
          usos={form.id ? usos[form.id] ?? 0 : 0}
          aoFechar={() => setForm(null)}
          aoSalvar={() => {
            setForm(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function FormItem({ inicial, usos, aoFechar, aoSalvar }: { inicial: DadosCatalogo; usos: number; aoFechar: () => void; aoSalvar: () => void }) {
  const [d, setD] = useState(inicial)
  const acao = useAcao()
  const produto = d.natureza === 'produto'
  const preco = d.preco ?? 0
  const ganho = d.comissao ? (d.modo === 'pct' ? Math.round(preco * d.comissao) / 100 : d.comissao) : 0
  const exemplos = d.nome.trim().length >= 2 ? frasesDoItem({ titulo: d.nome, preco: d.preco, natureza: d.natureza }).slice(0, 2) : []

  return (
    <Modal aberto aoFechar={() => !acao.pendente && aoFechar()} titulo={d.id ? `Editar ${produto ? 'produto' : 'serviço'}` : produto ? 'Novo produto' : 'Novo serviço extra'}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          acao.rodar(() => salvarItemCatalogo(d), aoSalvar)
        }}
      >
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-tf-fundo p-1" role="radiogroup" aria-label="Tipo">
          {(
            [
              ['servico', 'Serviço'],
              ['produto', 'Produto'],
            ] as const
          ).map(([v, r]) => (
            <button key={v} type="button" role="radio" aria-checked={d.natureza === v} onClick={() => setD({ ...d, natureza: v, ...(v === 'produto' && !d.id ? { comissao: 15 } : {}) })} className={`min-h-[44px] rounded-xl font-bold ${d.natureza === v ? 'bg-[#0E7A3B] text-white' : 'text-tf-suave'}`}>
              {r}
            </button>
          ))}
        </div>
        <div>
          <label className="tf-rotulo" htmlFor="cat-nome">Nome</label>
          <input id="cat-nome" className="tf-campo" autoFocus={!d.nome} maxLength={80} value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value, ...(!d.id && !produto ? { rapido: rapidoPeloNome(e.target.value) } : {}) })} placeholder={produto ? 'Ex.: Pomada efeito seco' : 'Ex.: Depilação nasal'} />
        </div>
        <div>
          <label className="tf-rotulo" htmlFor="cat-preco">Preço para o cliente</label>
          <div className="flex items-center gap-2">
            <span className="font-bold text-tf-suave">R$</span>
            <CampoNumero id="cat-preco" reais className="tf-campo max-w-[160px]" valor={d.preco} aoMudar={(v) => setD({ ...d, preco: v })} placeholder="49,90" />
          </div>
        </div>
        <div>
          <span className="tf-rotulo">Comissão do barbeiro por venda</span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-tf-fundo p-1" role="radiogroup" aria-label="Como é a comissão">
              {(
                [
                  ['pct', '% do preço'],
                  ['valor', 'R$ fixo'],
                ] as const
              ).map(([v, r]) => (
                <button key={v} type="button" role="radio" aria-checked={d.modo === v} onClick={() => setD({ ...d, modo: v })} className={`min-h-[40px] rounded-lg px-3 text-sm font-bold ${d.modo === v ? 'bg-tf-card text-tf-texto shadow-sm' : 'text-tf-suave'}`}>
                  {r}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {d.modo === 'valor' && <span className="font-bold text-tf-suave">R$</span>}
              <CampoNumero reais={d.modo === 'valor'} aria-label={d.modo === 'pct' ? 'Comissão em %' : 'Comissão em R$'} className="tf-campo w-[110px]" valor={d.comissao} aoMudar={(v) => setD({ ...d, comissao: v })} />
              {d.modo === 'pct' && <span className="font-bold text-tf-suave">%</span>}
            </div>
          </div>
          {preco > 0 && ganho > 0 && (
            <p className="mt-2 text-sm">
              O barbeiro ganha <b className="text-[#0E7A3B]">{reais(ganho)}</b> e a barbearia fica com <b>{reais(Math.max(0, preco - ganho))}</b> por venda.
            </p>
          )}
        </div>
        {!produto && (
          <Interruptor
            rotulo={d.rapido ? '⚡ Feito na hora' : '📅 Precisa agendar'}
            descricao={d.rapido ? 'Não ocupa agenda (ex.: depilação, sobrancelha). Entra no "1 extra a cada X clientes".' : 'Leva tempo e precisa de horário (ex.: selagem, limpeza de pele). Meta pequena separada.'}
            ligado={d.rapido}
            aoMudar={(v) => setD({ ...d, rapido: v })}
          />
        )}
        <div>
          <label className="tf-rotulo" htmlFor="cat-frase">Frase própria (opcional)</label>
          <textarea id="cat-frase" className="tf-campo min-h-[72px] py-3" maxLength={240} value={d.frase} onChange={(e) => setD({ ...d, frase: e.target.value })} placeholder="Do seu jeito. Deixe vazio para usar só as frases prontas do Extrafix." />
          {exemplos.length > 0 && (
            <div className="mt-2 rounded-xl bg-tf-fundo p-3 text-sm">
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-tf-suave">Frases prontas que o barbeiro vai receber</p>
              <ul className="space-y-1.5">
                {exemplos.map((f) => (
                  <li key={f}>💬 {f}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {d.id && (
          <Interruptor
            rotulo="Ativo"
            descricao={d.ativo ? `Disponível para os planos${usos ? ` (está em ${usos})` : ''}.` : 'Pausado: sai dos planos e dos lembretes. As vendas ficam guardadas.'}
            ligado={d.ativo}
            aoMudar={(v) => setD({ ...d, ativo: v })}
          />
        )}
        {d.id && usos > 0 && <p className="text-sm text-tf-suave">Mudanças aqui valem também para os {usos} plano{usos === 1 ? '' : 's'} que usam este item.</p>}
        <Erro texto={acao.erro} />
        <button type="submit" className="tf-botao w-full !bg-[#0E7A3B]" disabled={acao.pendente}>
          {acao.pendente ? 'Salvando…' : 'Salvar'}
        </button>
        {d.id && (
          <button type="button" className="w-full text-sm font-bold text-tf-suave" disabled={acao.pendente} onClick={() => confirm('Excluir do catálogo?') && acao.rodar(() => excluirItemCatalogo(d.id!), aoSalvar)}>
            Excluir do catálogo
          </button>
        )}
      </form>
    </Modal>
  )
}

/**
 * Campo de número em texto: o type="number" do navegador barrava preço com
 * centavos (step de R$ 0,50) e, em alguns celulares, a vírgula. Aqui o dono
 * digita "49,90", "49.90" ou "R$ 49,90" e o formulário recebe 49.9.
 */
function CampoNumero({ valor, aoMudar, reais = false, ...resto }: { valor: number | null; aoMudar: (v: number | null) => void; reais?: boolean; id?: string; className?: string; placeholder?: string; 'aria-label'?: string }) {
  const [texto, setTexto] = useState(() => valorParaTexto(valor, reais))
  const [anterior, setAnterior] = useState(valor)
  // valor mudado por fora (ex.: trocar para Produto põe 15%): mostra o novo
  if (valor !== anterior) {
    setAnterior(valor)
    if (lerValor(texto) !== valor) setTexto(valorParaTexto(valor, reais))
  }
  return (
    <input
      {...resto}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={texto}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,R$%\s]/gi, '')
        setTexto(t)
        aoMudar(lerValor(t))
      }}
    />
  )
}
