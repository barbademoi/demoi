import Link from 'next/link'
import {
  coberturaDe, montarClientes, melhoresClientes, candidatosAoClube, saudeDoClube, atrasado,
  retencaoDeNovos, comboInteligente, horarioFraco, diasEntre, type Cliente, type Visita,
} from '@/lib/bm2/clientes'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import ApagarClientes from './ApagarClientes'
import SubirRelatorios from './SubirRelatorios'
import TodosClientes, { type LinhaCliente } from './TodosClientes'

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

function Lista({ titulo, sub, itens, vazio }: { titulo: string; sub?: string; itens: { k: string; a: string; b: string; c?: string }[]; vazio: string }) {
  return (
    <section className="b2-cartao p-4">
      <h2 className="b2-titulo text-[17px] font-bold">{titulo}</h2>
      {sub && <p className="mt-0.5 text-[13px] text-b2-suave">{sub}</p>}
      {itens.length === 0 ? (
        <p className="mt-3 text-[13px] text-b2-fraco">{vazio}</p>
      ) : (
        <ul className="mt-2 divide-y divide-b2-borda">
          {itens.map((i) => (
            <li key={i.k} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{i.a}</span>
                {i.c && <span className="block truncate text-[12px] text-b2-suave">{i.c}</span>}
              </span>
              <span className="b2-num shrink-0 text-right text-[13px] text-b2-suave">{i.b}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Tela de clientes (dados já carregados). */
export default function TelaClientes({ visitas, hoje, preco }: { visitas: Visita[]; hoje: string; preco: number | null }) {
  const cob = coberturaDe(visitas)

  if (!cob) {
    return (
      <main className="b2-entra">
        <Cabecalho titulo="Clientes" subtitulo="Quem chamar, quem sumiu, quem vale o clube" voltar="/v2/mais" />
        <div className="space-y-4 px-4">
          <section className="b2-cartao p-5">
            <Icone nome="equipe" tamanho={28} className="text-b2-ouro-texto" />
            <h2 className="b2-titulo mt-3 text-[19px] font-bold">Suba os relatórios com o nome dos clientes</h2>
            <p className="mt-2 text-[14px] text-b2-suave">
              Quando o relatório do seu sistema traz o nome do cliente em cada atendimento (o de faturamento do Agenda Serviço traz), o BarberMeta passa a mostrar aqui quem está atrasado, os melhores clientes, quem vale o clube e quanto cada barbeiro segura de cliente novo. Os barbeiros recebem de manhã a lista de quem chamar, com a mensagem pronta.
            </p>
            <p className="mt-2 text-[13px] text-b2-fraco">
              Escolha os relatórios dos últimos 3 meses de uma vez (um arquivo por mês). Aqui o mês não é lançado: só entra o histórico de clientes. Os dados ficam só na sua barbearia, e você pode apagar quando quiser.
            </p>
            <div className="mt-4"><SubirRelatorios principal /></div>
          </section>
        </div>
      </main>
    )
  }

  const clientes = montarClientes(visitas, cob.fim)
  const melhores = melhoresClientes(clientes, cob.fim)
  const atrasados = clientes.filter(atrasado).sort((x, y) => y.gasto - x.gasto)
  const candidatos = candidatosAoClube(clientes, preco)
  const clube = saudeDoClube(clientes)
  const ret = retencaoDeNovos(clientes, cob)
  const combo = comboInteligente(visitas.filter((v) => diasEntre(v.data, cob.fim) <= 90))
  const fracos = [1, 2, 3, 4, 5, 6].map((d) => ({ d, f: horarioFraco(visitas.filter((v) => diasEntre(v.data, cob.fim) <= 56), d) })).filter((x) => x.f)
  const idade = diasEntre(cob.fim, hoje)
  const curto = cob.dias < 28
  const quem = (c: Cliente) => primeiroNome(c.barbeiroNome) || '—'
  const jaClube = new Set(visitas.filter((v) => v.assinatura).map((v) => v.chave))
  const todos: LinhaCliente[] = clientes
    .slice()
    .sort((x, y) => y.visitas - x.visitas || (x.ultima < y.ultima ? 1 : -1))
    .map((c) => ({
      chave: c.chave, nome: c.nome, barbeiro: c.barbeiroNome, visitas: c.visitas, intervalo: c.intervalo,
      ultima: c.ultima, diasSemVir: c.diasSemVir, assinante: c.assinante, jaFoiClube: jaClube.has(c.chave),
    }))
  const intervalos = clientes.map((c) => c.intervalo).filter((x): x is number => x != null).sort((a, b) => a - b)
  const voltaACada = intervalos.length >= 10 ? Math.round(intervalos[Math.floor(intervalos.length / 2)]) : null

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Clientes" subtitulo={`Relatórios de ${dataCurta(cob.inicio)} a ${dataCurta(cob.fim)}`} voltar="/v2/mais" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Clientes', String(clientes.length)],
              ['Assinantes ativos', String(clube.ativos)],
              ['Atrasados', curto ? '—' : String(atrasados.length)],
              ['Candidatos ao clube', String(candidatos.length)],
            ].map(([r, v]) => (
              <div key={r} className="rounded-xl bg-b2-sup2 p-3">
                <p className="text-[12px] text-b2-suave">{r}</p>
                <p className="b2-num text-[22px] font-extrabold">{v}</p>
              </div>
            ))}
          </div>
          {voltaACada != null && (
            <p className="mt-3 text-[13px] text-b2-suave">
              Quem volta, volta em média a cada <strong className="b2-num text-[rgb(var(--b2-texto))]">{voltaACada} dias</strong>.
            </p>
          )}
          {(curto || idade > 7) && (
            <p className="mt-3 flex items-start gap-2 text-[13px] text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
              {curto
                ? `Os relatórios cobrem só ${cob.dias} dias. Para saber quem está atrasado, suba pelo menos 4 semanas (o ideal são 3 meses).`
                : `O último relatório vai até ${dataCurta(cob.fim)}. Suba o relatório mais novo para a lista de quem chamar continuar certa.`}
            </p>
          )}
          <div className="mt-4 border-t border-b2-borda pt-4">
            <p className="mb-2 text-[13px] text-b2-suave">Suba mais meses ou o relatório mais novo (pode escolher vários). Não lança o mês; repetir um relatório não duplica.</p>
            <SubirRelatorios />
          </div>
        </section>

        <Link href="/v2/clientes/mensagens" className="b2-cartao flex items-center gap-3 p-4 transition-colors hover:bg-b2-sup2">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl b2-metal-fundo text-b2-sobre-ouro"><Icone nome="enviar" tamanho={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Mandar mensagem no WhatsApp</span>
            <span className="block text-[13px] text-b2-suave">{curto ? 'Fila com o texto pronto para novos, clube e campanhas' : `${atrasados.length} atrasados, novos e candidatos ao clube, com o texto pronto`}</span>
          </span>
          <Icone nome="seta" tamanho={18} className="shrink-0 text-b2-suave" />
        </Link>

        <TodosClientes clientes={todos} />

        {!curto && (
          <Lista
            titulo="Atrasados"
            sub="Passaram do tempo de voltar, pelo ritmo de cada um. Os barbeiros recebem esta lista de manhã."
            vazio="Ninguém atrasado agora."
            itens={atrasados.slice(0, 25).map((c) => ({ k: c.chave, a: c.nome, c: `${quem(c)} · costuma vir a cada ${Math.max(14, c.intervalo ?? 14)} dias`, b: `${c.diasSemVir} dias` }))}
          />
        )}

        <Lista
          titulo="Melhores clientes"
          sub="Os 30 que mais gastaram. ⚠ = atrasado."
          vazio="Ainda sem clientes com duas vindas."
          itens={melhores.map((c) => ({ k: c.chave, a: `${atrasado(c) ? '⚠ ' : ''}${c.nome}`, c: `${quem(c)} · ${c.visitas} vindas${c.assinante ? ' · clube' : ''}`, b: reais(c.gasto) }))}
        />

        <Lista
          titulo="Candidatos ao clube"
          sub={preco ? `Vieram 3+ vezes em 30 dias ou gastaram mais que o plano de ${reais(preco)}.` : 'Vieram 3 vezes ou mais nos últimos 30 dias.'}
          vazio="Nenhum candidato agora."
          itens={candidatos.slice(0, 20).map((c) => ({ k: c.chave, a: c.nome, c: quem(c), b: `${c.visitas30}× · ${reais(c.gasto30)}` }))}
        />

        <Lista
          titulo="Assinantes sumidos"
          sub="Assinantes há 30 dias ou mais sem vir: risco de cancelar."
          vazio={cob.dias < 30 ? 'Precisa de 30 dias de relatório para saber.' : 'Nenhum assinante sumido.'}
          itens={(cob.dias < 30 ? [] : clube.sumidos).slice(0, 20).map((c) => ({ k: c.chave, a: c.nome, c: quem(c), b: `${c.diasSemVir} dias` }))}
        />

        {ret.length > 0 && (
          <Lista
            titulo="Cliente novo que voltou"
            sub="Clientes novos entre 30 e 90 dias atrás: quantos fizeram a segunda visita."
            vazio=""
            itens={ret.map((r) => ({ k: r.nome, a: primeiroNome(r.nome), c: `${r.voltaram} de ${r.novos} voltaram`, b: `${Math.round((r.voltaram / r.novos) * 100)}%` }))}
          />
        )}

        {(combo || fracos.length > 0) && (
          <section className="b2-cartao p-4">
            <h2 className="b2-titulo text-[17px] font-bold">Ideias da agenda</h2>
            {combo && (
              <p className="mt-2 text-[14px]">
                ✂️ <strong>Combo:</strong> {combo.a} + {combo.b} saíram juntos {combo.vezes} vezes. Separados {reais(combo.precoA + combo.precoB)}; sugestão de combo por <strong className="b2-num">{reais(combo.preco)}</strong>.
              </p>
            )}
            {fracos.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-[14px]">
                {fracos.map(({ d, f }) => (
                  <li key={d}>🕐 <strong>{DIAS[d]}</strong>: pouco movimento das {f!.de}h às {f!.ate}h</li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="b2-cartao p-4">
          <h2 className="text-[13px] font-semibold text-b2-suave">Seus dados</h2>
          <p className="mt-1 text-[13px] text-b2-fraco">
            Guardamos nome do cliente, dia, hora, barbeiro e itens de cada atendimento dos relatórios que você sobe, só para a sua barbearia. Os barbeiros veem apenas os clientes deles, na lista do dia.
          </p>
          <div className="mt-3"><ApagarClientes /></div>
        </section>
      </div>
    </main>
  )
}
