import { PRODUTO, type ProdutoCompra } from '@/lib/compra/produtos'
import { SUPORTE_COMPRA, ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'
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
  const info = PRODUTO[p.produto]
  const caixa = 'space-y-5 rounded-3xl border border-white/12 bg-white/[0.04] p-6 text-white sm:p-7'
  const botao = 'flex min-h-[54px] w-full items-center justify-center rounded-2xl px-5 text-base font-extrabold transition hover:brightness-105'
  const liberada = p.status === 'liberada'
  const cabecalho = (
    <div className="flex items-center gap-3">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl font-black" style={{ background: info.cor, color: info.corTexto }} aria-hidden>
        ✓
      </span>
      <h1 className="text-3xl font-extrabold leading-tight">{p.produto === 'plus' && liberada ? 'Plus liberado!' : p.produto === 'unidade' && liberada ? 'Unidade criada!' : 'Pagamento aprovado!'}</h1>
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
          {p.produto === 'unidade'
            ? p.pagoAgora
              ? `Estou criando a unidade${p.unidade ? ` ${p.unidade.nome}` : ''}. Esta tela atualiza sozinha em instantes.`
              : `Recebi o seu pagamento. A unidade${p.unidade ? ` ${p.unidade.nome}` : ''} vai ser criada em instantes na sua conta. Se demorar, me chama no WhatsApp.`
            : p.pagoAgora
              ? 'Estou criando o seu acesso. Esta tela atualiza sozinha em instantes.'
              : 'Recebi o seu pagamento. O acesso vai ser liberado em instantes e chega no seu e-mail. Se demorar, me chama no WhatsApp.'}
        </p>
        {comprovante}
        <Suporte />
      </section>
    )
  }

  if (p.produto === 'unidade') {
    // abre direto na unidade nova (neste aparelho), já no cadastro da equipe
    const abrir = p.unidade?.id ? `/tarefix/u/${p.unidade.id}?para=${encodeURIComponent('/tarefix/painel/colaboradores')}` : info.entrar
    return (
      <section className={caixa}>
        {cabecalho}
        <p className="text-lg leading-relaxed">
          A unidade <b>{p.unidade?.nome ?? 'nova'}</b> já está na sua conta, com os mesmos apps. Agora é só cadastrar a equipe dela.
        </p>
        <a className={botao} style={{ background: info.cor, color: info.corTexto }} href={abrir}>
          Abrir a unidade
        </a>
        <p className="text-sm leading-relaxed text-white/65">{passo('unidade', false)}</p>
        {comprovante}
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
        <Suporte />
      </section>
    )
  }

  return (
    <section className={caixa}>
      {cabecalho}
      {p.acesso ? (
        <>
          <p className="text-lg leading-relaxed">Seu acesso ao {info.nome} já está liberado. Este é o seu login:</p>
          <Credenciais email={p.acesso.email} senha={p.acesso.senha} cor={info.cor} />
          {entrar}
          <p className="text-sm leading-relaxed text-white/65">
            {p.emailEnviado ? 'Também mandei o login para o seu e-mail (olhe no spam se não achar).' : 'Anote a senha ou tire um print desta tela.'} {passo(p.produto, Boolean(p.acesso.senha))}
          </p>
        </>
      ) : (
        <>
          <p className="text-lg leading-relaxed">
            Seu acesso ao {info.nome} já está liberado. {p.emailEnviado ? `Mandei o login para o seu e-mail (${p.emailMascarado}). Não achou? Olhe no spam.` : 'O login chega no seu e-mail.'}
          </p>
          {entrar}
        </>
      )}
      {comprovante}
      <Suporte />
    </section>
  )
}
