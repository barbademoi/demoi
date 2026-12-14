import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { BarraPartes, LegendaPartes, ListaPartes } from '@/components/bm2/PartesFaturamento'
import type { MesPartes } from '@/lib/bm2/partesServidor'
import { partesDaCasa, porcentagens, totalDe, type PartesBarbeiro } from '@/lib/bm2/partesFaturamento'
import { dataCurta, nomeDoMes, reais } from '@/lib/bm2/formato'

export const chaveMes = (m: { mes: number; ano: number }) => `${m.ano}-${String(m.mes).padStart(2, '0')}`
const chave = chaveMes

/** Os números do barbeiro no mês, comparados com a equipe. */
export default function CorpoFaturamentoBarbeiro({ raiz, meses, atual, eu, euId }: { raiz: string; meses: MesPartes[]; atual: MesPartes; eu: PartesBarbeiro; euId: string }) {
  const d = atual.dados
  const equipe = partesDaCasa(d)
  const total = totalDe(eu.partes)
  const meu = porcentagens(eu.partes)
  const daEquipe = porcentagens(equipe.partes)
  const visitas = eu.visitasClube + eu.visitasAvulsas
  const anteriorMes = meses.find((m) => m.ano * 12 + m.mes === atual.ano * 12 + atual.mes - 1) ?? null
  const anterior = anteriorMes?.dados.barbeiros.find((b) => b.barbeiro_id === euId) ?? null

  return (
    <main className="b2-entra">
      <Cabecalho
        titulo="De onde vem o seu faturamento"
        subtitulo={`${nomeDoMes(atual.mes).replace(/^./, (c) => c.toUpperCase())}${d.inicio && d.fim ? ` · ${dataCurta(d.inicio)} a ${dataCurta(d.fim)}` : ''}`}
        voltar={raiz}
      />
      <div className="space-y-4 px-4 pb-6">
        {meses.length > 1 && (
          <nav aria-label="Mês" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {meses.map((m) => {
              const on = chave(m) === chave(atual)
              return (
                <Link key={chave(m)} href={`${raiz}/faturamento?m=${chave(m)}`} aria-current={on ? 'page' : undefined}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ring-1 ${on ? 'b2-metal-fundo text-b2-sobre-ouro ring-transparent' : 'bg-b2-sup2 text-b2-suave ring-b2-borda'}`}>
                  <span className="first-letter:uppercase">{nomeDoMes(m.mes).slice(0, 3)}</span>{m.ano !== atual.ano ? ` ${String(m.ano).slice(2)}` : ''}
                </Link>
              )
            })}
          </nav>
        )}

        <section className="b2-cartao b2-brilho p-5" aria-labelledby="t-meu">
          <h2 id="t-meu" className="text-[13px] text-b2-suave">Seu faturamento no mês</h2>
          <p className="b2-num text-[34px] font-extrabold leading-tight">{reais(total)}</p>
          <div className="mt-3"><BarraPartes partes={eu.partes} comExtras={d.extras} alta /></div>
          <LegendaPartes partes={eu.partes} comExtras={d.extras} />
        </section>

        <section className="b2-cartao p-4" aria-labelledby="t-partes">
          <h2 id="t-partes" className="mb-3 text-[15px] font-bold">Quanto entrou de cada um</h2>
          <ListaPartes partes={eu.partes} comExtras={d.extras} comparar={{ rotulo: 'Na equipe', partes: equipe.partes }} />
        </section>

        {d.extras && (
          <section className="b2-cartao p-4" aria-labelledby="t-dica">
            <h2 id="t-dica" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="foguete" tamanho={18} className="text-b2-ouro-texto" />Extras e produtos</h2>
            <p className="mt-1 text-[14px] text-b2-suave">
              {meu.extras + meu.produtos > daEquipe.extras + daEquipe.produtos
                ? <>Extras e produtos são <strong className="text-b2-texto">{meu.extras + meu.produtos}%</strong> do que você fatura, acima da equipe ({daEquipe.extras + daEquipe.produtos}%). Continue oferecendo.</>
                : meu.extras + meu.produtos === daEquipe.extras + daEquipe.produtos
                ? <>Extras e produtos são <strong className="text-b2-texto">{meu.extras + meu.produtos}%</strong> do que você fatura, igual à equipe. Um extra a mais por dia já te coloca na frente.</>
                : <>Extras e produtos são <strong className="text-b2-texto">{meu.extras + meu.produtos}%</strong> do que você fatura. Na equipe, {daEquipe.extras + daEquipe.produtos}%. Ofereça um extra a cada cliente: é o jeito mais rápido de subir o mês.</>}
            </p>
            {anterior && (
              <p className="mt-1 text-[13px] text-b2-fraco">Em {nomeDoMes(anteriorMes!.mes)}: <span className="b2-num">{reais(anterior.partes.extras + anterior.partes.produtos)}</span> em extras e produtos; agora, <span className="b2-num">{reais(eu.partes.extras + eu.partes.produtos)}</span>.</p>
            )}
            <Link href={`${raiz}/vendas`} className="b2-botao-2 mt-3 w-full"><Icone nome="foguete" tamanho={18} />Abrir o Vender</Link>
          </section>
        )}

        {visitas > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-atend">
            <h2 id="t-atend" className="text-[15px] font-bold">Seus atendimentos</h2>
            <p className="mt-1 text-[14px] text-b2-suave">
              Clientes do clube: <strong className="b2-num text-b2-texto">{eu.visitasClube}</strong> ({Math.round((eu.visitasClube / visitas) * 100)}%) ·
              avulsos: <strong className="b2-num text-b2-texto">{eu.visitasAvulsas}</strong> ({100 - Math.round((eu.visitasClube / visitas) * 100)}%)
            </p>
          </section>
        )}

        <p className="text-center text-[12px] text-b2-fraco">Pelo relatório do sistema que o dono lança. Você vê só os seus números e a média da equipe.</p>
      </div>
    </main>
  )
}
