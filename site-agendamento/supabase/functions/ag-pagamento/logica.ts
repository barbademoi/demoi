// Função ag-pagamento: cria o link de pagamento na InfinitePay (checkout integrado: Pix e cartão)
// e confere cada pagamento antes de valer.
//
// Quem chama:
//   · o site e o painel, sem chave:  POST {acao:'criar', barbearia, pin?, tipo, ...}
//                                    POST {acao:'conferir', order_nsu, transaction_nsu?, slug?, receipt_url?}
//   · a InfinitePay, quando pagam:   POST ?acao=webhook  {order_nsu, transaction_nsu, invoice_slug, receipt_url, ...}
//
// O valor, a descrição e a InfiniteTag saem sempre do banco (ag_pag_preparar): o site e o painel só dizem
// o que pagar. O aviso da InfinitePay e a volta do cliente ao site não são assinados: o pagamento só vale
// depois de conferido no /payment_check, e o banco dá o efeito uma vez só (ag_pag_confirmar).
// Sem chave de API, basta a InfiniteTag com o "checkout integrado" ligado, e quem paga a taxa do cartão segue
// o ajuste do app da InfinitePay. Com a chave de API do checkout guardada (só o dono grava, pelo painel), o banco
// diz em ag_pag_preparar ("assumir") até quantas parcelas a barbearia paga a taxa naquele tipo de cobrança, e o
// link leva "assured_installments" com esse número. A chave sai do banco só para o link que acabou de ser
// preparado (ag_pag_chave_api) e vai só no cabeçalho X-Api-Key do pedido à InfinitePay.
// Os registros (logs) guardam só o nome do erro, nunca dados do cliente, a senha, a chave de API ou a chave do banco.
//
// Este arquivo roda no Deno (Supabase) e no Node dos testes: só TypeScript que some ao tirar os tipos.

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<any>;
export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export interface Opcoes {
  rpc: Rpc;                 // chama uma função do banco com a chave de serviço
  buscar?: Buscar;          // fetch (os testes trocam pela InfinitePay de mentira)
  api?: string;             // https://api.checkout.infinitepay.io
  funcaoUrl?: string;       // endereço público desta função (para o webhook_url)
  timeoutMs?: number;       // espera pela InfinitePay ao criar o link (padrão 10 s)
  log?: (msg: string) => void;
}

export const API_INFINITEPAY = 'https://api.checkout.infinitepay.io';
const LIMITE_CORPO = 20_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NSU = /^[A-Za-z0-9._:-]{1,100}$/;
const TIPOS = ['agendamento', 'cobranca', 'assinatura', 'teste'];

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

function resposta(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** WhatsApp -> +55DDDNÚMERO (vazio se não der). */
export function telefoneInfinitePay(whatsapp: unknown): string {
  const d = String(whatsapp ?? '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return `+${d}`;
  return '';
}

/** A URL do checkout na resposta do /links (o nome do campo não é documentado). */
export function acharUrlCheckout(r: unknown): string | null {
  const ehUrl = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/\S+$/.test(v) && v.length <= 500;
  if (!r || typeof r !== 'object') return ehUrl(r) ? r : null;
  const o = r as Record<string, unknown>;
  for (const k of ['url', 'link', 'checkout_url', 'payment_url', 'invoice_url', 'short_url']) if (ehUrl(o[k])) return o[k] as string;
  for (const k of ['data', 'link', 'result', 'checkout']) {
    if (o[k] && typeof o[k] === 'object') {
      const u = acharUrlCheckout(o[k]);
      if (u) return u;
    }
  }
  // último recurso: qualquer https da InfinitePay em qualquer campo
  const todas: string[] = [];
  const varrer = (v: unknown, fundo: number) => {
    if (fundo > 4) return;
    if (ehUrl(v)) todas.push(v);
    else if (v && typeof v === 'object') Object.values(v as object).forEach((x) => varrer(x, fundo + 1));
  };
  varrer(r, 0);
  return todas.find((u) => /infinitepay|invoice|checkout/i.test(u) && !/webhook|obrigado/i.test(u)) ?? null;
}

/** Erro da InfinitePay em português simples (aparece para o dono no painel). */
export function erroInfinitePay(status: number, json: unknown): string {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  if (o.error === 'external_checkout_not_enabled')
    return 'O checkout integrado está desligado na InfinitePay (ou a InfiniteTag está errada). Ligue em Configurações do Checkout → Habilitar checkout integrado.';
  const msg = typeof o.message === 'string' ? o.message : typeof o.error === 'string' ? o.error : '';
  return `InfinitePay respondeu ${status}${msg ? `: ${msg.slice(0, 200)}` : ''}`;
}

function texto(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function criarHandler(op: Opcoes): (req: Request) => Promise<Response> {
  const api = (op.api || API_INFINITEPAY).replace(/\/+$/, '');
  const buscar: Buscar = op.buscar || ((u, i) => fetch(u, i));
  const espera = op.timeoutMs || 10_000;
  const log = op.log || ((m: string) => console.log(m));

  async function postar(caminho: string, corpo: unknown, ms: number, extra: Record<string, string> = {}):
    Promise<{ status: number; json: unknown }> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await buscar(`${api}${caminho}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...extra },
        body: JSON.stringify(corpo),
        signal: ctl.signal,
      });
      let json: unknown = null;
      try {
        json = await r.json();
      } catch {
        json = null;
      }
      return { status: r.status, json };
    } finally {
      clearTimeout(t);
    }
  }

  // cria o link; se a InfinitePay recusar os dados do comprador, tenta de novo sem eles
  // (com a chave de API: 401/403 é a chave recusada, e tirar o comprador não resolve)
  async function criarLink(corpo: Record<string, unknown>, cab: Record<string, string> = {}):
    Promise<{ url: string | null; erro: string | null }> {
    const comChave = !!cab['X-Api-Key'];
    const chaveRecusada = (s: number) => comChave && (s === 401 || s === 403);
    try {
      let r = await postar('/links', corpo, espera, cab);
      if (r.status >= 400 && r.status < 500 && r.status !== 404 && !chaveRecusada(r.status) && corpo.customer) {
        const semCliente = { ...corpo };
        delete semCliente.customer;
        r = await postar('/links', semCliente, espera, cab);
      }
      const url = r.status < 300 ? acharUrlCheckout(r.json) : null;
      if (url) return { url, erro: null };
      if (r.status < 300) return { url: null, erro: 'A InfinitePay não devolveu o link do checkout.' };
      log('ag-pagamento: links ' + r.status);
      if (chaveRecusada(r.status))
        return { url: null, erro: 'A InfinitePay recusou a chave de API do checkout. Confira a chave em Configurações › Pagamentos online.' };
      return { url: null, erro: erroInfinitePay(r.status, r.json) };
    } catch (e) {
      const abortou = (e as Error)?.name === 'AbortError';
      log('ag-pagamento: links ' + (abortou ? 'demorou' : 'sem_rede'));
      return { url: null, erro: abortou ? 'A InfinitePay demorou para responder.' : 'Não consegui falar com a InfinitePay.' };
    }
  }

  // null = não deu para conferir agora (rede ou erro deles: vale tentar de novo)
  async function conferirInfinitePay(c: { handle: string; order_nsu: string; transaction_nsu: string; slug: string }) {
    try {
      const r = await postar('/payment_check', c, 8_000);
      if (r.status >= 500 || r.status === 0 || r.status === 429) {
        log('ag-pagamento: payment_check ' + r.status);
        return null;
      }
      const o = (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
      return {
        pago: r.status < 300 && o.success === true && o.paid === true,
        valor_centavos: num(o.amount),
        pago_centavos: num(o.paid_amount),
        parcelas: num(o.installments),
        metodo: typeof o.capture_method === 'string' ? o.capture_method.slice(0, 30) : null,
      };
    } catch {
      log('ag-pagamento: payment_check sem_rede');
      return null;
    }
  }

  async function criar(b: Record<string, unknown>): Promise<Response> {
    const barbearia = texto(b.barbearia, 40);
    const tipo = texto(b.tipo, 20);
    if (!UUID.test(barbearia) || !TIPOS.includes(tipo)) return resposta({ ok: false, motivo: 'dados' }, 400);
    const dados: Record<string, unknown> = { tipo };
    for (const k of ['agendamento_id', 'id', 'plano_id']) {
      const v = texto(b[k], 40);
      if (v) {
        if (!UUID.test(v)) return resposta({ ok: false, motivo: 'dados' }, 400);
        dados[k] = v;
      }
    }
    const tel = texto(b.telefone, 30);
    if (tel) dados.telefone = tel;
    const nome = texto(b.nome, 80);
    if (nome) dados.nome = nome;
    const chave = texto(b.chave, 13);
    if (chave) {
      if (!/^\d{10,13}$/.test(chave)) return resposta({ ok: false, motivo: 'dados' }, 400);
      dados.chave = chave;
    }
    const comp = texto(b.competencia, 10);
    if (comp) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(comp)) return resposta({ ok: false, motivo: 'dados' }, 400);
      dados.competencia = comp;
    }
    const pin = typeof b.pin === 'string' ? b.pin.slice(0, 300) : '';

    const prep = await op.rpc('ag_pag_preparar', { p_barbearia: barbearia, p_pin: pin, p_dados: dados });
    if (!prep || prep.ok !== true) return resposta({ ok: false, motivo: (prep && prep.motivo) || 'erro' });
    if (prep.url) return resposta({ ok: true, url: prep.url, id: prep.id, valor: prep.valor, descricao: prep.descricao, reuso: true });

    const corpo: Record<string, unknown> = {
      handle: prep.handle,
      items: [{ quantity: 1, price: prep.valor_centavos, description: prep.descricao }],
      order_nsu: prep.id,
      redirect_url: prep.redirect_url,
    };
    if (op.funcaoUrl) corpo.webhook_url = op.funcaoUrl + '?acao=webhook';
    const cli = (prep.cliente || {}) as Record<string, unknown>;
    const cliente: Record<string, string> = {};
    if (texto(cli.nome, 80).length >= 2) cliente.name = texto(cli.nome, 80);
    const fone = telefoneInfinitePay(cli.telefone);
    if (fone) cliente.phone_number = fone;
    if (Object.keys(cliente).length) corpo.customer = cliente;

    // quem paga a taxa do cartão: só com a chave de API do checkout (o banco diz até quantas parcelas a barbearia paga)
    const cab: Record<string, string> = {};
    const assumir = prep.assumir;
    if (typeof assumir === 'number' && Number.isInteger(assumir) && assumir >= 0 && assumir <= 12) {
      const k = await op.rpc('ag_pag_chave_api', { p_id: prep.id });
      const chaveApi = k && k.ok === true && typeof k.chave === 'string' ? k.chave.trim() : '';
      if (!chaveApi) {
        const erro = 'Não achei a chave de API do checkout. Confira em Configurações › Pagamentos online.';
        log('ag-pagamento: sem_chave_api');
        await op.rpc('ag_pag_link_salvar', { p_id: prep.id, p_url: null, p_erro: erro });
        return resposta({ ok: false, motivo: 'infinitepay', erro, id: prep.id });
      }
      cab['X-Api-Key'] = chaveApi;
      corpo.assured_installments = assumir;
    }

    const r = await criarLink(corpo, cab);
    const salvo = await op.rpc('ag_pag_link_salvar', { p_id: prep.id, p_url: r.url, p_erro: r.erro });
    if (!r.url || !salvo || salvo.ok !== true)
      return resposta({ ok: false, motivo: 'infinitepay', erro: r.erro || 'A InfinitePay devolveu um link estranho.', id: prep.id });
    return resposta({ ok: true, url: r.url, id: prep.id, valor: prep.valor, descricao: prep.descricao });
  }

  // confere um pagamento (volta do cliente ao site, botão do painel ou aviso da InfinitePay)
  async function conferir(id: string, tnsu: string, slug: string, recibo: string): Promise<Record<string, unknown>> {
    const d = await op.rpc('ag_pag_dados', { p_id: id });
    if (!d || d.ok !== true) return { ok: false, motivo: 'nao_encontrado' };
    if (d.status === 'pago' || d.status === 'pago_menor') return { ok: true, pago: true, ja: true, status: d.status, resumo: d.resumo };
    if (!tnsu || !slug) return { ok: true, pago: false, status: d.status, resumo: d.resumo };
    const c = await conferirInfinitePay({ handle: d.handle, order_nsu: id, transaction_nsu: tnsu, slug });
    if (!c) return { ok: false, motivo: 'tentar_depois', resumo: d.resumo };
    return await op.rpc('ag_pag_confirmar', {
      p_id: id,
      p_dados: { ...c, transaction_nsu: tnsu, slug, recibo_url: recibo || null },
    });
  }

  function lerConferencia(b: Record<string, unknown>) {
    const id = texto(b.order_nsu, 40);
    const tnsu = texto(b.transaction_nsu, 100) || texto(b.transaction_id, 100);
    const slug = texto(b.invoice_slug, 100) || texto(b.slug, 100);
    const recibo = texto(b.receipt_url, 500);
    const valido = UUID.test(id) && (!tnsu || NSU.test(tnsu)) && (!slug || NSU.test(slug))
      && (!recibo || /^https:\/\/\S+$/.test(recibo));
    return { valido, id, tnsu, slug, recibo };
  }

  return async function (req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method === 'GET') return resposta({ ok: true, servico: 'ag-pagamento' });
    if (req.method !== 'POST') return resposta({ ok: false, motivo: 'metodo' }, 405);
    const acaoUrl = new URL(req.url).searchParams.get('acao');
    try {
      const bruto = await req.text();
      if (bruto.length > LIMITE_CORPO) return resposta({ ok: false, motivo: 'grande' }, 413);
      let b: Record<string, unknown> = {};
      try {
        const j = bruto ? JSON.parse(bruto) : {};
        if (j && typeof j === 'object' && !Array.isArray(j)) b = j as Record<string, unknown>;
        else return resposta({ ok: false, motivo: 'dados' }, 400);
      } catch {
        return resposta({ ok: false, motivo: 'dados' }, 400);
      }

      if (acaoUrl === 'webhook') {
        const c = lerConferencia(b);
        if (!c.valido || !c.tnsu || !c.slug) return resposta({ ok: false, motivo: 'dados' }, 400);
        const r = await conferir(c.id, c.tnsu, c.slug, c.recibo);
        if (r.ok === true && r.pago === true) return resposta({ ok: true });
        if (r.motivo === 'tentar_depois') return resposta({ ok: false, motivo: 'tentar_depois' }, 503);
        return resposta({ ok: false, motivo: r.motivo || 'nao_pago' }, 400);
      }
      if (b.acao === 'criar') return await criar(b);
      if (b.acao === 'conferir') {
        const c = lerConferencia(b);
        if (!c.valido) return resposta({ ok: false, motivo: 'dados' }, 400);
        return resposta(await conferir(c.id, c.tnsu, c.slug, c.recibo));
      }
      return resposta({ ok: false, motivo: 'acao' }, 400);
    } catch (e) {
      log('ag-pagamento: erro ' + ((e as Error)?.name || 'desconhecido'));
      return resposta({ ok: false, motivo: 'erro' }, 500);
    }
  };
}
