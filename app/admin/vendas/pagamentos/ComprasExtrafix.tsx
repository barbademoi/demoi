'use client'

import { useState } from 'react'
import { Erro, Modal, useAcao, useAviso } from '@/components/tarefix/ui'
import { dataHoraSP, fimDaGarantia, implantacaoSalva, reaisDeCentavos } from '@/lib/tarefix/extrafixLancamento'
import { dataBR, linkWhatsapp, listaAoVivo, mensagemGravacao, textoAoVivo, whatsappsAoVivo, type CompraDaLista } from '@/lib/tarefix/extrafixCompraRegras'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'
import { aprovarCompraAcao, cancelarAcessoAcao, descartarCompraAcao, mensagemAcessoAcao, salvarConfigExtrafixAcao, testarCheckoutAcao } from './acoesExtrafix'

export type CompraTela = {
  id: string
  nome: string
  email: string
  whatsapp: string
  empresa: string
  payer_name: string | null
  status: string
  valor_centavos: number
  barbeiros: number | null
  /** hora do pedido */
  quando: string
  /** hora da aprovação (liberada/reembolsada) */
  aprovadoEm: string | null
  implantacao: string | null
  simulado: boolean
  origem: string | null
  forma: 'pix' | 'cartao' | 'checkout'
  /** link do checkout da InfinitePay (para mandar a quem não pagou) */
  checkoutUrl: string | null
  /** liberada sozinha depois do pagamento (sem o Aprovar) */
  liberadaAuto: boolean
  /** e-mail com o login: quando saiu, ou o erro */
  emailAcesso: { em: string | null; erro: string | null }
  /** pagamento conferido na InfinitePay */
  pago: { em: string; centavos: number | null; metodo: string | null; parcelas: number | null; comprovante: string | null } | null
}

type Config = { video: string; pix_chave: string; pix_nome: string; pix_cidade: string; link_cartao: string; infinitepay_tag: string }

/** verde do dinheiro da Demôi Fire (pago, valor) */
const VERDE = 'rgb(var(--fire-verde))'

const zapBonito = (v: string) => {
  const d = v.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : v
}

const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
const implantacaoDe = (c: CompraTela) => implantacaoSalva(c.implantacao, new Date(c.quando))

/** Como pagou: "Pix (InfinitePay)", "Cartão 3x", "Pix" (manual) ou "não pagou". */
function formaDe(c: CompraTela): string {
  if (c.pago) return rotuloMetodo(c.pago.metodo, c.pago.parcelas)
  if (c.forma === 'checkout') return 'não pagou'
  return c.forma === 'cartao' ? 'cartão' : 'Pix'
}

function Etiqueta({ children, forte }: { children: React.ReactNode; forte?: boolean }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${forte ? 'bg-tf-texto text-tf-fundo' : 'bg-tf-fundo text-tf-suave'}`}>{children}</span>
}

/** Demôi Fire · Pagamentos: compras do Extrafix (aprovar, garantia, ao vivo, aula de como usar e configuração). */
export function ComprasExtrafix({ compras, config, erroCheckout }: { compras: CompraTela[]; config: Config; erroCheckout: { texto: string; em: string } | null }) {
  // pagas na InfinitePay primeiro (é só aprovar); depois as do Pix manual; por último quem abriu o checkout e não pagou
  const ordem = (c: CompraTela) => (c.pago ? 0 : c.forma === 'checkout' ? 2 : 1)
  const pendentes = compras.filter((c) => c.status === 'pendente').sort((a, b) => ordem(a) - ordem(b))
  const pagas = pendentes.filter((c) => c.pago).length
  const aprovadas = compras.filter((c) => c.status === 'liberada')
  // acesso cancelado pela garantia: o dinheiro é devolvido à parte (InfinitePay ou banco)
  const canceladas = compras.filter((c) => c.status === 'reembolsada')
  const lista: CompraDaLista[] = compras.map((c) => ({ dono: c.nome, barbearia: c.empresa, whatsapp: c.whatsapp, implantacao: implantacaoDe(c), status: c.status }))
  const doAoVivo = listaAoVivo(lista)
  // a aula de como usar vai pra todos os aprovados (a live não foi gravada)
  const daGravacao = aprovadas
  const [aprovada, setAprovada] = useState<{ mensagem: string; linkWhats: string; nome: string; senha: string | null; emailEnviado: boolean; titulo: string } | null>(null)
  const [cfg, setCfg] = useState<Config>(config)
  const [linkTeste, setLinkTeste] = useState<string | null>(null)
  const acao = useAcao()
  const aviso = useAviso()
  const hoje = hojeSP()

  async function copiar(t: string, ok = 'Copiado') {
    try {
      await navigator.clipboard.writeText(t)
      aviso.mostrar(ok)
    } catch {
      prompt('Copie:', t)
    }
  }

  // um toque: sem confirmação (o pagamento já foi conferido no banco)
  function aprovar(c: CompraTela) {
    acao.rodar(async () => {
      const r = await aprovarCompraAcao(c.id)
      if (r.ok) setAprovada({ mensagem: r.mensagem, linkWhats: r.linkWhats, nome: r.nome, senha: r.senha, emailEnviado: r.emailEnviado, titulo: 'Compra aprovada ✅' })
      return r
    })
  }

  function verMensagem(c: CompraTela) {
    acao.rodar(async () => {
      const r = await mensagemAcessoAcao(c.id)
      if (r.ok) setAprovada({ mensagem: r.mensagem, linkWhats: r.linkWhats, nome: r.nome, senha: r.senha, emailEnviado: r.emailEnviado, titulo: 'Mensagem do acesso' })
      return r
    })
  }

  function testarCheckout() {
    setLinkTeste(null)
    acao.rodar(async () => {
      const r = await testarCheckoutAcao()
      if (r.ok) setLinkTeste(r.url)
      return r
    })
  }

  function cancelar(c: CompraTela) {
    // este botão NÃO devolve o dinheiro: só tira o acesso. A devolução é na InfinitePay (ou no banco, no Pix manual).
    const onde = c.pago ? 'no app da InfinitePay (abra essa venda e devolva o valor)' : 'no banco (devolva o Pix)'
    const valor = reaisDeCentavos(c.pago?.centavos ?? c.valor_centavos)
    if (!window.confirm(`Cancelar o acesso da ${c.empresa} (${c.nome})?\n\nO Extrafix sai da conta na hora.\n\nATENÇÃO: o dinheiro NÃO volta sozinho. Depois, devolva ${valor} ${onde}.`)) return
    acao.rodar(() => cancelarAcessoAcao(c.id), () => aviso.mostrar(c.pago ? 'Acesso cancelado. Agora devolva o dinheiro no app da InfinitePay.' : 'Acesso cancelado. Agora devolva o Pix no banco.'))
  }

  return (
    <section id="compras-extrafix" className="mb-8 scroll-mt-20 space-y-4">
      <div className="rounded-2xl border-2 p-4 sm:p-5" style={{ borderColor: `${VERDE}66`, background: `${VERDE}0D` }}>
        <h2 className="text-xl font-extrabold">
          Compras Extrafix pendentes <span style={{ color: VERDE }}>({pendentes.length})</span>
          {pagas > 0 && <span className="ml-2 align-middle text-base font-bold" style={{ color: VERDE }}>· {pagas} paga{pagas > 1 ? 's' : ''}</span>}
        </h2>
        <p className="mt-1 text-sm text-tf-suave">
          Quem paga na InfinitePay é liberado sozinho (conta + login por e-mail) e vai direto para as aprovadas. Aqui ficam só as que precisam de você: Pix manual (confira no banco), quem não pagou e algum pagamento que não deu para liberar.
        </p>

        {pendentes.length === 0 ? (
          <p className="mt-4 rounded-xl bg-tf-card px-4 py-3 text-sm text-tf-suave">Nenhuma compra esperando aprovação.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {pendentes.map((c) => (
              <li key={c.id} className="tf-cartao p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-extrabold">
                      {c.empresa}
                      {c.simulado && (
                        <span className="ml-2 align-middle">
                          <Etiqueta forte>teste</Etiqueta>
                        </span>
                      )}
                    </p>
                    <p className="text-sm">
                      {c.nome} ·{' '}
                      <a className="font-bold underline" style={{ color: VERDE }} href={linkWhatsapp(c.whatsapp, `Oi, ${c.nome.split(' ')[0]}! Aqui é o Carlos, do Extrafix.`)} target="_blank" rel="noopener noreferrer">
                        {zapBonito(c.whatsapp)}
                      </a>
                    </p>
                    <p className="truncate text-sm text-tf-suave">{c.email}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-black" style={{ color: VERDE }}>
                      {reaisDeCentavos(c.valor_centavos)}
                    </p>
                    <p className="text-sm font-bold" style={c.pago ? { color: VERDE } : c.forma === 'checkout' ? { color: 'rgb(var(--fire-alerta))' } : undefined}>
                      {c.pago ? `✅ Pago · ${formaDe(c)}` : c.forma === 'checkout' ? '⏳ Não pagou ainda' : c.forma === 'cartao' ? '💳 Cartão' : 'Pix'}
                    </p>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-tf-suave">Pedido</dt>
                    <dd className="font-bold">{dataHoraSP(new Date(c.quando))}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tf-suave">Equipe</dt>
                    <dd className="font-bold">{c.barbeiros ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tf-suave">Implantação</dt>
                    <dd className="font-bold">{implantacaoDe(c) === 'ao-vivo' ? 'ao vivo' : 'gravação'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tf-suave">Origem</dt>
                    <dd className="truncate font-bold">{c.origem ?? '—'}</dd>
                  </div>
                </dl>
                {c.payer_name && (
                  <p className="mt-2 text-sm">
                    Pix no nome de: <b>{c.payer_name}</b>
                  </p>
                )}
                {c.pago && (
                  <p className="mt-2 rounded-xl px-3 py-2 text-sm" style={{ background: `${VERDE}14` }}>
                    Pago na InfinitePay em <b>{dataHoraSP(new Date(c.pago.em))}</b>
                    {c.pago.centavos ? ` · ${reaisDeCentavos(c.pago.centavos)}` : ''}
                    {c.pago.comprovante && (
                      <>
                        {' · '}
                        <a className="font-bold underline" href={c.pago.comprovante} target="_blank" rel="noopener noreferrer">
                          comprovante
                        </a>
                      </>
                    )}
                  </p>
                )}
                {!c.pago && c.forma === 'checkout' && (
                  <div className="mt-2 rounded-xl bg-tf-fundo px-3 py-2 text-sm">
                    <p className="text-tf-suave">Abriu o checkout e ainda não pagou (desistiu, ou o Pix ainda não caiu).</p>
                    {c.checkoutUrl && (
                      <a
                        className="mt-1 inline-block font-bold underline"
                        style={{ color: VERDE }}
                        href={linkWhatsapp(c.whatsapp, `Oi, ${c.nome.split(' ')[0]}! Aqui é o Carlos, do Extrafix. Vi que você começou o pedido. Aqui o link pra finalizar (Pix ou cartão): ${c.checkoutUrl}`)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Mandar o link do pagamento no WhatsApp
                      </a>
                    )}
                  </div>
                )}
                <div className="mt-3 flex items-center gap-3">
                  {!c.pago && c.forma === 'checkout' ? (
                    <button
                      type="button"
                      className="tf-botao2 flex-1"
                      disabled={acao.pendente}
                      onClick={() => window.confirm(`A InfinitePay ainda não confirmou o pagamento da ${c.empresa}. Aprovar mesmo assim?`) && aprovar(c)}
                    >
                      Aprovar mesmo assim
                    </button>
                  ) : (
                    <button type="button" className="tf-botao flex-1" style={{ background: VERDE }} disabled={acao.pendente} onClick={() => aprovar(c)}>
                      {acao.pendente ? 'Aprovando…' : 'Aprovar'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-sm font-bold text-tf-suave underline"
                    disabled={acao.pendente}
                    onClick={() => window.confirm(`Descartar a compra da ${c.empresa}? (use quando o pagamento não caiu ou é teste)`) && acao.rodar(() => descartarCompraAcao(c.id), () => aviso.mostrar('Compra descartada'))}
                  >
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          <Erro texto={acao.erro} />
        </div>
      </div>

      {/* ao vivo */}
      <div className="tf-cartao p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-extrabold">Implantação ao vivo ({doAoVivo.length})</p>
          <button type="button" className="tf-botao2" disabled={!doAoVivo.length} onClick={() => copiar(whatsappsAoVivo(lista), `${doAoVivo.length} WhatsApps copiados`)}>
            Copiar WhatsApps do ao vivo
          </button>
        </div>
        <p className="mt-1 text-sm text-tf-suave">Aprovados que fizeram o pedido até segunda, 07/12, às 8h. Um WhatsApp por linha, pra mandar o link do Meet.</p>
        {doAoVivo.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm font-bold">Ver a lista</summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-tf-fundo p-3 text-sm">{textoAoVivo(lista)}</pre>
            <button type="button" className="mt-2 text-sm font-bold underline" onClick={() => copiar(textoAoVivo(lista), 'Lista copiada')}>
              Copiar com os nomes
            </button>
          </details>
        )}
      </div>

      {/* aula de como usar */}
      {cfg.video.trim() && daGravacao.length > 0 && (
        <details className="tf-cartao p-4">
          <summary className="cursor-pointer font-extrabold">Mandar a aula de como usar ({daGravacao.length})</summary>
          <p className="mt-1 text-sm text-tf-suave">Todos os compradores aprovados. Toque em WhatsApp para abrir a mensagem pronta.</p>
          <ul className="mt-3 divide-y divide-tf-borda">
            {daGravacao.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  <b>{c.nome}</b> · {c.empresa}
                </span>
                <a className="shrink-0 font-bold underline" style={{ color: VERDE }} href={linkWhatsapp(c.whatsapp, mensagemGravacao(cfg.video.trim()))} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* aprovadas + garantia */}
      <details className="tf-cartao p-4">
        <summary className="cursor-pointer font-extrabold">
          Compras aprovadas ({aprovadas.length}) · garantia de 30 dias
        </summary>
        {aprovadas.length === 0 ? (
          <p className="mt-3 text-sm text-tf-suave">Nenhuma ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-tf-borda">
            {aprovadas.map((c) => {
              const fimGarantia = fimDaGarantia(new Date(c.aprovadoEm ?? c.quando))
              const naGarantia = hoje <= fimGarantia
              return (
                <li key={c.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-extrabold">
                        {c.empresa} <span className="font-normal text-tf-suave">· {c.nome}</span>
                      </p>
                      <p className="mt-1 flex flex-wrap gap-1">
                        <Etiqueta>
                          {reaisDeCentavos(c.valor_centavos)} · {formaDe(c)}
                        </Etiqueta>
                        {c.liberadaAuto && <Etiqueta>liberado sozinho</Etiqueta>}
                        {c.emailAcesso.em ? <Etiqueta>e-mail enviado ✓</Etiqueta> : c.emailAcesso.erro ? <Etiqueta forte>e-mail falhou</Etiqueta> : null}
                        <Etiqueta>{implantacaoDe(c) === 'ao-vivo' ? 'ao vivo' : 'gravação'}</Etiqueta>
                        {c.origem && <Etiqueta>{c.origem}</Etiqueta>}
                        {c.simulado && <Etiqueta forte>teste</Etiqueta>}
                      </p>
                    </div>
                    <p className={`shrink-0 text-xs font-bold ${naGarantia ? '' : 'text-tf-suave'}`} style={naGarantia ? { color: VERDE } : undefined}>
                      {naGarantia ? `Na garantia até ${dataBR(fimGarantia).slice(0, 5)}` : 'Garantia encerrada'}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button type="button" className="text-xs font-bold underline" style={{ color: VERDE }} disabled={acao.pendente} onClick={() => verMensagem(c)}>
                      Mensagem do acesso (WhatsApp)
                    </button>
                    {naGarantia && (
                      <button type="button" className="text-xs font-bold text-fire-vermelho underline" disabled={acao.pendente} onClick={() => cancelar(c)}>
                        Cancelar acesso (garantia)
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </details>

      {canceladas.length > 0 && (
        <details className="tf-cartao p-4">
          <summary className="cursor-pointer font-extrabold">Acesso cancelado pela garantia ({canceladas.length})</summary>
          <p className="mt-1 text-sm text-tf-suave">
            Cancelar o acesso não devolve o dinheiro. Devolva cada uma no app da InfinitePay (abra a venda e devolva o valor) ou, no Pix manual, pelo banco.
          </p>
          <ul className="mt-3 divide-y divide-tf-borda">
            {canceladas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <b>{c.empresa}</b> <span className="text-tf-suave">· {c.nome}</span>
                  <span className="block text-xs text-tf-suave">
                    {reaisDeCentavos(c.pago?.centavos ?? c.valor_centavos)} · {formaDe(c)}
                    {c.aprovadoEm ? ` · cancelado em ${new Date(c.aprovadoEm).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })}` : ''}
                    {c.simulado ? ' · teste' : ''}
                  </span>
                </span>
                {c.pago?.comprovante && (
                  <a className="shrink-0 text-xs font-bold underline" style={{ color: VERDE }} href={c.pago.comprovante} target="_blank" rel="noopener noreferrer">
                    comprovante
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* configuração */}
      <details className="tf-cartao p-4">
        <summary className="cursor-pointer font-extrabold">Configuração do Extrafix (checkout, aula, Pix e cartão)</summary>
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            acao.rodar(async () => {
              const r = await salvarConfigExtrafixAcao(cfg)
              if (r.ok) aviso.mostrar(r.avisados ? `Salvo · aula avisada em ${r.avisados} celular(es)` : 'Configuração salva')
              return r
            })
          }}
        >
          <div className="rounded-xl border border-tf-borda p-3">
            <label className="tf-rotulo" htmlFor="cfg-tag">
              InfiniteTag da InfinitePay (checkout com Pix e cartão)
            </label>
            <input
              id="cfg-tag"
              className="tf-campo"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="seunome (sem o $)"
              value={cfg.infinitepay_tag}
              onChange={(e) => setCfg({ ...cfg, infinitepay_tag: e.target.value })}
            />
            <p className="mt-1 text-xs text-tf-suave">
              Com a tag, o botão da página de compra abre o checkout da InfinitePay (Pix ou cartão em até 12x) com o valor da hora, e o pagamento cai sozinho aqui como “Pago”. Antes, no app da InfinitePay: Configurações do Checkout → <b>Habilitar checkout integrado</b>. Vazio: a página usa o Pix e o link de cartão abaixo.
            </p>
            {erroCheckout && (
              <p className="mt-2 rounded-lg bg-fire-vermelho/10 px-3 py-2 text-xs text-red-200">
                Último erro do checkout ({dataHoraSP(new Date(erroCheckout.em))}): {erroCheckout.texto}
              </p>
            )}
            {config.infinitepay_tag && (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button type="button" className="tf-botao2" disabled={acao.pendente} onClick={testarCheckout}>
                  Testar o checkout (R$ 1,00)
                </button>
                {linkTeste && (
                  <a className="font-bold underline" style={{ color: VERDE }} href={linkTeste} target="_blank" rel="noopener noreferrer">
                    Abrir o checkout de teste
                  </a>
                )}
              </div>
            )}
            {linkTeste && <p className="mt-1 text-xs text-tf-suave">Pagando o R$ 1,00, o pedido “Teste do checkout” fica “Pago” aqui e o aviso chega no celular. Depois é só descartar.</p>}
          </div>
          <div>
            <label className="tf-rotulo" htmlFor="cfg-video">
              Link da aula de como usar (YouTube)
            </label>
            <input id="cfg-video" className="tf-campo" inputMode="url" placeholder="https://youtu.be/…" value={cfg.video} onChange={(e) => setCfg({ ...cfg, video: e.target.value })} />
            <p className="mt-1 text-xs text-tf-suave">Pode ser vídeo não listado. Enquanto estiver vazio, o app mostra o selo “Em breve: aulas de como usar”. Ao salvar pela primeira vez, a aula aparece dentro do app (no topo da tela de vendas, com o player do YouTube) e todos os compradores recebem o aviso no celular. As próximas aprovações já levam o link.</p>
          </div>
          <div>
            <label className="tf-rotulo" htmlFor="cfg-cartao">
              Link de pagamento no cartão
            </label>
            <input id="cfg-cartao" className="tf-campo" inputMode="url" placeholder="https://…" value={cfg.link_cartao} onChange={(e) => setCfg({ ...cfg, link_cartao: e.target.value })} />
            <p className="mt-1 text-xs text-tf-suave">Só vale sem a InfiniteTag. Vazio: o botão “Prefere cartão?” some da página de compra.</p>
          </div>
          <div>
            <label className="tf-rotulo" htmlFor="cfg-chave">
              Chave Pix de reserva (gera o QR com o valor certo, sem a InfiniteTag)
            </label>
            <input id="cfg-chave" className="tf-campo" placeholder="e-mail, CPF, CNPJ, aleatória ou +55 telefone" value={cfg.pix_chave} onChange={(e) => setCfg({ ...cfg, pix_chave: e.target.value })} />
            <p className="mt-1 text-xs text-tf-suave">Telefone: escreva com +55 ou com parênteses, ex.: (35) 99999-9999.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="tf-rotulo" htmlFor="cfg-nome">
                Nome de quem recebe
              </label>
              <input id="cfg-nome" className="tf-campo" maxLength={60} value={cfg.pix_nome} onChange={(e) => setCfg({ ...cfg, pix_nome: e.target.value })} />
            </div>
            <div>
              <label className="tf-rotulo" htmlFor="cfg-cidade">
                Cidade
              </label>
              <input id="cfg-cidade" className="tf-campo" maxLength={40} value={cfg.pix_cidade} onChange={(e) => setCfg({ ...cfg, pix_cidade: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="tf-botao w-full sm:w-auto" disabled={acao.pendente}>
            Salvar
          </button>
        </form>
      </details>

      <Modal aberto={Boolean(aprovada)} aoFechar={() => setAprovada(null)} titulo={aprovada?.titulo ?? 'Compra aprovada ✅'}>
        {aprovada && (
          <div className="space-y-3">
            <p className="text-sm text-tf-suave">
              {aprovada.emailEnviado ? `O login já foi para o e-mail de ${aprovada.nome}. Se quiser, mande também no WhatsApp:` : `Acesso liberado por 365 dias. Mande a mensagem para ${aprovada.nome}:`}
            </p>
            <textarea readOnly rows={12} value={aprovada.mensagem} className="tf-campo h-auto py-3 text-sm leading-relaxed" onFocus={(e) => e.currentTarget.select()} />
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className="tf-botao2" onClick={() => copiar(aprovada.mensagem, 'Mensagem copiada')}>
                Copiar mensagem
              </button>
              <a className="tf-botao text-center" href={aprovada.linkWhats} target="_blank" rel="noopener noreferrer">
                Abrir o WhatsApp dele
              </a>
            </div>
            {aprovada.senha && !aprovada.emailEnviado && <p className="text-xs text-tf-suave">O e-mail não saiu: mande a mensagem no WhatsApp.</p>}
          </div>
        )}
      </Modal>
      {aviso.elemento}
    </section>
  )
}
