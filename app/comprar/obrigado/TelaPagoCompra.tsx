import { infoDaCompra, type ProdutoCompra } from '@/lib/compra/produtos'
import { NOME_APP, dataDaUnidade, nomeDosApps } from '@/lib/tarefix/unidades'
import { ABRIR_ITEM, SUPORTE_COMPRA, ZAP_SUPORTE_COMPRA, itemComValidade } from '@/lib/compra/email'
import { ITEM, nomeDoCombo } from '@/lib/compra/combo'
import { IconeItem } from '@/components/comprar/IconeItem'
import type { PedidoCompra } from '@/lib/compra/pedido'
import { AtualizarSozinho } from '@/app/extrafix/comprar/obrigado/AtualizarSozinho'
import { Copiar } from '@/app/extrafix/comprar/obrigado/Copiar'

/**
 * Tela "Pagamento aprovado" do checkout próprio (Tarefix, unidade extra,
 * BarberMeta e Plus).
 * O MESMO PADRÃO DO EXTRAFIX para todos: o login na tela (e-mail + senha
 * provisória, ou "a mesma que você já usa"), o botão de entrar, o aviso de
 * que o login também foi por e-mail, o passo de colocar o app na tela inicial
 * e o comprovante.
 */

export function Suporte() {
  return (
    <a className="block text-center text-sm underline text-white/60" href={ZAP_SUPORTE_COMPRA} target="_blank" rel="noopener noreferrer">
      Alguma dúvida? Me chama no WhatsApp {SUPORTE_COMPRA}
    </a>
  )
}

 /** A esteira: depois de liberar, mostra os combos de cliente (a loja diz se ainda falta algum app). */
export function MaisApps() {
  return (
    <a className="block rounded-2xl border border-dashed border-white/25 px-5 py-4 text-center text-sm leading-relaxed text-white/80 transition hover:border-white/45" href="/comprar/apps?o=obrigado">
      <b className="text-white">Quer os outros apps também?</b> Cliente leva com desconto: 15% em 2 apps, 20% em 3 ou mais. <span className="underline">Ver os combos</span>
    </a>
  )
}

const INSTALAR = '(iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app)'

/** O passo depois de entrar, por produto. */
function passo(produto: ProdutoCompra, senhaNova: boolean): string {
  if (produto === 'tarefix') {
    return `Abra no celular e coloque o Tarefix na tela inicial ${INSTALAR}.${senhaNova ? ' Para trocar a senha: Ajustes → Conta.' : ''}`
  }
  if (produto === 'unidade') return 'Tarefas, vendas e avisos de cada barbearia ficam separados. Para trocar de uma para outra, toque no nome da barbearia no topo do painel.'
  if (produto === 'plus') return 'Abra o BarberMeta e toque em Financeiro ou Feedback Premiado no menu. Se ele já estava aberto, atualize a página.'
  return `Cadastre a barbearia e os barbeiros: o próprio BarberMeta te guia. No celular, coloque o BarberMeta na tela inicial ${INSTALAR}.${senhaNova ? ' Para trocar a senha, use "Esqueci minha senha" na tela de entrar.' : ''}`
}

function Credenciais({ email, senha, cor }: { email: string; senha: string | null; cor: string }) {
  return (
    <div className="space-y-3 rounded-2xl border p-4" style={{ borderColor: cor, background: 'rgba(0,0,0,0.25)' }}>
      <div>
        <p className="text-xs uppercase tracking-wide text-white/55">E-mail</p>
        <p className="break-all text-lg font-bold">{email}</p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide text-white/55">{senha ? 'Senha provisória' : 'Senha'}</p>
        {senha ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-2xl font-bold tracking-wide">{senha}</p>
            <span className="[&>button]:border-white/30">
              <Copiar texto={senha} />
            </span>
          </div>
        ) : (
          <p className="text-lg font-bold">a mesma que você já usa (esse e-mail já tinha conta)</p>
        )}
      </div>
    </div>
  )
}

export function TelaPagoCompra({ p }: { p: PedidoCompra }) {
  const info = infoDaCompra(p.produto, p.marca === 'extrafix' ? 'extrafix' : null)
  const u = p.unidade
  const caixa = 'space-y-5 rounded-3xl border border-white/12 bg-white/[0.04] p-6 text-white sm:p-7'
  const botao = 'flex min-h-[54px] w-full items-center justify-center rounded-2xl px-5 text-base font-extrabold transition hover:brightness-105'
  const liberada = p.status === 'liberada'
  const cabecalho = (
    <div className="flex items-center gap-3">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl font-black" style={{ background: info.cor, color: info.corTexto }} aria-hidden>
        ✓
      </span>
      <h1 className="text-3xl font-extrabold leading-tight">{p.produto === 'plus' && liberada
          ? 'Plus liberado!'
          : p.produto === 'unidade-bm' && liberada
            ? p.unidadeBM?.acao === 'renovar' ? 'Unidade renovada!' : 'Unidade criada!'
          : p.produto === 'combo' && liberada
            ? p.combo?.itens.length === 1
              ? `${ITEM[p.combo.itens[0]].nome} liberad${p.combo.itens[0] === 'brindoleta' ? 'a' : 'o'}!`
              : 'Tudo liberado!'
          : p.produto === 'tarefix' && liberada && p.tarefix?.renovou
            ? 'Tarefix renovado!'
          : p.produto === 'unidade' && liberada
            ? u?.tipo === 'renovar'
              ? 'Unidade renovada!'
              : u?.tipo === 'app'
                ? 'App liberado!'
                : u?.oferta
                  ? 'Tudo liberado!'
                  : 'Unidade criada!'
            : 'Pagamento aprovado!'}</h1>
    </div>
  )
  const comprovante = p.comprovante && (
    <a className="block rounded-2xl border border-white/20 px-5 py-3 text-center font-bold" href={p.comprovante} target="_blank" rel="noopener noreferrer">
      Ver o comprovante{p.metodo ? ` (${p.metodo})` : ''}
    </a>
  )
  const entrar = (
    <a className={botao} style={{ background: info.cor, color: info.corTexto }} href={info.entrar}>
      {info.abrir}
    </a>
  )

  // pago, mas ainda pendente: liberando agora, ou o admin vai aprovar
  if (!liberada) {
    return (
      <section className={caixa}>
        {p.pagoAgora && <AtualizarSozinho segundos={4} />}
        {cabecalho}
        <p className="text-lg leading-relaxed">
          {p.produto === 'unidade-bm'
            ? p.unidadeBM?.acao === 'renovar'
              ? p.pagoAgora
                ? `Estou renovando a unidade ${p.unidadeBM.nome}. Esta tela atualiza sozinha em instantes.`
                : `Recebi o seu pagamento. A renovação da unidade ${p.unidadeBM.nome} entra em instantes. Se demorar, me chama no WhatsApp.`
              : p.pagoAgora
                ? `Estou criando a unidade${p.unidadeBM ? ` ${p.unidadeBM.nome}` : ''} no seu BarberMeta. Esta tela atualiza sozinha em instantes.`
                : `Recebi o seu pagamento. A unidade${p.unidadeBM ? ` ${p.unidadeBM.nome}` : ''} vai ser criada em instantes no seu login. Se demorar, me chama no WhatsApp.`
            : p.produto === 'combo'
            ? p.pagoAgora
              ? `Estou liberando ${nomeDoCombo(p.combo?.itens ?? []) || 'os apps'} na sua conta. Esta tela atualiza sozinha em instantes.`
              : `Recebi o seu pagamento. ${nomeDoCombo(p.combo?.itens ?? []) || 'Os apps'} ${(p.combo?.itens.length ?? 0) > 1 ? 'vão ser liberados' : 'vai ser liberado'} em instantes na sua conta. Se demorar, me chama no WhatsApp.`
            : p.produto === 'unidade'
            ? u?.tipo === 'renovar'
              ? p.pagoAgora
                ? `Estou renovando ${u.nome}. Esta tela atualiza sozinha em instantes.`
                : `Recebi o seu pagamento. A renovação de ${u.nome} entra em instantes na sua conta. Se demorar, me chama no WhatsApp.`
              : u?.tipo === 'app' && u.app
                ? p.pagoAgora
                  ? `Estou liberando o ${NOME_APP[u.app]} na unidade ${u.nome}. Esta tela atualiza sozinha em instantes.`
                  : `Recebi o seu pagamento. O ${NOME_APP[u.app]} vai ser liberado em instantes na unidade ${u.nome}. Se demorar, me chama no WhatsApp.`
                : u?.oferta
                  ? p.pagoAgora
                    ? `Estou liberando o ${NOME_APP[u.oferta]} na sua conta e criando a unidade ${u.nome}. Esta tela atualiza sozinha em instantes.`
                    : `Recebi o seu pagamento. O ${NOME_APP[u.oferta]} e a unidade ${u.nome} vão ser liberados em instantes na sua conta. Se demorar, me chama no WhatsApp.`
                : p.pagoAgora
                  ? `Estou criando a unidade${u ? ` ${u.nome}` : ''}. Esta tela atualiza sozinha em instantes.`
                  : `Recebi o seu pagamento. A unidade${u ? ` ${u.nome}` : ''} vai ser criada em instantes na sua conta. Se demorar, me chama no WhatsApp.`
            : p.pagoAgora
              ? 'Estou criando o seu acesso. Esta tela atualiza sozinha em instantes.'
              : 'Recebi o seu pagamento. O acesso vai ser liberado em instantes e chega no seu e-mail. Se demorar, me chama no WhatsApp.'}
        </p>
        {comprovante}
        <Suporte />
      </section>
    )
  }

  if (p.produto === 'unidade-bm') {
    const ub = p.unidadeBM
    const renovou = ub?.acao === 'renovar'
    return (
      <section className={caixa}>
        {cabecalho}
        <p className="text-lg leading-relaxed">
          {renovou
            ? `A unidade ${ub?.nome ?? ''} ganhou mais 1 ano${ub?.ate ? `: vale até ${dataDaUnidade(ub.ate)}` : ''}. Barbeiros, metas e histórico continuam como estavam.`
            : `A unidade ${ub?.nome ? `"${ub.nome}"` : 'nova'} já está no seu login do BarberMeta${ub?.ate ? `, valendo até ${dataDaUnidade(ub.ate)}` : ''}.`}
        </p>
        {!renovou && (
          <ol className="space-y-2 rounded-2xl border border-white/12 bg-black/20 p-4 text-[15px] leading-relaxed text-white/85">
            <li><b className="text-white">1.</b> Toque em <b className="text-white">Entrar e configurar</b> na unidade nova.</li>
            <li><b className="text-white">2.</b> Cadastre a barbearia e os barbeiros dela: o BarberMeta te guia.</li>
            <li><b className="text-white">3.</b> Para trocar de barbearia, use <b className="text-white">Unidades</b> no menu. Mesmo login, mesma senha.</li>
          </ol>
        )}
        <a className={botao} style={{ background: info.cor, color: info.corTexto }} href={`/unidades${!renovou && ub?.id ? `?nova=${ub.id}` : ''}`}>
          {renovou ? 'Ver minhas unidades' : 'Abrir minhas unidades'}
        </a>
        <p className="text-sm leading-relaxed text-white/60">Mandei a confirmação para o seu e-mail ({p.emailMascarado}).</p>
        {comprovante}
        <MaisApps />
        <Suporte />
      </section>
    )
  }

  if (p.produto === 'combo') {
    const itens = p.combo?.itens ?? []
    const ate = p.combo?.ate ?? {}
    return (
      <section className={caixa}>
        {cabecalho}
        <p className="text-lg leading-relaxed">{itens.length === 1 ? 'Já está na sua conta, com o mesmo login de sempre:' : 'Já estão na sua conta, com o mesmo login de sempre:'}</p>
        <ul className="space-y-2.5">
          {itens.map((i) => (
            <li key={i}>
              <a href={ABRIR_ITEM[i]} className="flex items-center gap-3 rounded-2xl border border-white/12 bg-black/20 p-3.5 transition hover:border-white/30">
                <IconeItem item={i} tamanho={40} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{ITEM[i].nome}</span>
                  <span className="block text-sm text-white/65">{itemComValidade(i, ate).replace(`${ITEM[i].nome} `, '').replace(/^\(|\)$/g, '')}</span>
                </span>
                <span className="text-sm font-bold" style={{ color: ITEM[i].cor }}>
                  Abrir ›
                </span>
              </a>
            </li>
          ))}
        </ul>
        {p.acesso?.senha && <Credenciais email={p.acesso.email} senha={p.acesso.senha} cor={info.cor} />}
        <p className="text-sm leading-relaxed text-white/65">
          {p.emailEnviado ? 'Mandei a confirmação para o seu e-mail, com o passo a passo de cada app.' : 'A confirmação chega no seu e-mail, com o passo a passo de cada app.'} Se algum painel estiver aberto, atualize a página.
        </p>
        {comprovante}
        <MaisApps />
        <Suporte />
      </section>
    )
  }

  if (p.produto === 'unidade') {
    // nova: abre direto na unidade (neste aparelho), já no cadastro da equipe
    const para = u?.tipo === 'nova' ? '/tarefix/painel/colaboradores' : '/tarefix/painel/unidades'
    const abrir = u?.id ? `/tarefix/u/${u.id}?para=${encodeURIComponent(para)}` : info.entrar
    const ate = u?.ate ? dataDaUnidade(u.ate) : ''
    return (
      <section className={caixa}>
        {cabecalho}
        <p className="text-lg leading-relaxed">
          {u?.tipo === 'renovar' ? (
            <>
              <b>{u.nome}</b> {u.id ? 'ganhou' : 'ganharam'} mais 1 ano{ate ? <> e {u.id ? 'vale' : 'valem'} até <b>{ate}</b></> : null}. A equipe continua usando normalmente.
            </>
          ) : u?.tipo === 'app' && u.app ? (
            <>
              O <b>{NOME_APP[u.app]}</b> já está liberado na unidade <b>{u.nome}</b>. Se ela estiver aberta, atualize a página.
            </>
          ) : u?.oferta ? (
            <>
              O <b>{NOME_APP[u.oferta]}</b> já está liberado na sua barbearia principal e a unidade <b>{u.nome}</b> foi criada com <b>{nomeDosApps(u.apps)}</b>
              {ate ? <> até <b>{ate}</b></> : null}. Agora é só cadastrar a equipe dela.
            </>
          ) : (
            <>
              A unidade <b>{u?.nome ?? 'nova'}</b> já está na sua conta{u?.apps?.length ? <>, com <b>{nomeDosApps(u.apps)}</b></> : null}
              {ate ? <> até <b>{ate}</b></> : null}. Agora é só cadastrar a equipe dela.
            </>
          )}
        </p>
        <a className={botao} style={{ background: info.cor, color: info.corTexto }} href={abrir}>
          {u?.tipo === 'renovar' && !u.id ? 'Ver minhas unidades' : 'Abrir a unidade'}
        </a>
        {u?.tipo === 'nova' && (
          <p className="text-sm leading-relaxed text-white/65">
            {u.apps.length === 1 && u.apps[0] === 'extrafix'
              ? 'Vendas, comissões e avisos de cada barbearia ficam separados. Para trocar de uma para outra, toque no nome da barbearia no topo do painel.'
              : passo('unidade', false)}
          </p>
        )}
        {comprovante}
        <Suporte />
      </section>
    )
  }

  // renovação do Tarefix (a conta já existia): a nova validade e o botão de voltar ao painel
  if (p.produto === 'tarefix' && p.tarefix?.renovou) {
    return (
      <section className={caixa}>
        {cabecalho}
        <p className="text-lg leading-relaxed">
          Seu Tarefix vale até <b>{dataDaUnidade(p.tarefix.ate)}</b>. A equipe segue com as tarefas normalmente, sem precisar fazer nada.
        </p>
        <a className={botao} style={{ background: info.cor, color: info.corTexto }} href="/tarefix/painel">
          Voltar para o painel
        </a>
        {comprovante}
        <MaisApps />
        <Suporte />
      </section>
    )
  }

  if (p.produto === 'plus') {
    return (
      <section className={caixa}>
        {cabecalho}
        <p className="text-lg leading-relaxed">O Controle Financeiro e o Feedback Premiado já estão liberados na sua conta.</p>
        {entrar}
        <p className="text-sm leading-relaxed text-white/65">{passo('plus', false)}</p>
        {comprovante}
        <MaisApps />
        <Suporte />
      </section>
    )
  }

  return (
    <section className={caixa}>
      {cabecalho}
      {p.acesso ? (
        <>
          <p className="text-lg leading-relaxed">
            Seu acesso ao {info.nome} já está liberado{p.tarefix ? ` por 1 ano (até ${dataDaUnidade(p.tarefix.ate)})` : ''}. Este é o seu login:
          </p>
          <Credenciais email={p.acesso.email} senha={p.acesso.senha} cor={info.cor} />
          {entrar}
          <p className="text-sm leading-relaxed text-white/65">
            {p.emailEnviado ? 'Também mandei o login para o seu e-mail (olhe no spam se não achar).' : 'Anote a senha ou tire um print desta tela.'} {passo(p.produto, Boolean(p.acesso.senha))}
          </p>
        </>
      ) : (
        <>
          <p className="text-lg leading-relaxed">
            Seu acesso ao {info.nome} já está liberado{p.tarefix ? ` por 1 ano (até ${dataDaUnidade(p.tarefix.ate)})` : ''}. {p.emailEnviado ? `Mandei o login para o seu e-mail (${p.emailMascarado}). Não achou? Olhe no spam.` : 'O login chega no seu e-mail.'}
          </p>
          {entrar}
        </>
      )}
      {comprovante}
      <Suporte />
    </section>
  )
}
