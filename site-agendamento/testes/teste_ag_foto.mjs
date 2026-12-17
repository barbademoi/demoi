// Testa a função ag-foto (supabase/functions/ag-foto/logica.ts) com o Postgres local de teste
// (banco t, com as migrações aplicadas). A foto é salva pelo painel (ag_adm) e lida como a função lê
// (chave de serviço). Nada sai para a internet.
//   node teste_ag_foto.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const m = require('./mock.js');
const { criarHandler, deB64, tipoPelosBytes } = await import('../supabase/functions/ag-foto/logica.ts');

const B = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
const PIN = 'TROQUE-ESTA-SENHA';
let ok = 0, falhas = 0;
function passo(nome, cond, info) {
  if (cond) ok++;
  else { falhas++; console.log('FALHA ' + nome + (info !== undefined ? '  => ' + JSON.stringify(info).slice(0, 500) : '')); }
}
const q1 = async (sql, p = []) => (await m.pool.query(sql, p)).rows[0];
const adm = (acao, dados = {}) => m.rpc('ag_adm', { p_barbearia: B, p_pin: PIN, p_acao: acao, p_dados: dados });

// uma foto PNG de verdade (1x1) e um JPEG de mentira (só os primeiros bytes certos)
const PNG64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG = Buffer.from(PNG64, 'base64');
const JPG = Buffer.concat([Buffer.from('ffd8ffe000104a464946000101', 'hex'), Buffer.alloc(60, 7), Buffer.from('ffd9', 'hex')]);

const logs = [];
let falharBanco = false;
const h = criarHandler({
  rpc: (fn, args) => { if (falharBanco) return Promise.reject(new Error('fora do ar')); return m.rpcComo('service_role', fn, args); },
  log: (x) => logs.push(x),
});
const URLF = 'https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-foto';
const pedir = (qs, init = {}) => h(new Request(URLF + qs, init));
const bytes = async (r) => Buffer.from(await r.arrayBuffer());

try {
  // ---------------------------------------------------------------- partes soltas
  passo('base64: volta os mesmos bytes (com ou sem quebra de linha)',
    Buffer.from(deB64(PNG64)).equals(PNG) && Buffer.from(deB64(PNG64.replace(/(.{20})/g, '$1\n'))).equals(PNG));
  passo('tipo pelos bytes: PNG, JPEG e WebP; outro formato não',
    tipoPelosBytes(new Uint8Array(PNG)) === 'image/png' && tipoPelosBytes(new Uint8Array(JPG)) === 'image/jpeg'
    && tipoPelosBytes(new Uint8Array(Buffer.from('52494646240000005745425056503820', 'hex'))) === 'image/webp'
    && tipoPelosBytes(new Uint8Array(Buffer.from('474946383961000000000000', 'hex'))) === null);

  // um adicional do site e a foto salva pelo painel (dono)
  const sv = (await q1(`select id from ag_servicos where barbearia_id = $1 and is_adicional and ativo and site order by ordem, nome limit 1`, [B])).id;
  const r1 = await adm('servico_foto_salvar', { id: sv, dados: PNG64 });
  passo('painel salva a foto (PNG)', r1 && r1.ok && r1.mime === 'image/png' && /^[0-9a-f]{12}$/.test(r1.foto_v || ''), r1);
  const v1 = r1.foto_v;

  // ---------------------------------------------------------------- entregar
  let r = await pedir(`?s=${sv}&v=${v1}`);
  let b = await bytes(r);
  passo('com a versão certa: 200, tipo PNG, os mesmos bytes e guarda por um ano',
    r.status === 200 && r.headers.get('content-type') === 'image/png' && b.equals(PNG)
    && r.headers.get('cache-control') === 'public, max-age=31536000, immutable' && r.headers.get('etag') === `"${v1}"`,
    { st: r.status, ct: r.headers.get('content-type'), cc: r.headers.get('cache-control'), n: b.length });
  passo('cabeçalhos: qualquer site mostra, o navegador não adivinha outro tipo, sem script',
    r.headers.get('access-control-allow-origin') === '*' && r.headers.get('cross-origin-resource-policy') === 'cross-origin'
    && r.headers.get('x-content-type-options') === 'nosniff' && /default-src 'none'/.test(r.headers.get('content-security-policy') || ''));
  r = await pedir(`?s=${sv.toUpperCase()}&v=${v1.toUpperCase()}`);
  passo('id e versão em maiúsculas também valem', r.status === 200 && (await bytes(r)).equals(PNG)
    && r.headers.get('cache-control') === 'public, max-age=31536000, immutable');
  r = await pedir(`?s=${sv}`);
  passo('sem versão: entrega a foto, mas guarda só 5 minutos', r.status === 200 && (await bytes(r)).equals(PNG)
    && r.headers.get('cache-control') === 'public, max-age=300');
  r = await pedir(`?s=${sv}&v=${v1}`, { headers: { 'If-None-Match': `"${v1}"` } });
  passo('o navegador já tem a foto (If-None-Match): 304 sem corpo', r.status === 304 && (await bytes(r)).length === 0);
  r = await pedir(`?s=${sv}&v=${v1}`, { method: 'HEAD' });
  passo('HEAD: 200 sem corpo', r.status === 200 && (await bytes(r)).length === 0 && r.headers.get('content-type') === 'image/png');

  // trocar a foto muda a versão; o endereço velho recebe a foto nova com guarda curta
  const r2 = await adm('servico_foto_salvar', { id: sv, dados: JPG.toString('base64') });
  passo('painel troca a foto (JPEG) e a versão muda', r2 && r2.ok && r2.mime === 'image/jpeg' && r2.foto_v !== v1, r2);
  r = await pedir(`?s=${sv}&v=${v1}`);
  b = await bytes(r);
  passo('endereço com a versão velha: entrega a foto nova e guarda só 5 minutos',
    r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && b.equals(JPG) && r.headers.get('cache-control') === 'public, max-age=300');
  r = await pedir(`?s=${sv}&v=${r2.foto_v}`);
  passo('endereço com a versão nova: guarda por um ano', r.status === 200 && r.headers.get('cache-control') === 'public, max-age=31536000, immutable');

  // ---------------------------------------------------------------- pedidos errados
  const outro = (await q1(`select id from ag_servicos where barbearia_id = $1 and foto_v is null limit 1`, [B])).id;
  r = await pedir(`?s=${outro}&v=abcdef123456`);
  passo('serviço sem foto: 404', r.status === 404);
  r = await pedir(`?s=00000000-0000-4000-8000-000000000099`);
  passo('serviço que não existe: 404', r.status === 404);
  const ruins = ['', '?s=abc', `?s=${sv}&v=xyz`, `?s=${sv}&v=12345`, `?s=${sv}';drop`, `?s=${sv}&v=${'a'.repeat(40)}`];
  const sts = [];
  for (const x of ruins) sts.push((await pedir(x)).status);
  passo('id ou versão fora do formato: 400', sts.every((x) => x === 400), sts);
  r = await pedir(`?s=${sv}`, { method: 'POST', body: 'x' });
  passo('POST: 405', r.status === 405 && /GET/.test(r.headers.get('allow') || ''));
  r = await pedir(`?s=${sv}`, { method: 'OPTIONS' });
  passo('OPTIONS: 204 com CORS', r.status === 204 && r.headers.get('access-control-allow-origin') === '*');
  falharBanco = true;
  r = await pedir(`?s=${sv}&v=${r2.foto_v}`);
  falharBanco = false;
  passo('banco fora do ar: 502 sem guardar', r.status === 502 && r.headers.get('cache-control') === 'no-store');

  // a chave de fora (anon) não lê os bytes: só a função, com a chave de serviço
  let negado = false;
  try { await m.rpc('ag_foto_servico', { p_servico: sv }); } catch (e) { negado = /permission denied|permissão negada/i.test(e.message); }
  passo('de fora (anon) não dá para ler a foto direto no banco', negado);

  // tirar a foto: a função passa a responder 404
  const r3 = await adm('servico_foto_apagar', { id: sv });
  r = await pedir(`?s=${sv}&v=${r2.foto_v}`);
  passo('painel tira a foto e a função responde 404', r3 && r3.ok && r.status === 404, r3);

  // registros sem dados
  const tudo = JSON.stringify(logs);
  passo('registros: só avisos curtos, sem bytes nem ids', !tudo.includes(sv) && !tudo.includes(PNG64.slice(0, 20)) && tudo.length < 400, logs);
  const resto = await q1(`select count(*)::int n from ag_servico_fotos`);
  passo('limpeza: nenhuma foto ficou no banco', resto.n === 0, resto);
} catch (e) {
  falhas++;
  console.log('FALHA erro no teste: ' + (e && e.stack || e));
} finally {
  console.log(`RESULTADO ${ok} ok / ${falhas} falhas`);
  await m.pool.end();
}
