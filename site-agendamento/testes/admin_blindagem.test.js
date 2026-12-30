// Painel no navegador (065): sessão do dono e da equipe, sem internet, versão nova, painel principal. Tudo inventado.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; const erros = []; let page;
async function passo(nome, fn) {
  try { await fn(); R.push(['ok', nome]); } catch (e) { R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 500)]); await page.screenshot({ path: OUT + 'falha-bl-' + R.length + '.png' }).catch(() => {}); }
}
const exige = (c, t) => { if (!c) throw new Error(t); };
(async () => {
  const q = async (s, p) => (await m.pool.query(s, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  await q("select ag_x_usuario_salvar($1, '{\"nome\":\"Bl Equipe\",\"login\":\"blequipe\",\"senha\":\"abc12345\",\"perms\":{\"agenda_todos\":true}}')", [B]);
  await q('delete from ag_admin_falhas');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page = await ctx.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));
  const guardado = () => page.evaluate(() => localStorage.getItem('demoi_adm_pin') || '');
  const dentro = () => page.waitForSelector('#app:not([hidden]) #agCols .colb');
  await passo('dono entra e a senha não fica guardada no aparelho', async () => {
    await page.fill('#pin', PIN); await page.click('#btnEntrar'); await dentro();
    exige(/^D1\./.test(await guardado()), 'guardou outra coisa');
  });
  await passo('aparelho antigo, com a senha guardada: abre e troca por sessão', async () => {
    await page.evaluate((p) => localStorage.setItem('demoi_adm_pin', p), PIN); await page.reload(); await dentro();
    await page.waitForFunction(() => /^D1\./.test(localStorage.getItem('demoi_adm_pin')));
  });
  const derruba = (r) => r.abort();
  await passo('sem internet: a agenda continua na tela com aviso e volta sozinha', async () => {
    const n = await page.$$eval('#agCols .colb', (e) => e.length);
    await page.route('**/rest/v1/rpc/**', derruba); await page.evaluate(() => carregarDia()); await page.waitForSelector('#agNet');
    exige(await page.$$eval('#agCols .colb', (e) => e.length) === n, 'a agenda sumiu'); await page.screenshot({ path: OUT + 'bl-semnet.png' });
    await page.unroute('**/rest/v1/rpc/**', derruba); await page.click('#agNetB'); await page.waitForSelector('#agNet', { state: 'detached' });
  });
  await passo('abrir sem internet não apaga o acesso', async () => {
    await page.route('**/rest/v1/rpc/**', derruba); await page.reload(); await page.waitForSelector('#lDeNovo'); exige(await guardado(), 'apagou');
    await page.unroute('**/rest/v1/rpc/**', derruba); await page.click('#lDeNovo'); await dentro();
  });
  await passo('servidor sem responder: avisa em vez de travar', async () => {
    exige(/Confira se já foi salvo/.test(await page.evaluate(() => MOT.demorou)) && await page.evaluate(() => RPC_MAX === 45000), 'sem aviso');
  });
  await passo('versão nova: oferece atualizar', async () => {
    await page.evaluate(() => { VER.tag = 'antiga'; VER.em = 0; window.fetch = ((f) => (u, o) => o && o.method === 'HEAD' ? Promise.resolve(new Response('', { headers: { etag: 'nova' } })) : f(u, o))(window.fetch); verConferir(); });
    await page.waitForSelector('#verNova button'); await page.reload(); await dentro();
  });
  await passo('Configurações: painel principal e limites do site', async () => {
    await page.evaluate(() => { location.hash = '#config'; }); await page.waitForSelector('#gPp1');
    await page.check('#gPp1'); await page.fill('#gMt', '4'); await page.$eval('#gPp1', (e) => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: OUT + 'bl-config.png' });
    await page.evaluate(() => [...document.querySelectorAll('#main button')].find((b) => /^Salvar/.test(b.textContent.trim())).click());
    for (let i = 0; i < 30; i++) { const c = (await q('select painel_principal p, site_max_por_telefone t from ag_config'))[0]; if (c.p && c.t === 4) break; if (i === 29) throw new Error(JSON.stringify(c)); await page.waitForTimeout(100); }
    const r = await page.evaluate(() => adm('fut_importar', { agendamentos: [] })); exige(r.motivo === 'painel_principal', JSON.stringify(r));
    await q('update ag_config set painel_principal = false, site_max_por_telefone = 5');
  });
  await passo('dono cria senha nova sem a antiga e entra com ela em outro aparelho', async () => {
    const abre = async () => { await page.evaluate(() => { location.hash = '#agenda'; }); await page.waitForSelector('#agCols'); await page.evaluate(() => { location.hash = '#config'; }); await page.waitForSelector('#sN'); };
    await abre(); await page.fill('#sN', 'nova-senha-22'); await page.fill('#sA', 'nova-senha-23'); await page.click('#sOk');
    await page.waitForFunction(() => /diferentes/.test(document.querySelector('#sE').textContent));
    await page.fill('#sA', 'nova-senha-22'); await page.screenshot({ path: OUT + 'bl-senha.png' }); await page.click('#sOk'); await page.waitForSelector('.toast:has-text("Senha nova salva")');
    const c2 = await browser.newContext(), p2 = await c2.newPage(); await m.rotear(p2); await m.servir(p2, HOST, ARQ); await p2.goto(HOST);
    await p2.fill('#pin', 'nova-senha-22'); await p2.click('#btnEntrar'); await p2.waitForSelector('#app:not([hidden]) #agCols'); await c2.close();
    exige((await page.evaluate(() => adm('dados'))).ok, 'este aparelho caiu');
    await abre(); await page.fill('#sN', PIN); await page.fill('#sA', PIN); await page.click('#sOk'); await page.waitForFunction(() => document.querySelector('#sN').value === '');
  });
  await passo('sair apaga a sessão no servidor', async () => {
    const t = await guardado(); await page.evaluate(() => sair()); await page.waitForSelector('#login:not([hidden])');
    for (let i = 0; i < 30; i++) { if (!(await q('select ag_eu($1,$2) u', [B, t]))[0].u) return; await page.waitForTimeout(100); } throw new Error('continuou valendo');
  });
  await passo('equipe: recarregar o painel não derruba nem conta erro', async () => {
    await page.click('#lQuem [data-q="equipe"]'); await page.fill('#lUsu', 'blequipe'); await page.fill('#pin', 'abc12345'); await page.click('#btnEntrar'); await dentro();
    for (let i = 0; i < 2; i++) { await page.reload(); await dentro(); }
    exige(/^S1\./.test(await guardado()), 'perdeu a sessão'); exige((await q('select count(*)::int n from ag_admin_falhas'))[0].n === 0, 'contou erro');
  });
  await browser.close(); await m.pool.end();
  R.forEach((r) => console.log('  ' + r.join(' | '))); if (erros.length) console.log('FALHA erros: ' + erros.slice(0, 5).join(' || '));
  const f = R.filter((r) => r[0] !== 'ok').length; console.log(`RESULTADO: ${R.length - f} ok / ${f} falhas`); process.exit(f || erros.length ? 1 : 0);
})().catch((e) => { console.log('ERRO GERAL ' + e.message); process.exit(1); });
