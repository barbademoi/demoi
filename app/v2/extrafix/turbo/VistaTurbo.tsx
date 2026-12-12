import Link from 'next/link'
import { chaveServico } from '@/lib/bm2/turbo'
import type { telaDoTurbo } from '@/lib/bm2/turboServidor'
import Icone from '@/components/bm2/Icone'
import { BotaoLigar, EscolherServico } from './Controles'

const dia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** O que a tela Pontos do Turbo mostra (os dados vêm de telaDoTurbo). */
export default function VistaTurbo({ t }: { t: Awaited<ReturnType<typeof telaDoTurbo>> }) {
  const servicos = t.servicos.map((s) => ({ chave: chaveServico(s.nome), nome: s.nome, pontos: s.pontos })).sort((a, c) => a.nome.localeCompare(c.nome))
  const ligado = Boolean(t.ligacao?.ativo)
  const semLigacao = t.barbeiros.filter((x) => !x.ligado)

  return (
    <div className="space-y-4">
      <section className="b2-cartao b2-brilho p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl b2-metal-fundo text-b2-sobre-ouro"><Icone nome="foguete" tamanho={22} /></span>
          <div className="min-w-0">
            <h2 className="b2-titulo text-[18px] font-bold">Cada venda de extra já vira ponto</h2>
            <p className="mt-1 text-[13px] text-b2-suave">
              {ligado ? `Ligado desde ${dia(t.ligacao!.desde)}. Os dias antes disso ficaram como estavam.` : 'Ainda não está ligado nesta barbearia.'}
            </p>
          </div>
        </div>
        <ul className="mt-4 space-y-2 text-[13.5px]">
          <li className="flex gap-2"><Icone nome="ok" tamanho={16} className="mt-0.5 shrink-0 text-b2-ouro-texto" />O barbeiro toca “vendi” uma vez: a venda entra e os pontos da campanha sobem na hora.</li>
          <li className="flex gap-2"><Icone nome="ok" tamanho={16} className="mt-0.5 shrink-0 text-b2-ouro-texto" />Se ele lançar os pontos na tela dele, a venda também entra. Nunca conta em dobro.</li>
          <li className="flex gap-2"><Icone nome="ok" tamanho={16} className="mt-0.5 shrink-0 text-b2-ouro-texto" />Ao salvar o relatório do sistema no Lançar, as vendas são conferidas: a que faltou entra, a que sobrou sai, e cada barbeiro recebe o aviso.</li>
        </ul>
        {!ligado && (t.temPlanoDeVendas ? <BotaoLigar /> : <p className="mt-4 text-[13px] text-b2-alerta-texto">Monte o catálogo de extras e o plano de vendas da equipe primeiro (abas Catálogo e Planos).</p>)}
      </section>

      {ligado && (
        <section className="b2-cartao overflow-hidden">
          <h2 className="px-4 pb-1 pt-4 font-semibold">Em que serviço cada extra pontua</h2>
          <p className="px-4 pb-2 text-[12px] text-b2-suave">
            {servicos.length > 0 ? 'Achamos pelo nome. Se algum estiver errado, troque aqui: vale do próximo lançamento em diante.' : 'A campanha de pontos deste mês ainda não foi montada.'}
          </p>
          {t.linhas.length === 0 ? (
            <p className="px-4 pb-4 text-[13px] text-b2-suave">Nenhum extra no catálogo ainda.</p>
          ) : (
            <ul className="divide-y divide-b2-borda">
              {t.linhas.map((l) => (
                <li key={l.catalogoId} className="px-4 py-3">
                  <p className="flex items-center justify-between gap-2 text-[14px] font-medium">
                    <span className="min-w-0 truncate">{l.extra}</span>
                    <span className="shrink-0 text-[11px] text-b2-fraco">{l.natureza === 'produto' ? 'produto' : 'serviço'}{l.manual ? ' · escolhido por você' : ''}</span>
                  </p>
                  {servicos.length > 0 && <EscolherServico catalogoId={l.catalogoId} extra={l.extra} atual={l.servicoChave} servicos={servicos} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {ligado && t.barbeiros.length > 0 && (
        <section className="b2-cartao p-4">
          <h2 className="font-semibold">Barbeiros</h2>
          <p className="mt-1 text-[12px] text-b2-suave">
            {semLigacao.length === 0 ? 'Todos ligados: as vendas de cada um vão para os pontos dele.' : `${semLigacao.length} sem ligação: as vendas não viram pontos até ligar.`}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {t.barbeiros.map((x) => (
              <li key={x.nome} className={`rounded-full px-3 py-1 text-[12.5px] ${x.ligado ? 'bg-b2-sup2' : 'bg-b2-alerta/10 text-b2-alerta-texto'}`}>
                {x.nome.split(' ')[0]}{x.ligado ? '' : ' · sem ligação'}
              </li>
            ))}
          </ul>
          {semLigacao.length > 0 && (
            <Link href="/v2/placar" className="b2-botao-2 mt-3 w-full">Ligar no Placar da equipe</Link>
          )}
        </section>
      )}
    </div>
  )
}
