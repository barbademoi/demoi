import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { reais } from '@/lib/bm2/formato'
import type { Publico } from '@/lib/bm2/disparos'
import SubirTelefones from './SubirTelefones'
import ApagarTelefones from './ApagarTelefones'

export interface CartaoPublico {
  publico: Publico
  titulo: string
  sub: string
  prontos: number
  semTelefone: number
  recentes: number
}

export interface LinhaFila {
  id: string
  titulo: string
  criadoEm: string
  total: number
  enviados: number
  pendentes: number
  voltaram: number
  valor: number
  aguardando: number
}

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const quando = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })

const ICONE: Record<Publico, 'relogio' | 'estrela' | 'presente' | 'enviar'> = {
  sumidos: 'relogio',
  novos: 'estrela',
  clube: 'presente',
  campanha: 'enviar',
}

export default function TelaMensagens(p: {
  telefones: number
  sairam: number
  ligados: number
  clientesHistorico: number
  fimRelatorio: string | null
  cartoes: CartaoPublico[]
  filas: LinhaFila[]
}) {
  const semTelefones = p.telefones === 0
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Mensagens para clientes" subtitulo="Fila de WhatsApp com a mensagem pronta" voltar="/v2/clientes" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-b2-sup2 text-b2-ouro-texto"><Icone nome="arquivo" tamanho={20} /></span>
            <div className="min-w-0">
              <h2 className="b2-titulo text-[17px] font-bold">Telefones dos clientes</h2>
              {semTelefones ? (
                <p className="mt-1 text-[14px] text-b2-suave">
                  Suba a lista de clientes do seu sistema com o telefone. No Agenda Serviço: <strong>Clientes → Exportar</strong> (CSV ou Excel). Exporte a lista inteira, sem filtro de data.
                </p>
              ) : (
                <p className="mt-1 text-[14px] text-b2-suave">
                  <strong className="b2-num text-b2-texto">{p.telefones}</strong> com telefone
                  {p.clientesHistorico > 0 && <> · <strong className="b2-num text-b2-texto">{p.ligados}</strong> ligados ao histórico de {p.clientesHistorico} clientes</>}
                  {p.sairam > 0 && <> · {p.sairam} pediram para sair</>}
                </p>
              )}
            </div>
          </div>
          {!semTelefones && p.clientesHistorico > 0 && p.ligados < p.clientesHistorico * 0.6 && (
            <p className="mt-3 flex items-start gap-2 text-[13px] text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
              Muitos clientes do histórico ainda estão sem telefone. Exporte a lista inteira de clientes do sistema e suba de novo: o mesmo telefone só atualiza.
            </p>
          )}
          <div className="mt-4"><SubirTelefones principal={semTelefones} /></div>
          {!p.fimRelatorio && (
            <p className="mt-3 text-[13px] text-b2-fraco">
              Para saber quem sumiu, quem é novo e quem vale o clube, suba também os relatórios de faturamento com o nome dos clientes em{' '}
              <Link href="/v2/clientes" className="font-semibold text-b2-ouro-texto underline-offset-2 hover:underline">Clientes</Link>.
            </p>
          )}
        </section>

        <section>
          <h2 className="b2-titulo px-1 pb-2 text-[17px] font-bold">Para quem mandar</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {p.cartoes.map((c) => (
              <Link key={c.publico} href={`/v2/clientes/mensagens/novo?publico=${c.publico}`} className="b2-cartao block p-4 transition-colors hover:bg-b2-sup2">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5">
                    <Icone nome={ICONE[c.publico]} tamanho={20} className="text-b2-ouro-texto" />
                    <span className="text-[16px] font-bold">{c.titulo}</span>
                  </span>
                  <span className="b2-num text-[22px] font-extrabold">{c.prontos}</span>
                </div>
                <p className="mt-1.5 text-[13px] text-b2-suave">{c.sub}</p>
                {(c.semTelefone > 0 || c.recentes > 0) && (
                  <p className="mt-1.5 text-[12px] text-b2-fraco">
                    {[c.semTelefone ? `${c.semTelefone} sem telefone` : '', c.recentes ? `${c.recentes} receberam há menos de 14 dias` : ''].filter(Boolean).join(' · ')}
                  </p>
                )}
                <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-b2-ouro-texto">
                  Montar a fila <Icone nome="seta" tamanho={14} />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {p.filas.length > 0 && (
          <section className="b2-cartao p-4">
            <h2 className="b2-titulo text-[17px] font-bold">Filas e resultado</h2>
            <p className="mt-0.5 text-[13px] text-b2-suave">
              Voltou = veio até 30 dias depois da mensagem, pelos relatórios que você sobe{p.fimRelatorio ? ` (vão até ${dataCurta(p.fimRelatorio)})` : ''}.
            </p>
            <ul className="mt-2 divide-y divide-b2-borda">
              {p.filas.map((f) => (
                <li key={f.id} className="py-3">
                  <Link href={`/v2/clientes/mensagens/${f.id}`} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold">{f.titulo} · {quando(f.criadoEm)}</span>
                      <span className="block text-[12px] text-b2-suave">
                        {f.enviados} de {f.total} mandadas{f.pendentes > 0 ? ` · faltam ${f.pendentes}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      {f.enviados === 0 ? (
                        <span className="text-[13px] font-semibold text-b2-ouro-texto">{f.pendentes > 0 ? 'Começar' : '—'}</span>
                      ) : f.aguardando === f.enviados ? (
                        <span className="block text-[12px] leading-tight text-b2-fraco">aguarda o<br />relatório</span>
                      ) : (
                        <>
                          <span className="b2-num block text-[15px] font-extrabold text-b2-bom-texto">{f.voltaram} voltaram</span>
                          {f.valor > 0 && <span className="b2-num block text-[12px] text-b2-suave">{reais(f.valor)}</span>}
                        </>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="b2-cartao p-4">
          <h2 className="b2-titulo text-[17px] font-bold">Como funciona</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[14px] text-b2-suave">
            <li>Escolha o público e ajuste a mensagem. O nome de cada cliente entra sozinho.</li>
            <li>Toque em <strong>Abrir no WhatsApp</strong>: a conversa abre com o texto pronto. Mande e volte para o próximo.</li>
            <li>Quem responder SAIR, marque <strong>Pediu para sair</strong>: não entra mais em nenhuma lista.</li>
            <li>Depois, suba o relatório dos próximos dias e veja aqui quem voltou e quanto gastou.</li>
          </ol>
          <p className="mt-3 flex items-start gap-2 text-[13px] text-b2-fraco">
            <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
            Mande do WhatsApp da barbearia e no máximo uns 50 por dia. Mensagem curta, com o nome, para quem já é cliente: assim o número não corre risco de bloqueio. Quem recebeu fica 14 dias fora das listas.
          </p>
        </section>

        {!semTelefones && (
          <section className="b2-cartao p-4">
            <h2 className="text-[13px] font-semibold text-b2-suave">Seus dados</h2>
            <p className="mt-1 text-[13px] text-b2-fraco">
              Guardamos nome e telefone dos clientes só para a sua barbearia, para montar as filas. O BarberMeta não manda mensagem sozinho: quem manda é você, pelo seu WhatsApp.
            </p>
            <div className="mt-3"><ApagarTelefones /></div>
          </section>
        )}
      </div>
    </main>
  )
}
