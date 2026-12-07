import Link from 'next/link'
import { XF } from '@/components/extrafix/Logo'
import type { PedidoConfirmado } from '@/lib/tarefix/extrafixCheckout'
import { aoVivoJaFoi, LANCAMENTO, prazoDaAula, quandoTexto } from '@/lib/tarefix/extrafixLancamento'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'
import { AtualizarSozinho } from './AtualizarSozinho'
import { Copiar } from './Copiar'

/** Telas do /extrafix/comprar/obrigado (pago, com ou sem o login). */

export const ZAP_SUPORTE = `https://wa.me/55${LANCAMENTO.suporte.replace(/\D/g, '')}?text=${encodeURIComponent('Oi, Carlos! Acabei de fazer o pedido do Extrafix.')}`
const TITULO = { fontFamily: 'var(--xf-titulo), var(--xf-texto), system-ui' }

export function Suporte({ texto }: { texto: string }) {
  return (
    <a className="block text-center text-sm underline" style={{ color: XF.suave }} href={ZAP_SUPORTE} target="_blank" rel="noopener noreferrer">
      {texto} {LANCAMENTO.suporte}
    </a>
  )
}

function Implantacao({ p }: { p: PedidoConfirmado }) {
  return (
    <div className="rounded-2xl p-4 text-[15px] leading-relaxed" style={{ background: XF.preto }}>
      {(p.implantacao === 'ao-vivo' || p.implantacao === '07/12') && !aoVivoJaFoi() ? (
        <p>
          <b style={{ color: XF.verde }}>Implantação ao vivo comigo:</b> {quandoTexto(LANCAMENTO.aoVivo)}, pelo Google Meet. O link chega no seu WhatsApp no domingo à noite.
        </p>
      ) : (
        <p>
          <b style={{ color: XF.verde }}>Aula de como usar:</b> entra no app {prazoDaAula()}, no topo da tela de vendas. Você recebe um aviso no celular quando ela estiver lá.
        </p>
      )}
    </div>
  )
}

function Cabecalho({ titulo }: { titulo: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl font-black text-black" style={{ background: XF.verde }} aria-hidden>
        ✓
      </span>
      <h1 className="text-3xl font-extrabold leading-tight" style={TITULO}>
        {titulo}
      </h1>
    </div>
  )
}

function Credenciais({ email, senha }: { email: string; senha: string | null }) {
  return (
    <div className="space-y-3 rounded-2xl border p-4" style={{ borderColor: XF.verde, background: XF.preto }}>
      <div>
        <p className="text-xs uppercase tracking-wide" style={{ color: XF.suave }}>
          E-mail
        </p>
        <p className="break-all text-lg font-bold">{email}</p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide" style={{ color: XF.suave }}>
          {senha ? 'Senha provisória' : 'Senha'}
        </p>
        {senha ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-2xl font-bold tracking-wide">{senha}</p>
            <Copiar texto={senha} />
          </div>
        ) : (
          <p className="text-lg font-bold">a mesma que você já usa (esse e-mail já tinha conta)</p>
        )}
      </div>
    </div>
  )
}

const PASSO = 'Abra no celular, coloque o Extrafix na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app) e ative as notificações quando ele pedir.'

export function Pago({ p }: { p: PedidoConfirmado }) {
  const caixa = { borderColor: XF.borda, background: XF.superficie }
  const comprovante = p.comprovante && (
    <a className="block rounded-full border px-5 py-3 text-center font-bold" style={{ borderColor: XF.borda }} href={p.comprovante} target="_blank" rel="noopener noreferrer">
      Ver o comprovante{p.metodo ? ` (${rotuloMetodo(p.metodo, p.parcelas)})` : ''}
    </a>
  )

  // pedido de teste do admin: nenhuma conta é criada
  if (p.simulado) {
    return (
      <section className="space-y-5 rounded-3xl border p-6" style={caixa}>
        <Cabecalho titulo="Pagamento aprovado! (teste)" />
        <p className="leading-relaxed" style={{ color: XF.suave }}>
          Teste do checkout: nenhuma conta foi criada. Num pedido de verdade, aqui aparecem o e-mail e a senha do comprador, e o mesmo login vai para o e-mail dele. O e-mail de exemplo foi para você.
        </p>
        <Credenciais email="comprador@exemplo.com" senha="Exemplo-2468" />
        {comprovante}
      </section>
    )
  }

  if (p.status === 'liberada') {
    return (
      <section className="space-y-5 rounded-3xl border p-6" style={caixa}>
        <Cabecalho titulo="Pagamento aprovado!" />
        {p.acesso ? (
          <>
            <p className="text-lg leading-relaxed">Seu acesso ao Extrafix já está liberado. Este é o seu login:</p>
            <Credenciais email={p.acesso.email} senha={p.acesso.senha} />
            <Link className="block rounded-full px-5 py-3 text-center text-lg font-extrabold text-black" style={{ background: XF.verde }} href="/extrafix/entrar">
              Entrar no Extrafix
            </Link>
            <p className="text-sm leading-relaxed" style={{ color: XF.suave }}>
              {p.emailEnviado ? 'Também mandei o login para o seu e-mail (olhe no spam se não achar).' : 'Anote a senha ou tire um print desta tela.'} {PASSO}
            </p>
          </>
        ) : (
          <>
            <p className="text-lg leading-relaxed">
              Seu acesso ao Extrafix já está liberado. {p.emailEnviado ? `Mandei o login para o seu e-mail (${p.emailMascarado}). Não achou? Olhe no spam.` : 'O login chega no seu WhatsApp.'}
            </p>
            <Link className="block rounded-full px-5 py-3 text-center text-lg font-extrabold text-black" style={{ background: XF.verde }} href="/extrafix/entrar">
              Entrar no Extrafix
            </Link>
          </>
        )}
        <Implantacao p={p} />
        {comprovante}
        <Suporte texto="Alguma dúvida? Me chama no WhatsApp" />
      </section>
    )
  }

  // pago, mas ainda pendente: liberando agora, ou o admin vai aprovar
  return (
    <section className="space-y-5 rounded-3xl border p-6" style={caixa}>
      <Cabecalho titulo="Pagamento aprovado!" />
      {p.pagoAgora ? (
        <>
          <p className="text-lg leading-relaxed">Estou criando o seu acesso. Esta tela atualiza sozinha em instantes.</p>
          <AtualizarSozinho segundos={4} />
        </>
      ) : (
        <p className="text-lg leading-relaxed">Agora é comigo: eu libero o seu acesso e te mando o login no e-mail e no WhatsApp que você deixou no pedido.</p>
      )}
      <Implantacao p={p} />
      {comprovante}
      <Suporte texto="Alguma dúvida? Me chama no WhatsApp" />
    </section>
  )
}
