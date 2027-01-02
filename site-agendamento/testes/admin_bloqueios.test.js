// Painel no navegador bloqueio recorrente e formulário de bloqueio. Tudo inventado.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; const erros = []; let page;
async function passo(nome, fn) {
  try { await fn(); R.push(['ok', nome]); } catch (e) { R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 500)]); await page.screenshot({ path: OUT + 'falha-bq-' + R.length + '.png' }).catch(() => {}); }
}
// foto limpa, sem os recados e com a animação terminada
const foto = async (n) => { await page.evaluate(() => document.querySelectorAll('.toast').forEach((e) => { e.style.display = 'none'; })); await page.waitForTimeout(450); await page.screenshot({ path: OUT + n + '.png' }); };
const exige = (c, t) => { if (!c) throw new Error(t); };
(async () => {
  const q = async (s, p) => (await m.pool.query(s, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'pt-BR', deviceScaleFactor: 2 });
  page = await ctx.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden])');
  const toast = (t) => page.waitForSelector('.toast:has-text("' + t + '")');
  const DAVI = (await q("select id from ag_barbeiros where nome = 'Davi'"))[0].id;
  const HOJE = (await q("select to_char(ag_hoje(), 'YYYY-MM-DD') d"))[0].d;
  const mais = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dow = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
  const SEG = mais(HOJE, (8 - dow(HOJE)) % 7 || 7);
  const de = (mot) => q("select to_char(data,'YYYY-MM-DD') d, to_char(inicio,'HH24:MI') i, to_char(fim,'HH24:MI') f, barbeiro_id b, recorrencia_id r from ag_bloqueios where motivo = $1 order by data", [mot]);
  const res = () => page.textContent('#kRes');
  await q('delete from ag_bloqueios');
  await passo('a tela de Bloqueios tem o botão de recorrente, que abre em Repetir com 1 ano', async () => {
    await page.evaluate(() => { location.hash = '#bloqueios'; }); await page.click('#bqRep'); await page.waitForSelector('#kModo [data-m="rep"].on');
    exige((await page.inputValue('#kA')) === mais(HOJE, 365), 'até: ' + await page.inputValue('#kA')); exige(/dias da semana/.test(await res()), await res());
    await page.click('#kOk'); await page.waitForFunction(() => /dias da semana/.test(document.querySelector('#kErr').textContent)); exige((await q('select 1 from ag_bloqueios')).length === 0, 'bloqueou');
  });
  await passo('reunião toda segunda às 14:00, para todos, por 1 ano', async () => {
    await page.click('#kDias [data-d="1"]'); await page.fill('#kI', '14:00'); await page.fill('#kF', '15:00'); await page.fill('#kM', 'Reunião'); await page.dispatchEvent('#kF', 'change');
    const t = await res(); exige(/Toda segunda-feira, das 14:00 às 15:00/.test(t), t); await foto('bq-repetir');
    const n = +t.match(/(\d+) dias:/)[1]; await page.click('#kOk'); await toast('bloqueios criados'); await page.waitForSelector('#kL [data-k]:has-text("Repete")');
    const k = await de('Reunião'); exige(k.length === n && n >= 52 && k[0].d === (dow(HOJE) === 1 ? HOJE : SEG) && k.every((x) => dow(x.d) === 1 && x.i === '14:00' && x.f === '15:00' && !x.b) && new Set(k.map((x) => x.r)).size === 1 && k[0].r, JSON.stringify(k.slice(0, 2)) + n);
    await foto('bq-lista');
  });
  await passo('o bloqueio aparece na agenda da segunda, para todos', async () => {
    await page.evaluate((d) => { AG.data = d; location.hash = '#agenda'; }, mais(SEG, 7)); await page.waitForSelector('#agCols .ev.bloq:has-text("Reunião")');
  });
  await passo('apagar só um dia, e depois este e os próximos', async () => {
    const n = (await de('Reunião')).length; await page.evaluate(() => { location.hash = '#bloqueios'; }); await page.click('#kL [data-k]'); await page.click('.ov [data-i="0"]'); await toast('Bloqueio apagado'); exige((await de('Reunião')).length === n - 1, 'um');
    await page.waitForTimeout(500); await page.click('#kL [data-k]'); await page.click('.ov [data-i="1"]'); await toast('bloqueios apagados'); exige((await de('Reunião')).length === 0, 'série');
  });
  await passo('a cada 2 semanas, em dois dias, só de um profissional', async () => {
    await page.waitForTimeout(500); await page.click('#bqRep'); await page.selectOption('#kB', DAVI); await page.fill('#kD', SEG); await page.click('#kDias [data-d="3"]'); await page.click('#kDias [data-d="1"]'); await page.selectOption('#kCada', '2');
    await page.fill('#kA', mais(SEG, 20)); await page.dispatchEvent('#kA', 'change'); await page.fill('#kM', 'Curso'); exige(/A cada 2 semanas: segunda-feira e quarta-feira.*4 dias/.test(await res()), await res());
    await page.click('#kOk'); await toast('4 bloqueios criados'); const k = (await de('Curso')).map((x) => x.d); exige(k.join() === [0, 2, 14, 16].map((n) => mais(SEG, n)).join(), k.join());
  });
  await passo('vários dias seguidos (férias) e um dia só continuam funcionando', async () => {
    await page.waitForTimeout(500); await page.click('#bqUm'); await page.waitForSelector('#kModo [data-m="um"].on'); exige(await page.$eval('#kAW', (e) => e.hidden) && await page.$eval('#kDiasW', (e) => e.hidden), 'sobrou campo'); await foto('bq-um');
    await page.fill('#kM', 'Um só'); await page.click('#kOk'); await toast('1 bloqueio criado'); const u = await de('Um só'); exige(u.length === 1 && u[0].d === HOJE && !u[0].r, 'um: ' + JSON.stringify(u));
    await page.waitForTimeout(500); await page.click('#bqUm'); await page.click('#kModo [data-m="dias"]'); await page.selectOption('#kB', DAVI); await page.check('#kDia'); await page.fill('#kA', mais(HOJE, 9)); await page.dispatchEvent('#kA', 'change'); await page.fill('#kM', 'Férias');
    exige(/10 dias/.test(await res()), await res()); await page.click('#kOk'); await toast('10 bloqueios criados'); const f = await de('Férias'); exige(f.length === 10 && f[0].i === '00:00' && f[0].f === '23:59', 'férias');
  });
  await passo('fim antes do início é recusado', async () => {
    await page.waitForTimeout(500); await page.click('#bqUm'); await page.fill('#kI', '15:00'); await page.fill('#kF', '14:00'); await page.click('#kOk'); await page.waitForFunction(() => /depois do início/.test(document.querySelector('#kErr').textContent)); await page.keyboard.press('Escape');
  });
  await passo('bloqueio rápido da agenda leva a repetição para "Mais opções"', async () => {
    await page.evaluate((d) => { AG.data = d; location.hash = '#agenda'; }, SEG); await page.waitForSelector('#agCols'); await page.evaluate((b) => acaoBloquear(b, '16:00'), DAVI);
    await page.selectOption('#aRep', '2'); const ate = await page.inputValue('#aRepAte'); await page.click('#aMais'); await page.waitForSelector('#kModo [data-m="rep"].on');
    exige((await page.inputValue('#kCada')) === '2' && (await page.inputValue('#kA')) === ate && (await page.$eval('#kDias button.on', (e) => e.dataset.d)) === '1', 'não levou'); await page.keyboard.press('Escape');
  });
  R.forEach((r) => console.log(r[0] === 'ok' ? '  ok ' + r[1] : 'FALHA ' + r[1] + ' => ' + r[2]));
  if (erros.length) console.log('erros: ' + erros.join(' | '));
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + erros.length) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(0);
})().catch((e) => { console.log('ERRO GERAL', e); process.exit(1); });
