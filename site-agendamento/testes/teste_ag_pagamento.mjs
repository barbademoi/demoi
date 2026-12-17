// Testa a função ag-pagamento (supabase/functions/ag-pagamento/logica.ts) com uma InfinitePay de mentira
// e o Postgres local de teste (banco t, com as migrações aplicadas). Nada sai para a internet.
//   node teste_ag_pagamento.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const m = require('./mock.js');
const { criarHandler, acharUrlCheckout, telefoneInfinitePay, erroInfinitePay } =
  await import('../supabase/functions/ag-pagamento/logica.ts');

const B = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
const PIN = 'TROQUE-ESTA-SENHA';
let ok = 0, falhas = 0;
function passo(nome, cond, info) {
  if (cond) ok++;
  else { falhas++; console.log('FALHA ' + nome + (info !== undefined ? '  => ' + JSON.stringify(info).slice(0, 500) : '')); }
}

// ---------------------------------------------------------------- InfinitePay de mentira
const pedidos = [];
let modoLinks = 'ok';   // ok | sem_cliente | desligado | demora | rede | sem_url | chave_recusada
let conferencia = { status: 200, json: {} };
async function buscar(url, init) {
  const corpo = JSON.parse(init.body);
  pedidos.push({ url, corpo, headers: init.headers });
  if (url.endsWith('/links')) {
    if (modoLinks === 'demora') return new Promise((_, rej) => init.signal.addEventListener('abort', () => {
      const e = new Error('abortado'); e.name = 'AbortError'; rej(e); }));
    if (modoLinks === 'rede') throw new TypeError('fetch failed');
    if (modoLinks === 'desligado') return Response.json({ error: 'external_checkout_not_enabled' }, { status: 422 });
    if (modoLinks === 'sem_cliente' && corpo.customer) return Response.json({ message: 'invalid customer' }, { status: 422 });
    if (modoLinks === 'sem_url') return Response.json({ ok: true });
    if (modoLinks === 'chave_recusada') return Response.json({ message: 'unauthorized' }, { status: 401 });
    return Response.json({ data: { checkout_url: 'https://checkout.infinitepay.io/' + corpo.handle + '/' + corpo.order_nsu.slice(0, 8) } });
  }
  if (url.endsWith('/payment_check')) return Response.json(conferencia.json, { status: conferencia.status });
  return new Response('?', { status: 404 });
}
const logs = [];
const h = criarHandler({
  rpc: (fn, args) => m.rpcComo('service_role', fn, args), buscar, timeoutMs: 300,
  funcaoUrl: 'https://sb.test/functions/v1/ag-pagamento', log: (x) => logs.push(x),
});
const URL_F = 'https://sb.test/functions/v1/ag-pagamento';
const post = (corpo, q = '') => h(new Request(URL_F + q, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }));
const pj = async (corpo, q = '') => { const r = await post(corpo, q); return { status: r.status, j: await r.json() }; };
const adm = (acao, dados = {}) => m.rpc('ag_adm', { p_barbearia: B, p_pin: PIN, p_acao: acao, p_dados: dados });
const q1 = async (sql, p = []) => (await m.pool.query(sql, p)).rows[0];
const pago = (centavos, extra = {}) => ({ status: 200, json: { success: true, paid: true, amount: centavos, paid_amount: centavos,
  installments: 1, capture_method: 'pix', ...extra } });

try {
  // ---------------------------------------------------------------- partes soltas
  passo('url do checkout: campo url', acharUrlCheckout({ url: 'https://checkout.infinitepay.io/a/1' }) === 'https://checkout.infinitepay.io/a/1');
  passo('url do checkout: dentro de data', acharUrlCheckout({ data: { payment_url: 'https://pay.infinitepay.io/x' } }) === 'https://pay.infinitepay.io/x');
  passo('url do checkout: último recurso ignora o webhook',
    acharUrlCheckout({ a: { b: 'https://exemplo.com/webhook', c: 'https://invoice.infinitepay.io/z' } }) === 'https://invoice.infinitepay.io/z');
  passo('url do checkout: http não vale', acharUrlCheckout({ url: 'http://checkout.infinitepay.io/a' }) === null);
  passo('telefone: com DDD vira +55', telefoneInfinitePay('(11) 90000-0381') === '+5511900000381' && telefoneInfinitePay('123') === '');
  passo('erro: checkout integrado desligado', erroInfinitePay(422, { error: 'external_checkout_not_enabled' }).includes('checkout integrado'));

  // ---------------------------------------------------------------- portas
  let r = await h(new Request(URL_F, { method: 'OPTIONS' }));
  passo('OPTIONS responde 204 com CORS', r.status === 204 && r.headers.get('access-control-allow-origin') === '*');
  r = await h(new Request(URL_F));
  passo('GET responde que está no ar', r.status === 200 && (await r.json()).ok === true);
  r = await h(new Request(URL_F, { method: 'PUT', body: '{}' }));
  passo('PUT não', r.status === 405);

  // ---------------------------------------------------------------- configuração
  let c = await adm('pag_config_salvar', { infinitetag: 'demoi_barbearia', site_url: 'https://agendar.test/', ativo: true, ao_marcar: true });
  passo('config: InfiniteTag e site salvos', c.ok === true && c.ativo === true, c);

  // ---------------------------------------------------------------- link de teste (dono)
  let x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'teste' });
  const pT = pedidos[pedidos.length - 1];
  passo('teste: link criado', x.status === 200 && x.j.ok === true && x.j.url.startsWith('https://checkout.infinitepay.io/demoi_barbearia/'), x);
  passo('teste: pedido à InfinitePay com a tag, R$ 1,00, o número do pedido e os endereços de volta',
    pT.url === 'https://api.checkout.infinitepay.io/links' && pT.corpo.handle === 'demoi_barbearia' && pT.corpo.items[0].price === 100
    && pT.corpo.items[0].quantity === 1 && pT.corpo.order_nsu === x.j.id && pT.corpo.redirect_url === 'https://agendar.test/'
    && pT.corpo.webhook_url === URL_F + '?acao=webhook' && !('customer' in pT.corpo), pT.corpo);
  passo('teste: a chave do banco nunca vai para a InfinitePay',
    !JSON.stringify(pT.headers).toLowerCase().includes('authorization') && !JSON.stringify(pT.headers).toLowerCase().includes('apikey'), pT.headers);
  const teste1 = x.j.id;

  // ---------------------------------------------------------------- horário marcado (site)
  const saulo = (await q1("select id from ag_barbeiros where barbearia_id = $1 and nome = 'Saulo'", [B])).id;
  const corte = (await q1("select id from ag_servicos where barbearia_id = $1 and nome = 'Corte de cabelo'", [B])).id;
  const dia = (await q1("select (current_date + 14 + ((3 - extract(dow from current_date + 14)::int + 7) % 7))::text d")).d;
  const marcar = (ini, tel, nome = 'Cliente Site') => adm('agendar', { barbeiro_id: saulo, data: dia, inicio: ini,
    servicos: [corte], cliente_nome: nome, cliente_telefone: tel, atraso_ok: true });
  const a1 = await marcar('09:00', '(11) 90000-0381');
  const a2 = await marcar('10:00', '(11) 90000-0382');
  passo('horários de teste marcados', a1.ok && a2.ok, [a1, a2]);
  const id1 = a1.criados[0].id, id2 = a2.criados[0].id;
  const preco = Number((await q1('select sum(preco) s from ag_agendamento_servicos where agendamento_id = $1', [id1])).s);

  let n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, tipo: 'agendamento', agendamento_id: id1, telefone: '11900000381' });
  const pA = pedidos[pedidos.length - 1];
  passo('site: link do horário', x.j.ok === true && Number(x.j.valor) === preco && pedidos.length === n + 1, x.j);
  passo('site: comprador vai junto (nome e +55)', pA.corpo.customer && pA.corpo.customer.name === 'Cliente Site'
    && pA.corpo.customer.phone_number === '+5511900000381' && pA.corpo.items[0].price === Math.round(preco * 100), pA.corpo);
  const chk1 = x.j.id;
  n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, tipo: 'agendamento', agendamento_id: id1, telefone: '11900000381' });
  passo('site: pedir de novo usa o mesmo link, sem falar com a InfinitePay', x.j.ok && x.j.reuso === true && x.j.id === chk1 && pedidos.length === n, x.j);
  x = await pj({ acao: 'criar', barbearia: B, tipo: 'agendamento', agendamento_id: id1, telefone: '11900000389' });
  passo('site: telefone de outra pessoa', x.j.ok === false && x.j.motivo === 'nao_encontrado', x.j);

  modoLinks = 'sem_cliente'; n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'agendamento', agendamento_id: id2 });
  passo('painel: InfinitePay recusou os dados do comprador: tenta de novo sem eles',
    x.j.ok === true && pedidos.length === n + 2 && pedidos[n].corpo.customer && !('customer' in pedidos[n + 1].corpo), x.j);
  const chk2 = x.j.id;
  modoLinks = 'ok';

  // ---------------------------------------------------------------- erros da InfinitePay (no link de teste)
  for (const [modo, txt] of [['desligado', 'checkout integrado'], ['demora', 'demorou'], ['rede', 'Não consegui falar'], ['sem_url', 'não devolveu']]) {
    modoLinks = modo;
    x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'teste' });
    const linha = x.j.id ? await q1('select status, erro from ag_checkouts where id = $1', [x.j.id]) : {};
    passo('erro da InfinitePay (' + modo + '): avisa e guarda o erro',
      x.j.ok === false && x.j.motivo === 'infinitepay' && String(x.j.erro).includes(txt) && linha.status === 'erro', [x.j, linha]);
  }
  modoLinks = 'ok';
  c = await adm('pag_config');
  passo('erro da InfinitePay: o painel mostra o último teste com erro', c.teste_ok === false && String(c.teste_erro).includes('não devolveu'), c);

  // ---------------------------------------------------------------- conferir (volta do cliente ao site)
  x = await pj({ acao: 'conferir', order_nsu: chk1 });
  passo('conferir sem os dados da InfinitePay: só diz que está aberto', x.j.ok === true && x.j.pago === false && x.j.status === 'aberto'
    && !pedidos[pedidos.length - 1].url.endsWith('/payment_check'), x.j);
  conferencia = pago(Math.round(preco * 100));
  n = pedidos.length;
  x = await pj({ acao: 'conferir', order_nsu: chk1, transaction_nsu: 'T-1', slug: 'S-1', receipt_url: 'https://recibo.infinitepay.io/1' });
  const pC = pedidos[pedidos.length - 1];
  passo('conferir: pago', x.j.ok === true && x.j.pago === true && x.j.status === 'pago' && x.j.resumo && x.j.resumo.agendamento, x.j);
  passo('conferir: pergunta à InfinitePay com a tag, o pedido, a transação e o slug',
    pedidos.length === n + 1 && pC.url.endsWith('/payment_check') && pC.corpo.handle === 'demoi_barbearia' && pC.corpo.order_nsu === chk1
    && pC.corpo.transaction_nsu === 'T-1' && pC.corpo.slug === 'S-1', pC.corpo);
  let lin = await q1('select count(*)::int n, min(forma_nome) f from ag_pagamentos where checkout_id = $1', [chk1]);
  passo('conferir: pagamento lançado na comanda', lin.n === 1 && lin.f === 'InfinitePay Pix', lin);
  passo('conferir: o site não recebe telefone', !JSON.stringify(x.j).includes('90000'), x.j);
  n = pedidos.length;
  x = await pj({ acao: 'conferir', order_nsu: chk1, transaction_nsu: 'T-1', slug: 'S-1' });
  passo('conferir de novo: já pago, sem perguntar outra vez', x.j.pago === true && x.j.ja === true && pedidos.length === n, x.j);
  r = await post({ order_nsu: chk1, transaction_nsu: 'T-1', invoice_slug: 'S-1' }, '?acao=webhook');
  passo('aviso da InfinitePay depois de conferido: 200', r.status === 200);

  // ---------------------------------------------------------------- aviso da InfinitePay (webhook)
  conferencia = pago(Math.round(preco * 100), { capture_method: 'credit_card', installments: 2 });
  r = await post({ order_nsu: chk2, transaction_nsu: 'T-2', invoice_slug: 'S-2', receipt_url: 'https://recibo.infinitepay.io/2',
    amount: 1, paid_amount: 999999, capture_method: 'pix' }, '?acao=webhook');
  lin = await q1('select status, metodo, parcelas, pago_valor from ag_checkouts where id = $1', [chk2]);
  passo('webhook: confere e lança (vale o que a InfinitePay confirmou, não o que veio no aviso)',
    r.status === 200 && lin.status === 'pago' && lin.metodo === 'credit_card' && lin.parcelas === 2 && Number(lin.pago_valor) === preco, lin);
  r = await post({ order_nsu: teste1, transaction_nsu: 'T-2', invoice_slug: 'S-9' }, '?acao=webhook');
  passo('webhook: transação já usada em outro pedido é recusada', r.status === 400 && (await r.json()).motivo === 'transacao');
  conferencia = { status: 500, json: {} };
  r = await post({ order_nsu: teste1, transaction_nsu: 'T-3', invoice_slug: 'S-3' }, '?acao=webhook');
  passo('webhook: InfinitePay fora do ar: 503 (tenta de novo depois)', r.status === 503);
  x = await pj({ acao: 'conferir', order_nsu: teste1, transaction_nsu: 'T-3', slug: 'S-3' });
  passo('conferir: InfinitePay fora do ar: tentar depois', x.j.ok === false && x.j.motivo === 'tentar_depois', x.j);
  conferencia = { status: 200, json: { success: true, paid: false } };
  r = await post({ order_nsu: teste1, transaction_nsu: 'T-3', invoice_slug: 'S-3' }, '?acao=webhook');
  lin = await q1('select status from ag_checkouts where id = $1', [teste1]);
  passo('webhook: não pago na InfinitePay: 400 e nada muda', r.status === 400 && lin.status === 'aberto', lin);
  r = await post({ order_nsu: '00000000-0000-4000-8000-000000000000', transaction_nsu: 'T-4', invoice_slug: 'S-4' }, '?acao=webhook');
  passo('webhook: pedido que não existe', r.status === 400);

  // ---------------------------------------------------------------- dados estranhos
  const ruins = [
    [{ acao: 'criar', barbearia: 'x', tipo: 'teste' }, 400, 'barbearia estranha'],
    [{ acao: 'criar', barbearia: B, tipo: 'presente' }, 400, 'tipo estranho'],
    [{ acao: 'criar', barbearia: B, tipo: 'agendamento', agendamento_id: "1' or 1=1" }, 400, 'id estranho'],
    [{ acao: 'criar', barbearia: B, tipo: 'cobranca', chave: 'abc' }, 400, 'chave estranha'],
    [{ acao: 'criar', barbearia: B, tipo: 'cobranca', competencia: '2026/12/01' }, 400, 'mês estranho'],
    [{ acao: 'conferir', order_nsu: 'x' }, 400, 'conferir com pedido estranho'],
    [{ acao: 'conferir', order_nsu: chk1, transaction_nsu: 'a b' }, 400, 'transação com espaço'],
    [{ acao: 'conferir', order_nsu: chk1, transaction_nsu: 'T', slug: 'S', receipt_url: 'javascript:1' }, 400, 'recibo estranho'],
    [{ acao: 'outra' }, 400, 'ação desconhecida'],
    ['[1,2]', 400, 'lista no lugar do pedido'],
    ['não é json', 400, 'texto no lugar do pedido'],
    [{ acao: 'criar', barbearia: B, tipo: 'teste', lixo: 'x'.repeat(21000) }, 413, 'pedido grande demais'],
  ];
  for (const [corpo, st, nome] of ruins) {
    r = await post(corpo);
    passo('dados estranhos: ' + nome, r.status === st, r.status);
  }
  r = await post({ order_nsu: chk1 }, '?acao=webhook');
  passo('dados estranhos: webhook sem transação', r.status === 400);
  x = await pj({ acao: 'criar', barbearia: B, tipo: 'teste' });
  passo('banco recusa: o site não gera link de teste', x.status === 200 && x.j.ok === false && x.j.motivo === 'permissao', x.j);
  x = await pj({ acao: 'criar', barbearia: B, pin: 'S1.nao-existe', tipo: 'teste' });
  passo('banco recusa: acesso que não existe', x.j.ok === false && x.j.motivo === 'senha', x.j);

  // ---------------------------------------------------------------- quem paga a taxa (chave de API do checkout)
  const CHAVE = 'sk_teste_ABCDEFGH12345678wxyz';
  const pl = await adm('plano_salvar', { nome: 'Clube Taxa', preco: 89.9 });
  passo('taxa: plano para vender assinatura', pl.ok === true && !!pl.id, pl);
  c = await adm('pag_config_salvar', { api_chave: CHAVE, taxa_clube: 2, taxa_assinatura: 0, taxa_servico: null });
  passo('taxa: chave e regras salvas (o painel só vê o fim da chave)', c.ok === true && c.tem_chave === true && c.chave_fim === 'wxyz'
    && c.taxa_clube === 2 && c.taxa_assinatura === 0 && c.taxa_servico === null && !JSON.stringify(c).includes('ABCDEFGH'), c);
  n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'teste' });
  let pK = pedidos[pedidos.length - 1];
  passo('taxa: teste de R$ 1,00 vai com a chave no cabeçalho e a regra do clube (2)',
    x.j.ok === true && pedidos.length === n + 1 && pK.headers['X-Api-Key'] === CHAVE && pK.corpo.assured_installments === 2, [x.j, pK.corpo]);
  passo('taxa: a chave não vai no corpo nem volta para quem pediu',
    !JSON.stringify(pK.corpo).includes('ABCDEFGH') && !JSON.stringify(x.j).includes('ABCDEFGH'), [pK.corpo, x.j]);
  n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'assinatura', plano_id: pl.id, nome: 'Cliente Taxa', telefone: '11900000384' });
  pK = pedidos[pedidos.length - 1];
  passo('taxa: assinatura com 0 (o cliente paga a taxa em todas as parcelas)',
    x.j.ok === true && pedidos.length === n + 1 && pK.headers['X-Api-Key'] === CHAVE && pK.corpo.assured_installments === 0
    && pK.corpo.customer && pK.corpo.customer.phone_number === '+5511900000384', [x.j, pK.corpo]);
  const a3 = await marcar('11:00', '(11) 90000-0383');
  n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'agendamento', agendamento_id: a3.criados && a3.criados[0].id });
  pK = pedidos[pedidos.length - 1];
  passo('taxa: serviço seguindo o app: o link sai sem a chave e sem regra',
    a3.ok && x.j.ok === true && pedidos.length === n + 1 && !('X-Api-Key' in pK.headers) && !('assured_installments' in pK.corpo), [x.j, pK]);
  modoLinks = 'chave_recusada'; n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'assinatura', plano_id: pl.id, nome: 'Cliente Chave', telefone: '11900000385' });
  const lk = x.j.id ? await q1('select status, erro from ag_checkouts where id = $1', [x.j.id]) : {};
  passo('taxa: InfinitePay recusou a chave: avisa, guarda o erro e não tenta de novo sem o comprador',
    x.j.ok === false && x.j.motivo === 'infinitepay' && String(x.j.erro).includes('chave de API') && lk.status === 'erro'
    && pedidos.length === n + 1, [x.j, lk, pedidos.length - n]);
  modoLinks = 'ok';
  c = await adm('pag_config');
  passo('taxa: erro num link de cliente não muda o resultado do teste de R$ 1,00', c.teste_ok === true, c);
  c = await adm('pag_config_salvar', { apagar_chave: true });
  n = pedidos.length;
  x = await pj({ acao: 'criar', barbearia: B, pin: PIN, tipo: 'teste' });
  pK = pedidos[pedidos.length - 1];
  passo('taxa: sem a chave, o link sai como antes (sem cabeçalho e sem regra)',
    c.ok === true && c.tem_chave === false && x.j.ok === true && pedidos.length === n + 1
    && !('X-Api-Key' in pK.headers) && !('assured_installments' in pK.corpo), [c, pK]);

  // ---------------------------------------------------------------- registros
  const tudo = logs.join('\n');
  passo('registros: a chave de API nunca aparece', !tudo.includes('ABCDEFGH'), logs);
  passo('registros: só nomes de erro (sem telefone, senha ou tag)',
    logs.length > 0 && !tudo.includes('90000') && !tudo.includes(PIN) && !tudo.includes('demoi_barbearia'), logs);
} catch (e) {
  falhas++;
  console.log('FALHA erro no teste: ' + (e && e.stack || e));
} finally {
  console.log(`RESULTADO ${ok} ok / ${falhas} falhas`);
  await m.pool.end();
}
