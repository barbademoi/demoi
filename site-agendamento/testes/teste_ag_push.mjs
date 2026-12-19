// Testa a função ag-push (supabase/functions/ag-push/logica.ts):
// - a cifra é aberta com a biblioteca http_ece (a mesma do pacote web-push), como o navegador faria;
// - a assinatura VAPID é conferida com a chave pública;
// - o envio de ponta a ponta usa o Postgres local de teste (banco t, com as migrações) e serviços de push
//   de mentira. Nada sai para a internet.
//   node teste_ag_push.mjs   (precisa de "pg" e "http_ece" no NODE_PATH)
import { createRequire } from 'node:module';
import nodeCrypto from 'node:crypto';
const require = createRequire(import.meta.url);
const m = require('./mock.js');
let ece;
try { ece = require('http_ece'); } catch { console.log('FALHA falta o pacote http_ece (npm install http_ece)'); console.log('RESULTADO 0 ok / 1 falhas'); process.exit(1); }
const L = await import('../supabase/functions/ag-push/logica.ts');

const B = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
const PIN = 'TROQUE-ESTA-SENHA';
let ok = 0, falhas = 0;
function passo(nome, cond, info) {
  if (cond) ok++;
  else { falhas++; console.log('FALHA ' + nome + (info !== undefined ? '  => ' + JSON.stringify(info).slice(0, 500) : '')); }
}
const q1 = async (sql, p = []) => (await m.pool.query(sql, p)).rows[0];
const adm = (acao, dados = {}) => m.rpc('ag_adm', { p_barbearia: B, p_pin: PIN, p_acao: acao, p_dados: { _disp: 'disp-teste-pc', ...dados } });

// um "navegador": par de chaves ECDH P-256 e o segredo de 16 bytes, como o PushManager entrega
function navegador() {
  const ecdh = nodeCrypto.createECDH('prime256v1'); ecdh.generateKeys();
  return { ecdh, p256dh: L.b64u(new Uint8Array(ecdh.getPublicKey())), auth: L.b64u(new Uint8Array(nodeCrypto.randomBytes(16))) };
}
const abrir = (nav, corpo) => ece.decrypt(Buffer.from(corpo), { version: 'aes128gcm', privateKey: nav.ecdh, authSecret: nav.auth }).toString('utf8');
const jwtPartes = (cab) => {
  const mm = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=([A-Za-z0-9_-]+)$/.exec(cab || '');
  if (!mm) return null;
  const dec = (s) => JSON.parse(Buffer.from(L.deB64u(s)).toString('utf8'));
  return { cab: dec(mm[1]), corpo: dec(mm[2]), assinatura: L.deB64u(mm[3]), dados: mm[1] + '.' + mm[2], k: mm[4] };
};
function confereAssinatura(p, publica) {
  const pub = L.deB64u(publica);
  const chave = nodeCrypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: L.b64u(pub.slice(1, 33)), y: L.b64u(pub.slice(33, 65)) }, format: 'jwk' });
  return nodeCrypto.verify('sha256', Buffer.from(p.dados), { key: chave, dsaEncoding: 'ieee-p1363' }, Buffer.from(p.assinatura));
}

try {
  // ---------------------------------------------------------------- partes soltas
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
  passo('base64url: vai e volta, sem "=" e sem + /', L.b64u(bytes) === 'AAEC-vv8_f7_' && Buffer.from(L.deB64u('AAEC-vv8_f7_')).equals(Buffer.from(bytes)));
  passo('endereço: só serviços de push dos navegadores',
    L.endpointOk('https://fcm.googleapis.com/fcm/send/abc' + 'x'.repeat(20)) && L.endpointOk('https://web.push.apple.com/QGuQyavXutnMH' + 'x'.repeat(10))
    && !L.endpointOk('https://evil.com/fcm.googleapis.com/' + 'x'.repeat(20)) && !L.endpointOk('http://fcm.googleapis.com/fcm/send/' + 'x'.repeat(20))
    && !L.endpointOk(null));

  const nav = navegador();
  const texto = JSON.stringify({ t: 'Novo agendamento pelo site', b: 'João · Davi · qua 14/04 às 09:00 · Corte ✂️', u: '/?aviso=12', g: 'n12', i: 12 });
  const c1 = await L.cifrar(texto, nav.p256dh, nav.auth);
  passo('cifra: o navegador abre (http_ece, aes128gcm) e lê o mesmo texto, com acentos e emoji', abrir(nav, c1) === texto);
  passo('cifra: cabeçalho com sal de 16 bytes, pedaço de 4096 e a chave pública de quem manda (65 bytes)',
    c1.length > 86 && Buffer.from(c1.slice(16, 20)).readUInt32BE(0) === 4096 && c1[20] === 65 && c1[21] === 4);
  const c2 = await L.cifrar(texto, nav.p256dh, nav.auth);
  passo('cifra: cada envio usa sal e chave nova (dois envios do mesmo texto são diferentes)',
    !Buffer.from(c1).equals(Buffer.from(c2)) && !Buffer.from(c1.slice(0, 16)).equals(Buffer.from(c2.slice(0, 16))) && abrir(nav, c2) === texto);
  const outro = navegador();
  let abriuErrado = false;
  try { abrir(outro, c1); abriuErrado = true; } catch { /* esperado */ }
  passo('cifra: outro aparelho não consegue abrir', !abriuErrado);
  let recusou = false;
  try { await L.cifrar('x', 'curta', nav.auth); } catch { recusou = true; }
  passo('cifra: chave do aparelho inválida é recusada', recusou);
  const grande = 'x'.repeat(3000);
  passo('cifra: aviso grande (3000 letras) ainda cabe num pedaço só', abrir(nav, await L.cifrar(grande, nav.p256dh, nav.auth)) === grande);

  const ct = JSON.parse(L.conteudo({ titulo: 'T'.repeat(200), texto: 'x'.repeat(900), url: '/#agenda', tag: 'resumo', aviso: null }));
  passo('conteúdo: título e texto cortados (cabe no limite do push), link e etiqueta',
    ct.t.length === 120 && ct.t.endsWith('…') && ct.b.length === 600 && ct.u === '/#agenda' && ct.g === 'resumo' && ct.i === null, ct);

  const vk = await L.gerarChavesVapid();
  passo('VAPID: chave pública com 65 bytes (87 letras) e privada só com x, y e d',
    /^[A-Za-z0-9_-]{87}$/.test(vk.publica) && L.deB64u(vk.publica)[0] === 4 && /^[A-Za-z0-9_-]{43}$/.test(vk.privada.d)
    && Object.keys(vk.privada).sort().join(',') === 'crv,d,kty,x,y', Object.keys(vk.privada));
  const agora = 1_800_000_000;
  const cab = await L.cabecalhoVapid('https://fcm.googleapis.com/fcm/send/abc', vk.publica, vk.privada, 'https://demoi-agendamento.vercel.app', agora);
  const pj = jwtPartes(cab);
  passo('VAPID: cabeçalho "vapid t=<JWT>, k=<chave>" com ES256, para o serviço do aparelho, valendo 12 horas',
    pj && pj.cab.alg === 'ES256' && pj.cab.typ === 'JWT' && pj.corpo.aud === 'https://fcm.googleapis.com' && pj.corpo.exp === agora + 43200
    && pj.corpo.sub === 'https://demoi-agendamento.vercel.app' && pj.k === vk.publica, pj && { cab: pj.cab, corpo: pj.corpo });
  passo('VAPID: a assinatura confere com a chave pública', pj && confereAssinatura(pj, vk.publica));
  const outraVk = await L.gerarChavesVapid();
  passo('VAPID: não confere com outra chave', pj && !confereAssinatura(pj, outraVk.publica));

  // ---------------------------------------------------------------- envio de um aviso (serviço de push de mentira)
  const pedidos = [];
  let resposta = () => new Response('', { status: 201 });
  const buscar = async (url, init) => { pedidos.push({ url, init }); return resposta(url, init); };
  const vapid = { ...vk, assunto: 'https://demoi-agendamento.vercel.app' };
  const item = { id: 7, endpoint: 'https://fcm.googleapis.com/fcm/send/teste-um-' + 'a'.repeat(20), p256dh: nav.p256dh, auth: nav.auth,
    titulo: 'Horário bloqueado', texto: 'Davi · 16:00 às 17:00', url: '/?aviso=9', tag: 'n9', aviso: 9, ttl: 21600, urgencia: 'high' };
  let r = await L.enviarUm(item, vapid, buscar);
  const p0 = pedidos[0];
  passo('envio: 201 vira entregue', r.id === 7 && r.http === 201 && r.erro === null, r);
  passo('envio: cabeçalhos do Web Push (aes128gcm, validade, urgência e VAPID)',
    p0 && p0.init.method === 'POST' && p0.init.headers['Content-Encoding'] === 'aes128gcm' && p0.init.headers.TTL === '21600'
    && p0.init.headers.Urgency === 'high' && confereAssinatura(jwtPartes(p0.init.headers.Authorization), vk.publica), p0 && p0.init.headers);
  passo('envio: o aparelho abre e lê título, texto, link e aviso',
    p0 && JSON.stringify(JSON.parse(abrir(nav, p0.init.body))) === JSON.stringify({ t: 'Horário bloqueado', b: 'Davi · 16:00 às 17:00', u: '/?aviso=9', g: 'n9', i: 9 }));
  resposta = () => new Response('push subscription has unsubscribed or expired.\n', { status: 410, statusText: 'Gone' });
  r = await L.enviarUm(item, vapid, buscar);
  passo('envio: 410 volta com o código e o motivo (o banco desliga o aparelho)', r.http === 410 && r.erro.startsWith('push subscription'), r);
  resposta = () => { throw new TypeError('fetch failed'); };
  r = await L.enviarUm(item, vapid, buscar);
  passo('envio: sem conexão volta como 0 (o banco tenta de novo)', r.http === 0 && r.erro === 'sem conexão com o serviço de push', r);
  resposta = (u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => { const e = new Error('abortado'); e.name = 'AbortError'; rej(e); }));
  r = await L.enviarUm(item, vapid, buscar, 50);
  passo('envio: serviço que não responde: desiste no tempo e volta como 0', r.http === 0 && r.erro === 'tempo esgotado', r);
  const n0 = pedidos.length;
  r = await L.enviarUm({ ...item, endpoint: 'https://evil.com/push/' + 'a'.repeat(30) }, vapid, buscar);
  passo('envio: endereço fora da lista não é chamado', r.http === 403 && pedidos.length === n0, r);
  r = await L.enviarUm({ ...item, p256dh: 'abc' }, vapid, buscar);
  passo('envio: chaves do aparelho inválidas não são chamadas', r.http === 400 && pedidos.length === n0, r);
  resposta = () => new Response('', { status: 201 });
  await L.enviarUm({ ...item, tag: 'resumo', aviso: null, url: '/#relatorio', ttl: 43200, urgencia: 'normal' }, vapid, buscar);
  const pr = pedidos[pedidos.length - 1];
  passo('envio: resumo do dia vai com prioridade normal e validade de 12 horas', pr.init.headers.Urgency === 'normal' && pr.init.headers.TTL === '43200');

  // ---------------------------------------------------------------- de ponta a ponta com o banco local
  const chave = (await q1('select chave_acordar c from ag_push_sistema where id = 1')).c;
  await m.pool.query('update ag_push_sistema set vapid_publica = null, vapid_privada = null where id = 1');
  const navs = { a: navegador(), b: navegador(), c: navegador() };
  const ep = (k) => 'https://fcm.googleapis.com/fcm/send/e2e-' + k + '-' + nodeCrypto.createHash('md5').update(k).digest('hex');
  for (const k of ['a', 'b', 'c']) {
    const x = await adm('push_inscrever', { _disp: 'disp-' + k, endpoint: ep(k), p256dh: navs[k].p256dh, auth: navs[k].auth, aparelho: 'Aparelho ' + k });
    passo('ponta a ponta: o dono ativa o aparelho ' + k, x && x.ok, x);
  }
  const logs = [];
  const h = L.criarHandler({ rpc: (fn, args) => m.rpcComo('service_role', fn, args), buscar, timeoutMs: 300, lote: 2, paralelo: 2,
    log: (x) => logs.push(x) });
  const URL_F = 'https://sb.test/functions/v1/ag-push';
  const chamar = (cab) => h(new Request(URL_F, { method: 'POST', headers: { 'Content-Type': 'application/json', ...cab }, body: '{}' }));
  let rr = await chamar({});
  passo('ponta a ponta: sem a chave, 401', rr.status === 401);
  rr = await chamar({ 'x-ag-push': 'f'.repeat(48) });
  passo('ponta a ponta: chave errada, 401 (o banco não entrega nada)', rr.status === 401);
  rr = await h(new Request(URL_F, { method: 'GET' }));
  passo('ponta a ponta: só POST', rr.status === 405);
  // um aviso para os 3 aparelhos (vem do site: ninguém do painel fez)
  await m.pool.query(`select ag_n_add($1, 'novo', 'Novo agendamento pelo site', null, 'Cliente E2E · Davi · 09:00', null,
    (select id from ag_barbeiros where barbearia_id = $1 and nome = 'Davi'), current_date + 30, null)`, [B]);
  const aviso = Number((await q1(`select max(id) i from ag_notificacoes where barbearia_id = $1 and tipo = 'novo'`, [B])).i);
  const naFila = Number((await q1('select count(*) n from ag_push_fila where notificacao_id = $1', [aviso])).n);
  passo('ponta a ponta: o aviso entrou na fila dos 3 aparelhos', naFila === 3, naFila);
  pedidos.length = 0;
  resposta = (u) => u.includes('-b-') ? new Response('', { status: 410 }) : u.includes('-c-') ? new Response('', { status: 503 }) : new Response('', { status: 201 });
  rr = await chamar({ 'x-ag-push': chave });
  const jr = await rr.json();
  passo('ponta a ponta: a função manda tudo e conta entregues e não entregues', rr.status === 200 && jr.ok && jr.enviados === 1 && jr.falhas === 2, jr);
  const sis = await q1('select vapid_publica, vapid_privada from ag_push_sistema where id = 1');
  passo('ponta a ponta: na primeira vez, cria a chave do servidor e guarda no banco', /^[A-Za-z0-9_-]{87}$/.test(sis.vapid_publica || '')
    && /^[A-Za-z0-9_-]{43}$/.test(sis.vapid_privada?.d || ''));
  const pa = pedidos.find((p) => p.url === ep('a'));
  const lido = pa && JSON.parse(abrir(navs.a, pa.init.body));
  passo('ponta a ponta: o aparelho abre o aviso com o texto do banco e o link do aviso',
    lido && lido.t === 'Novo agendamento pelo site' && lido.b === 'Cliente E2E · Davi · 09:00' && lido.u === '/?aviso=' + aviso && lido.i === aviso, lido);
  passo('ponta a ponta: assinado com a chave guardada no banco', pa && confereAssinatura(jwtPartes(pa.init.headers.Authorization), sis.vapid_publica));
  const st = Object.fromEntries((await m.pool.query(`select substring(i.endpoint from 'e2e-([a-z])-') k, f.status, i.ativo from ag_push_fila f
     join ag_push_inscricoes i on i.id = f.inscricao_id where f.notificacao_id = $1`, [aviso])).rows.map((x) => [x.k, x]));
  passo('ponta a ponta: no banco, entregue / aparelho saiu (desligado) / volta para a fila',
    st.a?.status === 'enviado' && st.b?.status === 'expirado' && st.b?.ativo === false && st.c?.status === 'pendente', st);
  // a segunda chamada usa a mesma chave e não manda de novo o que já foi
  pedidos.length = 0;
  rr = await chamar({ 'x-ag-push': chave });
  const jr2 = await rr.json();
  passo('ponta a ponta: chamada seguinte não repete (o 503 espera a hora de tentar de novo)', jr2.ok && jr2.enviados === 0 && jr2.falhas === 0 && pedidos.length === 0, jr2);
  passo('ponta a ponta: a chave do servidor não muda', (await q1('select vapid_publica p from ag_push_sistema where id = 1')).p === sis.vapid_publica);
  // vários avisos: a função vai em lotes (aqui de 2) até acabar
  await m.pool.query(`update ag_push_fila set enviar_em = now() - interval '1 second' where status = 'pendente'`);
  await m.pool.query(`select ag_n_add($1, 'fila', 'Fila de espera', null, 'Cliente E2E ' || g, null, null, current_date + 30, null)
     from generate_series(1, 2) g`, [B]);
  pedidos.length = 0;
  resposta = () => new Response('', { status: 201 });
  rr = await chamar({ 'x-ag-push': chave });
  const jr3 = await rr.json();
  const pend = Number((await q1(`select count(*) n from ag_push_fila where status in ('pendente', 'enviando')`)).n);
  // o 503 de antes (aparelho c) + 2 avisos da fila para os aparelhos a e c = 5 envios, em lotes de 2
  passo('ponta a ponta: vários avisos saem em lotes até acabar', jr3.ok && jr3.enviados === 5 && pend === 0 && pedidos.length === 5, { jr3, pend, n: pedidos.length });

  // ---------------------------------------------------------------- avisos do app do cliente (migração 034)
  // A mesma chamada, depois da equipe, manda a fila dos clientes (ag_app_lote / ag_app_resultado), contada à parte.
  const TEL = { a: '11900000950', b: '11900000951' };
  await m.pool.query('update ag_config set cliente_area = true where barbearia_id = $1', [B]);
  await m.pool.query(`update ag_app_config set modo = 'teste', teste_telefones = $2::text[] where barbearia_id = $1`, [B, [TEL.a, TEL.b]]);
  const tok = {};
  for (const k of ['a', 'b']) tok[k] = (await q1(`select ag_cli_sessao_nova($1, ag_chave($2), 'codigo') t`, [B, TEL[k]])).t;
  const cli = { a: navegador(), b: navegador() };
  const epCli = (k) => 'https://fcm.googleapis.com/fcm/send/cli-' + k + '-' + nodeCrypto.createHash('md5').update('cli-' + k).digest('hex');
  const inscrever = (k) => m.rpc('ag_app_inscrever', { p_barbearia: B, p_token: tok[k], p_endpoint: epCli(k),
    p_p256dh: cli[k].p256dh, p_auth: cli[k].auth, p_aparelho: 'Celular ' + k.toUpperCase(), p_promo: false });
  // (o cliente tocou em Ativar: o site manda as promoções marcadas ou não; sem p_promo é o site refazendo sozinho, sem aviso)
  const filaCli = (k) => q1(`select f.status, i.ativo, i.ultimo_ok is not null entregou from ag_app_fila f
     join ag_app_inscricoes i on i.id = f.inscricao_id where i.endpoint = $1 and f.tipo = 'boas_vindas'`, [epCli(k)]);
  const ia = await inscrever('a');
  passo('clientes: o cliente A liga as notificações no site (avisos sim, promoções não)', ia && ia.ok === true && ia.avisos === true && ia.promo === false, ia);
  pedidos.length = 0;
  resposta = () => new Response('', { status: 201 });
  rr = await chamar({ 'x-ag-push': chave });
  const jc1 = await rr.json();
  passo('clientes: a mesma chamada manda o "Notificações ligadas" e conta à parte (equipe continua em zero)',
    rr.status === 200 && jc1.ok && jc1.enviados === 0 && jc1.falhas === 0 && jc1.clientes?.enviados === 1 && jc1.clientes?.falhas === 0
    && pedidos.length === 1, { jc1, n: pedidos.length });
  const pc = pedidos.find((p) => p.url === epCli('a'));
  const lc = pc && JSON.parse(abrir(cli.a, pc.init.body));
  passo('clientes: o celular abre o aviso com o texto do banco, o link do site e sem número de aviso do painel',
    lc && lc.t === 'Notificações ligadas ✓' && lc.b.startsWith('Pronto! Os avisos da ') && lc.u === '/' && lc.g === 'app' && lc.i === null, lc);
  passo('clientes: assinado com a chave do servidor, urgência alta e validade de no máximo 1 hora',
    pc && confereAssinatura(jwtPartes(pc.init.headers.Authorization), sis.vapid_publica) && pc.init.headers.Urgency === 'high'
    && Number(pc.init.headers.TTL) >= 60 && Number(pc.init.headers.TTL) <= 3600, pc && pc.init.headers);
  const fa = await filaCli('a');
  passo('clientes: no banco, entregue', fa && fa.status === 'enviado' && fa.entregou === true && fa.ativo === true, fa);
  // o celular B saiu do navegador: o serviço responde 410
  const ib = await inscrever('b');
  passo('clientes: o cliente B liga as notificações', ib && ib.ok === true, ib);
  pedidos.length = 0;
  resposta = (u) => u.includes('/cli-b-') ? new Response('', { status: 410 }) : new Response('', { status: 201 });
  rr = await chamar({ 'x-ag-push': chave });
  const jc2 = await rr.json();
  const fb = await filaCli('b');
  passo('clientes: celular que saiu (410) conta como não entregue e é desligado no banco',
    jc2.ok && jc2.enviados === 0 && jc2.clientes?.enviados === 0 && jc2.clientes?.falhas === 1 && fb?.status === 'expirado' && fb?.ativo === false, { jc2, fb });
  // aviso do dono (só números de teste) e um aviso da equipe na mesma chamada: a equipe sai primeiro
  const av = await adm('app_enviar', { tipo: 'aviso', publico: 'todos', so_teste: true, titulo: 'Aviso de teste', texto: 'Tudo certo por aqui' });
  passo('clientes: o dono manda um aviso para os números de teste (só o celular ativo recebe)', av && av.ok === true && av.aparelhos === 1 && av.clientes === 1, av);
  await m.pool.query(`select ag_n_add($1, 'novo', 'Novo agendamento pelo site', null, 'Cliente E2E · Davi · 10:00', null,
    (select id from ag_barbeiros where barbearia_id = $1 and nome = 'Davi'), current_date + 31, null)`, [B]);
  pedidos.length = 0;
  const ordem = [];
  resposta = (u) => { ordem.push(u.includes('/cli-') ? 'cliente' : 'equipe'); return new Response('', { status: 201 }); };
  rr = await chamar({ 'x-ag-push': chave });
  const jc3 = await rr.json();
  passo('clientes: equipe primeiro (os 2 aparelhos ativos), depois o aviso do dono para o cliente',
    jc3.ok && jc3.enviados === 2 && jc3.falhas === 0 && jc3.clientes?.enviados === 1 && jc3.clientes?.falhas === 0
    && ordem.join(',') === 'equipe,equipe,cliente', { jc3, ordem });
  const pv = pedidos.find((p) => p.url === epCli('a'));
  const lv = pv && JSON.parse(abrir(cli.a, pv.init.body));
  passo('clientes: o cliente lê o aviso do dono, com prioridade normal',
    lv && lv.t === 'Aviso de teste' && lv.b === 'Tudo certo por aqui' && lv.u === '/' && pv.init.headers.Urgency === 'normal', { lv, h: pv && pv.init.headers });
  // chamada seguinte: nada repetido
  pedidos.length = 0;
  rr = await chamar({ 'x-ag-push': chave });
  const jc4 = await rr.json();
  passo('clientes: chamada seguinte não repete nada', jc4.ok && jc4.enviados === 0 && jc4.clientes?.enviados === 0 && jc4.clientes?.falhas === 0
    && pedidos.length === 0, { jc4, n: pedidos.length });
  // a fila dos clientes só entrega com a chave certa, e só para a função (não para o público)
  const lerr = await m.rpcComo('service_role', 'ag_app_lote', { p_chave: 'f'.repeat(48), p_max: 5 });
  passo('clientes: com a chave errada, a fila dos clientes não entrega nada', lerr && lerr.ok === false && !lerr.itens, lerr);
  let anonLote = 'entregou';
  try { await m.rpc('ag_app_lote', { p_chave: chave, p_max: 5 }); } catch { anonLote = 'bloqueado'; }
  let anonRes = 'gravou';
  try { await m.rpc('ag_app_resultado', { p_chave: chave, p_res: [] }); } catch { anonRes = 'bloqueado'; }
  passo('clientes: o público (anon) não lê a fila nem grava resultados', anonLote === 'bloqueado' && anonRes === 'bloqueado', { anonLote, anonRes });
  // se a fila dos clientes der erro (por exemplo, o banco ainda sem a 034), a equipe recebe do mesmo jeito
  const logs2 = [];
  const h2 = L.criarHandler({ rpc: (fn, args) => fn === 'ag_app_lote' ? Promise.reject(new Error('banco')) : m.rpcComo('service_role', fn, args),
    buscar, timeoutMs: 300, lote: 2, paralelo: 2, log: (x) => logs2.push(x) });
  await m.pool.query(`select ag_n_add($1, 'fila', 'Fila de espera', null, 'Cliente E2E fila', null, null, current_date + 31, null)`, [B]);
  pedidos.length = 0;
  resposta = () => new Response('', { status: 201 });
  rr = await h2(new Request(URL_F, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ag-push': chave }, body: '{}' }));
  const jc5 = await rr.json();
  passo('clientes: se a fila dos clientes der erro, a equipe recebe do mesmo jeito e o erro fica registrado sem dados',
    rr.status === 200 && jc5.ok && jc5.enviados === 2 && jc5.clientes?.enviados === 0 && jc5.clientes?.falhas === 0
    && logs2.some((x) => x.evento === 'erro_clientes' && x.erro === 'banco'), { jc5, logs2 });

  // ---------------------------------------------------------------- registros
  const tudo = JSON.stringify(logs) + JSON.stringify(logs2);
  passo('registros: sem chaves nem textos dos avisos', !tudo.includes(chave) && !tudo.includes(sis.vapid_privada.d) && !tudo.includes('Cliente E2E')
    && !tudo.includes('Aviso de teste') && !tudo.includes('Notificações ligadas') && !tudo.includes(tok.a) && !tudo.includes('/cli-'), { logs, logs2 });
} catch (e) {
  falhas++;
  console.log('FALHA erro no teste: ' + (e && e.stack || e));
} finally {
  console.log(`RESULTADO ${ok} ok / ${falhas} falhas`);
  await m.pool.end();
}
