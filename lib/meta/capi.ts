import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { compraDaVenda, montarEventoMeta, rastreioDosCabecalhos, type NomeEventoMeta, type Rastreio } from './eventos'

/**
 * Conversions API da Meta (servidor). Nunca derruba o checkout nem a
 * confirmação: sem token, fora do ar ou demorando, só registra no log.
 * O token fica na Vercel (META_CAPI_ACCESS_TOKEN), nunca no código.
 */

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || '415652621143755'
const versao = process.env.META_CONVERSIONS_API_VERSION
const API_VERSION = versao && /^v\d+\.\d+$/.test(versao) ? versao : 'v25.0'
const SITE = 'https://www.barbermeta.com.br'

type Buscar = typeof fetch

export function rastreioDaRequisicao(req: Request): Rastreio {
  return rastreioDosCabecalhos(req.headers)
}

/** Manda eventos para a Meta (até 3 s). true = a Meta recebeu. */
export async function enviarEventosMeta(eventos: object[], buscar: Buscar = fetch): Promise<boolean> {
  const token = process.env.META_CAPI_ACCESS_TOKEN || process.env.META_CONVERSIONS_ACCESS_TOKEN
  if (!token || !eventos.length) return false
  const corpo: Record<string, unknown> = { data: eventos }
  if (process.env.META_TEST_EVENT_CODE) corpo.test_event_code = process.env.META_TEST_EVENT_CODE
  const parar = new AbortController()
  const tempo = setTimeout(() => parar.abort(), 3000)
  try {
    const r = await buscar(`https://graph.facebook.com/${API_VERSION}/${PIXEL_ID}/events`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      cache: 'no-store',
      signal: parar.signal,
    })
    if (!r.ok) {
      console.error('[meta/capi] recusado:', r.status, await r.text().catch(() => ''))
      return false
    }
    return true
  } catch (e) {
    console.error('[meta/capi] sem resposta:', e instanceof Error ? e.message : e)
    return false
  } finally {
    clearTimeout(tempo)
  }
}

type LinhaVenda = {
  id: string
  produto: string
  nome: string | null
  email: string | null
  whatsapp: string | null
  valor_centavos: number | null
  pago_centavos: number | null
  detalhes: unknown
  simulado: boolean | null
}

/**
 * Manda o evento de uma venda do checkout próprio (tarefix.vendas):
 * InitiateCheckout ao abrir o pagamento (grava o rastreio da visita) e
 * Purchase ao confirmar (usa o rastreio gravado). Venda simulada não vai.
 */
export async function enviarEventoDaVenda(
  vendaId: string,
  evento: NomeEventoMeta,
  rastreioNovo?: Rastreio,
  agora: Date = new Date(),
  buscar: Buscar = fetch
): Promise<boolean> {
  try {
    const db = createTarefixAdmin()
    const { data } = await db
      .from('vendas')
      .select('id, produto, nome, email, whatsapp, valor_centavos, pago_centavos, detalhes, simulado')
      .eq('id', vendaId)
      .maybeSingle()
    const v = data as LinhaVenda | null
    if (!v || v.simulado) return false

    let rastreio: Rastreio = rastreioNovo ?? {}
    let gravar: PromiseLike<unknown> = Promise.resolve()
    if (rastreioNovo) {
      // grava junto com o envio (o botão de pagar não espera um depois do outro)
      gravar = db
        .from('vendas_rastreio')
        .upsert({ venda_id: vendaId, ...rastreioNovo, atualizado_em: agora.toISOString() }, { onConflict: 'venda_id' })
        .then(({ error }) => {
          if (error) console.error('[meta/capi] rastreio não gravado:', error.message)
        })
    } else {
      const { data: r } = await db.from('vendas_rastreio').select('fbp, fbc, ip, ua, url').eq('venda_id', vendaId).maybeSingle()
      if (r) rastreio = Object.fromEntries(Object.entries(r).filter(([, x]) => typeof x === 'string' && x)) as Rastreio
    }

    // o mesmo valor, nome e id que o navegador manda no obrigado (compraParaPixel)
    const compra = compraDaVenda(evento === 'Purchase' ? v : { ...v, pago_centavos: null })
    const ev = montarEventoMeta({
      evento,
      vendaId,
      quando: agora,
      ...compra,
      cliente: { email: v.email, telefone: v.whatsapp, nome: v.nome },
      rastreio,
      urlPadrao: `${SITE}/comprar`,
    })
    const [enviou] = await Promise.all([enviarEventosMeta([ev], buscar), gravar])
    return enviou
  } catch (e) {
    console.error('[meta/capi] evento da venda falhou:', e instanceof Error ? e.message : e)
    return false
  }
}
