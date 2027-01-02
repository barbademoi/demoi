// Painel no navegador (066): avisos pelo WhatsApp, aos poucos. Tudo inventado.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; const erros = []; let page;
async function passo(nome, fn) {
  try { await fn(); R.push(['ok', nome]); } catch (e) { R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 500)]); await page.screenshot({ path: OUT + 'falha-av-' + R.length + '.png' }).catch(() => {}); }
}
// foto limpa, sem os recados e com a animação terminada
const foto = async (n) => { await page.evaluate(() => document.querySelectorAll('.toast').forEach((e) => { e.style.display = 'none'; })); await page.waitForTimeout(450); await page.screenshot({ path: OUT + n + '.png' }); };
const exige = (c, t) => { if (!c) throw new Error(t); };
(async () => {
  const q = async (s, p) => (await m.pool.query(s, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  await q("insert into ag_wa_config(barbearia_id) values ($1) on conflict do nothing", [B]);
  const cfg = (x) => q('update ag_wa_config set ' + x);
  await cfg("ligado = true, modo_teste = true, teste_telefones = '{11970000001}', provedor = 'zapi', instancia = 'i', token = 't', client_token = 'c', status_conexao = 'conectado', site_url = 'https://site.exemplo'");
  await q('update ag_assinantes set excluido = true');
  for (let i = 1; i < 4; i++) await q("insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) values ($1, $2, $3, ag_chave($3), 'ativo')", [B, 'Clube Teste ' + i, '1197222000' + i]);
  await q("select ag_x_usuario_salvar($1, '{\"nome\":\"Av Equipe\",\"login\":\"avequipe\",\"senha\":\"abc12345\",\"perms\":{\"agenda_todos\":true,\"config\":true}}')", [B]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'pt-BR', deviceScaleFactor: 2 });
  page = await ctx.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden])');
  const toast = (t) => page.waitForSelector('.toast:has-text("' + t + '")');
  const bt = (f) => page.click('#waBody [data-f="' + f + '"]');
  const aviso = async () => (await q('select ag_wa_aviso_json(a) j from ag_wa_avisos a order by criado_em desc limit 1'))[0].j;
  const atualiza = () => page.evaluate(() => waAvisos());
  await passo('a aba abre vazia e explica o modo de teste', async () => {
    await page.evaluate(() => { location.hash = '#whatsapp'; }); await page.click('#waTabs [data-k="avisos"]'); await page.waitForSelector('#avNovo');
    exige(/modo de teste/.test(await page.textContent('#waBody')), 'sem explicação');
  });
  await passo('novo aviso começa no clube, conta quem recebe e mostra como chega', async () => {
    await page.click('#avNovo'); await page.waitForSelector('#avPub [data-p="clube"].on'); await page.waitForSelector('#avQ:has-text("3 pessoas recebem")');
    const p = await page.textContent('#avP'); exige(/Lucas/.test(p) && /https:\/\/site\.exemplo/.test(p) && /SAIR/.test(p) && !/\{/.test(p), p);
    exige(await page.$eval('#avDiaW', (e) => e.hidden), 'dias no clube'); await foto('av-editar');
    await page.click('#avPub [data-p="avulsos"]'); await page.waitForSelector('#avDias'); await page.click('#avPub [data-p="clube"]'); await page.waitForSelector('#avQ:has-text("3 pessoas")');
    await page.fill('#avN', '2'); await page.waitForSelector('#avQ:has-text("2 dias")'); await page.$eval('#avN', (e) => { e.blur(); e.scrollIntoView({ block: 'center' }); }); await foto('av-editar2');
  });
  await passo('palavra que não existe é recusada; salvar não envia', async () => {
    const t = await page.inputValue('#avX'); await page.fill('#avX', 'Oi {horario}'); await page.click('#avOk'); await page.waitForFunction(() => /\{horario\}/.test(document.querySelector('#avE').textContent));
    await page.fill('#avX', t); await page.click('#avOk'); await toast('Nada foi enviado'); await page.waitForSelector('.avc');
    exige((await aviso()).status === 'rascunho' && (await q("select count(*)::int n from ag_wa_saida where tipo = 'aviso'"))[0].n === 0, 'enviou');
  });
  await passo('testar manda só para o número de teste', async () => {
    await bt('testar'); await page.click('#avTo'); await toast('Teste a caminho');
    exige((await q("select count(*)::int n from ag_wa_saida where tipo = 'teste' and telefone = '5511970000001' and texto like '%site.exemplo%'"))[0].n === 1, 'sem teste');
  });
  await passo('no modo de teste, iniciar para o clube é recusado', async () => {
    await bt('iniciar'); await page.click('.ov [data-i="0"]'); await toast('modo de teste'); exige((await aviso()).status === 'rascunho', 'iniciou');
  });
  await passo('iniciar pergunta com a quantidade, e voltar não envia', async () => {
    await cfg('modo_teste = false, proximo_envio_em = null'); await page.evaluate(() => waCarregar()); await page.waitForFunction(() => !/modo de teste/.test(document.querySelector('#waBody').textContent) && document.querySelector('.avc'));
    await bt('iniciar'); await page.waitForSelector('.ov:has-text("3 pessoas")'); await foto('av-iniciar'); await page.click('.ov [data-i="1"]'); exige((await aviso()).status === 'rascunho', 'iniciou');
    await bt('iniciar'); await page.click('.ov [data-i="0"]'); await toast('Envio iniciado'); await page.waitForSelector('.avc:has-text("0 de 3 enviados")');
  });
  await passo('o andamento aparece, e dá para pausar, editar e continuar', async () => {
    await cfg('status_conexao = \'conectado\''); await q("update ag_wa_avisos set hora_ini = '00:00', hora_fim = '23:59:59', domingo = true"); await q('select ag_wa_avisos_passo($1)', [B]);
    await q("update ag_wa_saida set status = 'lido', enviado_em = now() where tipo = 'aviso'"); await atualiza(); await page.waitForSelector('.avc:has-text("1 de 3 enviados")'); await foto('av-andando');
    await bt('lista'); await page.waitForSelector('.ov .it:nth-child(3)'); await foto('av-lista'); await page.evaluate(() => MODAIS.slice().forEach((x) => x.fechar()));
    await bt('pausar'); await toast('Aviso pausado'); await page.waitForSelector('#waBody [data-f="continuar"]');
    await q("update ag_wa_avisos set hora_ini = '09:00', hora_fim = '19:00'"); await atualiza(); await page.waitForSelector('.avc:has-text("09:00")');
    await bt('editar'); await page.waitForSelector('#avX'); exige(!(await page.$('#avPub')), 'deixou mudar o público'); await page.fill('#avN', '40'); await page.click('#avOk'); await toast('Aviso salvo'); exige((await aviso()).por_dia === 40, 'não salvou');
    await page.waitForSelector('#waBody [data-f="continuar"]'); await bt('continuar'); await toast('continua');
  });
  await passo('encerrar pergunta, e "usar de novo" abre um rascunho igual', async () => {
    await page.waitForSelector('#waBody [data-f="pausar"]'); await bt('pausar'); await page.waitForSelector('#waBody [data-f="encerrar"]'); await bt('encerrar'); await page.click('.ov [data-i="0"]'); await toast('encerrado');
    await page.waitForSelector('#waBody [data-f="copiar"]'); await bt('copiar'); await page.waitForSelector('#avPub [data-p="clube"].on'); await page.click('#avOk'); await toast('Nada foi enviado');
    exige((await q('select count(*)::int n from ag_wa_avisos'))[0].n === 2, 'sem cópia'); await page.waitForSelector('#waBody [data-f="apagar"]');
    await bt('apagar'); await page.click('.ov [data-i="0"]'); await toast('apagado'); exige((await q('select count(*)::int n from ag_wa_avisos'))[0].n === 1, 'não apagou');
  });
  await passo('computador, no claro', async () => {
    await page.setViewportSize({ width: 1280, height: 800 }); await page.evaluate(() => document.querySelector('html').classList.add('claro')); await atualiza(); await page.waitForSelector('.avc'); await foto('av-pc'); await page.setViewportSize({ width: 390, height: 844 });
  });
  await passo('a equipe não vê a aba', async () => {
    await page.evaluate(() => sair()); await page.waitForSelector('#login:not([hidden])'); await page.click('#lQuem [data-q="equipe"]'); await page.fill('#lUsu', 'avequipe'); await page.fill('#pin', 'abc12345'); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden])');
    await page.evaluate(() => { WA.aba = 'inicio'; location.hash = '#whatsapp'; }); await page.waitForSelector('#waTabs'); exige(!(await page.$('#waTabs [data-k="avisos"]')), 'aparece');
  });
  R.forEach((r) => console.log(r[0] === 'ok' ? '  ok ' + r[1] : 'FALHA ' + r[1] + ' => ' + r[2]));
  if (erros.length) console.log('erros: ' + erros.join(' | '));
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + erros.length) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(0);
})().catch((e) => { console.log('ERRO GERAL', e); process.exit(1); });
